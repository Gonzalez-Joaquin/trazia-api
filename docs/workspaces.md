# Prepare workspace storage and installation credentials

This unit adds the offline migration and local provisioning commands. Install the accompanying API-isolation unit before migrating or exposing the API. Keep every writer stopped throughout rollout.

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

6. Save the returned `credential.key` securely. It is displayed **once** and cannot be retrieved from the database. Keep all writers stopped until the accompanying API-isolation commit is installed. Then start the updated API and use the key.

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

Run `npm run typecheck`, `npm run build`, `npm run lint` and `npm run test:workspaces`.
The unit tests cover key generation and local CLI input. For real migration checks, use an existing, empty disposable local database whose name starts with `trazia_` and includes `test`, set its explicit `DB_*` credentials, then run `TRAZIA_TEST_MYSQL=1 npm run test:workspaces:mysql`.
This unit's real-engine suite checks legacy preservation, maintenance guards, scoped storage identities and provisioning, not HTTP workspace isolation. It refuses nonempty targets and never drops or truncates data. The subsequent API unit adds the endpoint checks.
