/**
 * Find the host port in a Docker "port already taken" error, or null when the
 * error is not a port conflict. Docker words this differently across versions:
 *   "...Bind for 0.0.0.0:11434 failed: port is already allocated"
 *   "...listen tcp 0.0.0.0:8090: bind: address already in use"
 *   "...failed to bind host port 0.0.0.0:8410/tcp: address already in use" (Docker 28+)
 * Returns '' when it is a conflict but no port number could be read.
 */
export function findPortConflict(raw: string): string | null {
  const match = raw.match(
    /Bind for [^\s]*:(\d+) failed: port is already allocated|:(\d+): bind: address already in use|failed to bind host port [^\s]*:(\d+)(?:\/\w+)?: address already in use/i
  )
  if (match) return match[1] || match[2] || match[3] || ''
  return /address already in use|port is already allocated/i.test(raw) ? '' : null
}
