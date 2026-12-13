# Characterisation ("golden master") tests

Roadmap item 0.4. These tests pin what the API does **today**, bugs included, so
later refactors can prove they changed nothing by accident. They do not judge
whether the behaviour is right. Nothing in production code was changed to add them.

## What is covered

| File | What it pins | Backend |
|---|---|---|
| `public-routes.test.js` | Every public GET: ISM routes (releases, taxonomy, controls, compare, words, maturity), all 13 catalogues (releases, metadata, list, paging, search, by id, 404s), DISP/E8 extras, search, search catalogues, glossary, mappings, CSV exports, UI pages (by digest), and the `/nism` mount | In-memory mock |
| `auth-flows.test.js` | One scripted session of ~120 requests: setup → login → systems → assessment upserts → readiness → SoA (+CSV) → RAID → mappings → user admin → drone → glossary/catalogue writes → logout. Recorded as a transcript | Mock, and MariaDB when configured |
| `framework-stores.test.js` | The ten catalogue stores served by `frameworks/` (AESCSF, ASVS, CPS 234, FIPS, IRAP, ISO, MITRE, NATO, SOC 2, ZTA): metadata, every control, id aliases, a matrix of filters and paging edges, CSV, a synthetic edge-case release, and a missing or empty data folder | In process, from a temporary copy |
| `known-differences.test.js` | Exactly how the mock and MariaDB transcripts differ (see below). Runs from the committed golden files, no database needed | — |

The app is started as a real child process (`node app.js`) from a temporary copy of
the repository, so the tests exercise exactly what production runs and never touch
tracked files (start-up rewrites `data/.cache/`). Any stray `dbConfig.json` is left out
of the copy, and the mock run sets `USE_MOCK_DB=true`, so a test never reaches real credentials.

Values that change on every run (tokens, API keys, `created_at`, `updated_at`, …)
are replaced with a placeholder that keeps their **shape**, such as
`<datetime:sql>` or `<hex64>`, so a format change is still caught. Large bodies
(over 256 KB JSON / 128 KB CSV) are pinned by SHA-256 plus their first lines.

## Running

```bash
npm run test:characterisation          # mock only; MariaDB test is skipped
npm test                               # everything under tests/, including these
```

Against a real MariaDB (the database is **wiped** each run; its name must contain `test`):

```bash
docker run -d --name nism-mariadb -p 3306:3306 \
  -e MARIADB_ROOT_PASSWORD=root -e MARIADB_DATABASE=nism_test \
  -e MARIADB_USER=nism -e MARIADB_PASSWORD=nism mariadb:11.4

NISM_TEST_DB_HOST=127.0.0.1 NISM_TEST_DB_USER=nism NISM_TEST_DB_PASS=nism \
NISM_TEST_DB_NAME=nism_test npm run test:characterisation
```

`db.js` has no port setting, so MariaDB must listen on 3306. CI runs this in the
`characterisation-mariadb` job of `.github/workflows/tests.yml`.

## When a golden test fails

1. Read the diff. If the change is **not** intended, you found a regression.
2. If it **is** intended, re-record and review the golden diff in the PR:

```bash
UPDATE_GOLDEN=1 npm run test:characterisation                 # mock goldens
UPDATE_GOLDEN=1 NISM_TEST_DB_HOST=127.0.0.1 ... npm run test:characterisation   # MariaDB golden too
```

If you change the flow script, re-record both transcripts, or
`known-differences.test.js` will report that they no longer line up.

## The MariaDB schema is production's

The MariaDB run builds its database the way production is built: the captured production
schema (`sql/baseline/production-schema-2026-12-12.sql`, MariaDB 10.3.39), then every dated
change script in `sql/` in name order, i.e. the same scripts run in phpMyAdmin before a
deploy. CI uses `mariadb:10.3.39`, the production version, so SQL that needs a newer server
fails here first. When production changes outside those scripts, capture it again
(`mysqldump --no-data`), replace the baseline and re-record `golden/flows/flow.mysql.json`.

## Known differences: mock vs MariaDB

Recorded, not fixed. `known-differences.test.js` fails if a new one appears or one disappears.

| Id | Difference | Effect |
|---|---|---|
| KD-1 | Login looks the username up case-sensitively in the mock (`===`), but the insert check is case-insensitive. MariaDB's `_ci` collation matches `admin` to `Admin` | Mock rejects a login MariaDB accepts |
| KD-2 | `DATETIME` columns: the mock returns `"YYYY-MM-DD hh:mm:ss"` strings; mysql2 returns `Date` objects, serialised as ISO-8601 UTC | Every `created_at` / `updated_at` / `last_viewed_at`, and catalogue `addedAt`, has a different format |
| KD-3 | `DATE` column `due_date`: mock `"2027-03-31"`, MariaDB `"2027-03-31T00:00:00.000Z"` (and shifts with the server time zone) | RAID due dates differ in format |
| KD-4 | `SUM(CASE …)` counts in `GET /v1/systems` and `GET /v1/drone/assets` are numbers in the mock and DECIMAL **strings** (`"3"`) from MariaDB | Clients receive strings in production |
| KD-5 | `INSERT … ON DUPLICATE KEY UPDATE` uses up an `AUTO_INCREMENT` value in InnoDB even when it updates | Assessment ids have gaps in MariaDB, not in the mock |

## Existing behaviour these tests revealed (not fixed here)

- ~~**The latest ISM release is `glossary`.**~~ Fixed: `ismStore.js` now only treats
  OSCAL catalogs (JSON with a top-level `catalog`) as ISM releases, so `data/glossary.json`
  is skipped and the newest `ISM_catalog_v*.json` is the default release again. The
  golden files were re-recorded with the fix.
- `POST` and `DELETE /v1/glossary/terms` need no authentication.
- An assessment upsert sets `owner`, `notes`, `risk_rating` and `evidence_ref` to null
  when they are left out of the request, so a status-only update wipes them.
- A user's API key keeps working after logout, and is returned by `/v1/auth/status`.
