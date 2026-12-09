# Contributing

Suggestions and bug reports are welcome as GitHub issues in this repository.

## Development

The web app lives in `admin/` (AdonisJS backend, React frontend). See `CLAUDE.md` for the architecture summary and `dev/` for a local database setup.

```bash
docker compose -f dev/docker-compose.dev.yml up -d   # from the repository root
cd admin
npm ci
npm run dev          # app on http://localhost:8080 plus background workers
```

Before opening a pull request, run in `admin/`:

```bash
npm run typecheck
npm run test:unit
npm run build
```

Rules that keep existing installations safe:
- Never delete or edit an existing database migration; add a new one.
- Never delete customer data (uploaded documents, knowledge base, library files) without the user's confirmation.
- Keep the internal container names (`nomad_*`) and the `/opt/project-nomad` storage path.

## License
By contributing you agree that your contribution is licensed under the [Apache License 2.0](LICENSE).
