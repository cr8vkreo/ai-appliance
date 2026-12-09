#!/usr/bin/env bash
# AI Appliance - WSL2 Ubuntu development environment bootstrap.
#
# Run from inside WSL2 Ubuntu (NOT PowerShell):
#   bash "/mnt/c/Users/<you>/OneDrive/Documents/cloned repos/ai-appliance/dev/setup-wsl.sh"
#
# What it does (safe to re-run; each step skips itself if already done):
#   1. Checks WSL2 + systemd
#   2. Installs system packages the app needs (same set as the production Dockerfile)
#   3. Installs Node.js 22 (matches the production image)
#   4. Installs Docker Engine inside WSL (matches the Ubuntu deployment target)
#   5. Clones the Windows repo into the Linux filesystem (~/projects/ai-appliance)
#      and creates a baseline tag + working branch (git checkpoint)
#   6. Starts dev MySQL + Redis, writes admin/.env, installs npm packages,
#      runs migrations + seed
#   7. Verifies: typecheck, unit tests, production build. Results go to
#      ~/projects/ai-appliance/dev/verify-report.txt
#
# It never modifies or deletes anything in the Windows copy of the repo.

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SRC_REPO="$(cd "$SCRIPT_DIR/.." && pwd)"
DEST="${APPLIANCE_DEV_DIR:-$HOME/projects/ai-appliance}"
STORAGE="${APPLIANCE_STORAGE:-$HOME/appliance-storage}"
WORK_BRANCH="appliance/redesign"
BASELINE_TAG="pre-appliance-baseline"

say()  { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }
ok()   { printf '    \033[32mOK\033[0m %s\n' "$*"; }
warn() { printf '    \033[33mWARN\033[0m %s\n' "$*"; }
die()  { printf '\n\033[31mERROR:\033[0m %s\n' "$*" >&2; exit 1; }

# ---------------------------------------------------------------- 1. environment
say "Checking environment"
grep -qi microsoft /proc/version || warn "This does not look like WSL. Continuing anyway (plain Ubuntu also works)."
[ "$(id -u)" -eq 0 ] && die "Run as your normal WSL user, not root. The script uses sudo where needed."

if [ "$(ps -p 1 -o comm= 2>/dev/null)" != "systemd" ]; then
  warn "systemd is not running in this WSL distro (Docker needs it)."
  if ! grep -q "systemd=true" /etc/wsl.conf 2>/dev/null; then
    printf '[boot]\nsystemd=true\n' | sudo tee -a /etc/wsl.conf >/dev/null
  fi
  echo
  echo "  systemd has been enabled. Now, in Windows PowerShell run:   wsl --shutdown"
  echo "  then reopen Ubuntu and run this script again."
  exit 0
fi
ok "WSL + systemd"

# ---------------------------------------------------------------- 2. packages
say "Installing system packages"
sudo apt-get update -y >/dev/null
sudo apt-get install -y git curl ca-certificates gnupg openssl jq rsync \
  build-essential graphicsmagick ghostscript libvips-dev pciutils >/dev/null \
  || die "apt-get install failed"
ok "system packages"

# ---------------------------------------------------------------- 3. node 22
say "Checking Node.js 22"
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" != "22" ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - >/dev/null || die "NodeSource setup failed"
  sudo apt-get install -y nodejs >/dev/null || die "Node.js install failed"
fi
ok "node $(node -v), npm $(npm -v)"

# ---------------------------------------------------------------- 4. docker
say "Checking Docker"
if ! command -v docker >/dev/null; then
  sudo apt-get install -y docker.io docker-compose-v2 >/dev/null || die "Docker install failed"
  sudo systemctl enable --now docker >/dev/null
fi
if ! id -nG "$USER" | grep -qw docker; then
  sudo usermod -aG docker "$USER"
  warn "Added $USER to the docker group. Using 'sg docker' for this run; open a new terminal afterwards."
fi
DOCKER="docker"
docker info >/dev/null 2>&1 || DOCKER="sg docker -c docker"
dk() { if [ "$DOCKER" = "docker" ]; then docker "$@"; else sg docker -c "docker $(printf '%q ' "$@")"; fi; }
dk info >/dev/null 2>&1 || die "Docker is installed but not reachable. Try: sudo systemctl start docker"
ok "docker $(dk version --format '{{.Server.Version}}' 2>/dev/null)"

# ---------------------------------------------------------------- 5. clone + checkpoint
say "Setting up repository in Linux filesystem: $DEST"
git config --global --add safe.directory "$SRC_REPO" 2>/dev/null || true
git config --global --add safe.directory "$SRC_REPO/.git" 2>/dev/null || true
if [ ! -d "$DEST/.git" ]; then
  mkdir -p "$(dirname "$DEST")"
  git clone "$SRC_REPO" "$DEST" || die "git clone failed"
  ORIGIN_URL="$(git -C "$SRC_REPO" remote get-url origin 2>/dev/null || true)"
  if [ -n "$ORIGIN_URL" ]; then
    git -C "$DEST" remote set-url origin "$ORIGIN_URL"
    git -C "$DEST" remote add windows "$SRC_REPO" 2>/dev/null || true
  fi
  ok "cloned (origin: ${ORIGIN_URL:-local only})"
else
  ok "already cloned"
fi
if [ -n "$(git -C "$SRC_REPO" status --porcelain -- . ':!dev' ':!CLAUDE.md' 2>/dev/null)" ]; then
  warn "The Windows copy has uncommitted changes that were NOT copied. Commit them there and 'git pull windows' if you need them."
fi

cd "$DEST"
git rev-parse -q --verify "refs/tags/$BASELINE_TAG" >/dev/null || git tag "$BASELINE_TAG"
ok "baseline tag: $BASELINE_TAG -> $(git rev-parse --short "$BASELINE_TAG")"
git show-ref -q --heads "$WORK_BRANCH" || git branch "$WORK_BRANCH"
git checkout -q "$WORK_BRANCH"
ok "working branch: $WORK_BRANCH"

# Bring in the dev tooling + CLAUDE.md written next to this script.
rsync -a "$SRC_REPO/dev/" "$DEST/dev/"
[ -f "$SRC_REPO/CLAUDE.md" ] && cp "$SRC_REPO/CLAUDE.md" "$DEST/CLAUDE.md"
grep -qxF "dev/verify-report.txt" .gitignore || echo "dev/verify-report.txt" >> .gitignore
if [ -z "$(git config user.name)" ] || [ -z "$(git config user.email)" ]; then
  warn "git user.name/user.email not set; skipping checkpoint commit. Set them with:"
  echo "      git config --global user.name 'Your Name'; git config --global user.email you@example.com"
elif [ -n "$(git status --porcelain dev CLAUDE.md .gitignore)" ]; then
  git add dev CLAUDE.md .gitignore
  git commit -q -m "chore(dev): add WSL2 development environment and appliance plan"
  ok "checkpoint commit created"
fi

# ---------------------------------------------------------------- 6. app setup
say "Starting dev MySQL + Redis"
dk compose -f dev/docker-compose.dev.yml up -d || die "docker compose failed (port 3306 or 6379 already in use?)"
for i in $(seq 1 60); do
  dk exec appliance-dev-mysql mysqladmin ping -uroot -ppassword --silent >/dev/null 2>&1 && break
  [ "$i" -eq 60 ] && die "MySQL did not become ready"
  sleep 2
done
ok "MySQL + Redis running"

say "Configuring admin/.env"
mkdir -p "$STORAGE"
cd "$DEST/admin"
[ -f .env ] || cp .env.example .env
setenv() { if grep -q "^$1=" .env; then sed -i "s|^$1=.*|$1=$2|" .env; else echo "$1=$2" >> .env; fi; }
setenv HOST 0.0.0.0
setenv PORT 8080
setenv URL http://localhost:8080
setenv NODE_ENV development
setenv DB_HOST 127.0.0.1
setenv DB_PORT 3306
setenv DB_USER root
setenv DB_PASSWORD password
setenv DB_DATABASE nomad
setenv REDIS_HOST 127.0.0.1
setenv REDIS_PORT 6379
setenv NOMAD_STORAGE_PATH "$STORAGE"
grep -q "^APP_KEY=some_random_key" .env && setenv APP_KEY "$(openssl rand -hex 32)"
ok ".env ready (storage: $STORAGE)"

# In production the admin container mounts the shared storage at /app/storage, so
# the app and the containers it starts (Kiwix, File Browser) see the same folders.
# In dev the app writes to admin/storage instead, so link the folders both sides
# use. Without this, Kiwix starts with an empty library and crash-loops, and
# File Browser shows empty kb_uploads/tutorials folders.
for d in zim kb_uploads tutorials; do
  mkdir -p "$STORAGE/$d"
  if [ -L "storage/$d" ]; then continue; fi
  if [ -d "storage/$d" ] && [ -n "$(ls -A "storage/$d")" ]; then
    warn "admin/storage/$d has files; not linking it. Move them to $STORAGE/$d and re-run."
    continue
  fi
  mkdir -p storage; rmdir "storage/$d" 2>/dev/null || true
  ln -s "$STORAGE/$d" "storage/$d"
done
ok "admin/storage/{zim,kb_uploads,tutorials} linked to $STORAGE"

say "Installing npm packages (several minutes on first run)"
npm ci --no-audit --no-fund || die "npm ci failed"
ok "npm packages"

say "Running database migrations + seed"
node ace migration:run --force || die "migrations failed"
node ace db:seed || die "seed failed"
ok "database ready"

# ---------------------------------------------------------------- 7. verify
say "Verifying: typecheck, unit tests, production build"
REPORT="$DEST/dev/verify-report.txt"
: > "$REPORT"
run_check() {
  local name="$1"; shift
  if "$@" >"/tmp/appliance-$name.log" 2>&1; then
    echo "PASS  $name" | tee -a "$REPORT"
  else
    echo "FAIL  $name   (log: /tmp/appliance-$name.log)" | tee -a "$REPORT"
  fi
}
run_check typecheck npm run typecheck
run_check unit-tests npm run test:unit
run_check build npm run build

say "Done"
cat <<EOF

  Repo (Linux side):  $DEST     (branch $WORK_BRANCH, baseline tag $BASELINE_TAG)
  Verify report:      $REPORT

  Start the app:      cd $DEST/admin && npm run dev
                      (starts the web app AND the background workers; Ctrl+C stops both)
  Open in Windows:    http://localhost:8080

  Start Claude Code:  cd $DEST && claude
EOF
