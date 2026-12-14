# Run Trazia with isolated personal workspaces

Trazia uses one MySQL database. An installation credential resolves one active workspace on the server; every project/task operation uses that request-local context. Several installations can share a personal workspace without sharing credentials.

Current business routes are `/projects` and `/tasks`, **not** `/api/v1/...`. They now require `X-Trazia-Key`; the previous public/Bearer documentation describes earlier versions. `/health` remains public. There is no human login, user-management API, analysis API or event-capture endpoint in this block.

## Quick path: preserve an existing development database

1. Configure `DB_HOST`, `DB_PORT` (default `3306`), `DB_NAME`, `DB_USER` and `DB_PASSWORD` through your existing environment or local `.env`. Do not commit credentials. `PORT` defaults to `5000`.
2. Stop **every** API process, producer and other writer using that database, including older API versions. Close other database sessions. Keep them stopped until the migration and checks finish.
3. Make a complete external backup of schema **and data**, and verify that you can restore it into a separate database. Use your MySQL backup tooling; the migration command does not create a backup. Use a migration operator with visibility of database sessions and DDL permissions, not the restricted runtime account.
4. From the repository root, run:

    ```bash
    npm run workspace -- migrate --maintenance-confirmed --backup-confirmed --name "Personal"
    ```

5. The command prints the stable initial `workspace_id`. Existing records belong to this workspace. Issue its first installation credential:

    ```bash
    npm run workspace -- issue \
      --workspace-id bcce6d5a-5edb-4ddd-a74e-937f22fb41d1 \
      --client-name "OpenCode laptop"
    ```

6. Save the returned `credential.key` securely. It is displayed **once** and cannot be retrieved from the database. Start the updated API with `npm run dev`, check `/health`, then check `/projects` with the key.

The confirmation flags are operator assertions, not an online write fence. The command also takes a database-scoped migration lock and rejects other visible database sessions. Session inspection cannot replace stopping all writers, especially clients using other accounts. Never run this migration while an older API or another producer can reconnect.

### Fresh database

`docs/01_schema.sql` remains the original eleven-table bootstrap and creates/selects `bitacora_ia`. Import it **once into an empty database**, ensure `DB_NAME` points to that database, then follow the migration steps above. Do not reimport it over existing tables.

`docs/02_seed_projects.sql` is a legacy, initial-owner-only seed with fixed UUIDs. It may be used before migration on a fresh legacy database, never copied for each new workspace. Workspace creation intentionally creates **no projects**; create projects through the API using fresh UUIDs.

## Create another personal workspace or installation

For another person, create a new workspace and its first installation key:

```bash
npm run workspace -- create --name "Another person" --client-name "OpenCode laptop"
```

For another installation belonging to the same person:

```bash
npm run workspace -- issue --workspace-id WORKSPACE_UUID --client-name "OpenCode desktop"
```

`workspace_id` owns data. `source_id` identifies a producer/installation and is **not** replaced by a workspace ID. Each new credential gets a source UUID unless you pass `--source-id EXISTING_INSTALLATION_UUID`, for example when issuing a replacement credential for a known installation. Preserve that installation's source ID in future event capture. Issuing another key does not revoke previous keys.

The local command prints workspace ID, credential ID, source ID and the new secret. Only the SHA-256 digest of the 256-bit random secret is stored in `workspace_credentials`. Both credential and workspace must be active. Runtime database permissions should cover only the application tables/operations; provisioning and migration are trusted operator tasks, not HTTP endpoints.

To disable access, an authorized database operator can set `workspace_credentials.active = 0` for a credential or `workspaces.active = 0` for a workspace. Update `updated_at` in the same statement. Lost keys must be replaced, not recovered. Use TLS outside a trusted local environment.

## Call the existing endpoints

Read a key without storing its literal value in shell history:

```bash
read -rs TRAZIA_KEY
export TRAZIA_KEY
printf '\n'
curl -i http://localhost:5000/projects -H "X-Trazia-Key: $TRAZIA_KEY"
```

For a fresh workspace, create a project with a new UUID and a new operation key:

```bash
PROJECT_ID="$(node -p "require('node:crypto').randomUUID()")"
OPERATION_ID="$(node -p "require('node:crypto').randomUUID()")"
curl -i http://localhost:5000/projects \
  -H "X-Trazia-Key: $TRAZIA_KEY" \
  -H "Idempotency-Key: $OPERATION_ID" \
  -H 'Content-Type: application/json' \
  -d "{\"id\":\"$PROJECT_ID\",\"code\":\"OUL\",\"name\":\"My project\"}"

TASK_ID="$(node -p "require('node:crypto').randomUUID()")"
curl -i http://localhost:5000/tasks \
  -H "X-Trazia-Key: $TRAZIA_KEY" \
  -H "Idempotency-Key: $(node -p "require('node:crypto').randomUUID()")" \
  -H 'Content-Type: application/json' \
  -d "{\"id\":\"$TASK_ID\",\"project_id\":\"$PROJECT_ID\",\"title\":\"First task\"}"
```

No DTO accepts `workspace_id`. Body/query attempts are validation errors; arbitrary workspace headers do not select a workspace. The installation key is the sole workspace selector. Cross-workspace resource lookups and updates return `404`. Invalid, missing or inactive credentials/workspaces return `401`; database failures return the existing unavailable/error response, not a fabricated authentication result.

POST/PATCH still require a UUID `Idempotency-Key`; PATCH still requires `expected_revision`. Reuse the same operation key **only** for the same request. The same key can independently exist in different workspaces. Replay happens before revision validation, and business changes plus the response are committed on the same connection. Legacy `/api/v1/...` strings remain internal idempotency resource identifiers to preserve existing stored results; they are **not** route prefixes.

Cursors are bound to resource, filters and authenticated workspace. Old pre-workspace cursors must be replaced by starting a new listing. Optional legacy `API_TOKEN` remains a cursor-integrity key, not an API credential. Morgan writes one completion record with IDs, normalized route, status, total duration and sanitized params/query. Sanitized body previews are opt-in through `LOG_REQUEST_BODY=true` (default false); headers, raw bodies and response bodies are excluded. See [HTTP logging](http-logging.md) for privacy controls and examples.

## Migration details and recovery

Implementation: `src/db/workspace-migration.ts`, invoked by `src/commands/workspaces.ts`. It inspects existing tables/indexes/FKs before changing them. It refuses incomplete legacy schemas, unexpected identity constraints, triggers, automatic timestamp updates, disabled FK checks and unrecognized partial migrations.

| Scope                                                                    | Result                                                                                               |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| Existing eleven domain tables                                            | Required `workspace_id`, FK to a known workspace, all existing records assigned to the initial owner |
| Project code, external producer/session identities                       | Unique inside a workspace; previous global unique constraints replaced                               |
| IDs, event IDs, interval IDs, assignment-operation IDs, idempotency keys | Composite workspace-scoped identity; no leftover global uniqueness                                   |
| Domain relationships                                                     | Existing project/session checks retained and extended with workspace scope                           |
| Pending ingestion events                                                 | Workspace FK only; missing projects/executions are still permitted                                   |
| Legacy records                                                           | Original fields hashed before/after; IDs, dates, relations and stored responses preserved            |
| New tables                                                               | `workspaces`, `workspace_credentials`, internal `trazia_migrations` completion marker                |

MySQL DDL commits implicitly: this is **not** an all-or-nothing transactional schema migration. The command leaves a completion marker only after final constraints and legacy data hashes are verified. A completed migration can be recognized without reassigning records. An interrupted migration fails closed: keep all writers stopped, inspect the failure and restore the verified pre-migration backup into a clean database before retrying. Do not delete the marker, disable FK checks, rerun the legacy schema or claim a rollback restored DDL. Preserve the failed database for diagnosis until recovery is validated.

A completed migration can be checked again without `--name`, or with the same name originally used. An explicitly different `--name` is rejected without changing data; rerunning migration is not a workspace-renaming operation.

## Focused verification

```bash
npm run typecheck
npm run build
npm run lint
npm run test:workspaces
```

The unit suite uses an isolated SQL double for missing-key checks, plus key/cursor/CLI checks. It is not evidence of MySQL persistence.

For real-engine checks, supply an **existing, empty, disposable** database on a local MySQL instance. Its name must start with `trazia_` and include `test`. Set explicit `DB_*` test credentials and opt in:

```bash
TRAZIA_TEST_MYSQL=1 npm run test:workspaces:mysql
```

The suite refuses a nonempty target and never drops/truncates existing tables. It creates identifiable fixtures in all eleven legacy tables, runs the real migration, verifies preservation, creates two workspace credentials and exercises isolation, SQL FKs, scoped identities/replays/cursors, concurrent requests, logs and API-process restart. It leaves fixtures available for inspection; use another empty disposable database for each run. Without opt-in it reports **skipped**, not a MySQL pass. Never point it at your development or production data.
