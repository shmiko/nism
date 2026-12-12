# Testing

## Server and data

Install the root dependencies with `npm ci`, then run:

- `npm test` for server security behavior, UI asset caching, FIPS route integration, and JSON data integrity.
- `npm run test:security` for CORS, browser security headers, login throttling, unauthenticated admin access, password hashing, and cache policy checks.
- `npm run test:data` to parse every checked-in JSON file under `data/`.

These tests use isolated fixtures or temporary files and do not need a production database.

## Browser smoke tests

Run `npx playwright install chromium` once, then `npm run test:e2e`. Playwright starts the app with the mock database and checks the health endpoint, main UI load, and tab navigation.

## OSCAL viewer

From `oscal-viewer/`, run `npm ci`, `npm test`, and `npm run build`.

## Security checks

`npm audit --audit-level=high` checks root dependencies. Run it in `oscal-viewer/` as well to audit its dependency tree. GitHub Actions runs both audits and CodeQL on pushes, pull requests, and weekly. These automated checks help catch known dependency issues and common code flaws; they do not replace penetration testing or a security review of deployment configuration.
