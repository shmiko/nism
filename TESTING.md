# Testing

## Server and data

Install the root dependencies with `npm ci`, then run:

- `npm test` for server security behavior, UI asset caching, FIPS route integration, and JSON data integrity.
- `npm run test:security` for CORS, browser security headers, login throttling, unauthenticated admin access, password hashing, and cache policy checks.
- `npm run test:data` to parse every checked-in JSON file under `data/`.

These tests use isolated fixtures or temporary files and do not need a production database.

## Characterisation (golden master) tests

`npm run test:characterisation` pins the current JSON and CSV output of the public routes and a scripted authenticated session, against the in-memory mock and, when `NISM_TEST_DB_HOST` is set, a real MariaDB. See [tests/characterisation/README.md](tests/characterisation/README.md) for how to run them, re-record golden files, and the known mock/MariaDB differences.

## Browser smoke tests

Run `npx playwright install chromium` once, then `npm run test:e2e`. Playwright starts the app with the mock database and checks the health endpoint, main UI load, and tab navigation.

## OSCAL viewer

From `oscal-viewer/`, run `npm ci`, `npm test`, and `npm run build`.

## Security checks

`npm audit --audit-level=high` checks root dependencies. Run it in `oscal-viewer/` as well to audit its dependency tree. GitHub Actions runs both audits and CodeQL on pushes, pull requests, and weekly. These automated checks help catch known dependency issues and common code flaws; they do not replace penetration testing or a security review of deployment configuration.
