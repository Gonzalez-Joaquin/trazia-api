import { createHash } from 'crypto'
import { PoolConnection, RowDataPacket } from 'mysql2/promise'

export const initialWorkspaceId = 'bcce6d5a-5edb-4ddd-a74e-937f22fb41d1'
const migrationId = '001_workspace_isolation'
const uuidColumn = 'CHAR(36) CHARACTER SET ascii COLLATE ascii_bin'
type ForeignKey = [name: string, columns: string[], parent: string, references: string[]]
type Table = { name: string; primary: string[]; unique: Record<string, string[]>; foreign: ForeignKey[] }

// Static identifiers only. Every legacy project/session check is retained with workspace scope.
export const domainTables: Table[] = [
    { name: 'projects', primary: ['id'], unique: { uq_projects_code: ['code'] }, foreign: [] },
    {
        name: 'tasks',
        primary: ['id'],
        unique: {
            uq_tasks_project_id: ['project_id', 'id'],
            uq_tasks_project_jira: ['project_id', 'jira_key'],
        },
        foreign: [
            ['fk_tasks_project', ['project_id'], 'projects', ['id']],
            ['fk_tasks_merge_target', ['project_id', 'merged_into_task_id'], 'tasks', ['project_id', 'id']],
        ],
    },
    {
        name: 'sessions',
        primary: ['id'],
        unique: {
            uq_sessions_project_id: ['project_id', 'id'],
            uq_sessions_source_external: ['source_id', 'external_session_id'],
        },
        foreign: [
            ['fk_sessions_project', ['project_id'], 'projects', ['id']],
            ['fk_sessions_default_task', ['project_id', 'default_task_id'], 'tasks', ['project_id', 'id']],
        ],
    },
    {
        name: 'messages',
        primary: ['id'],
        unique: {
            uq_messages_project_id: ['project_id', 'id'],
            uq_messages_session_external: ['session_id', 'external_message_id'],
        },
        foreign: [
            ['fk_messages_project', ['project_id'], 'projects', ['id']],
            ['fk_messages_session', ['project_id', 'session_id'], 'sessions', ['project_id', 'id']],
            ['fk_messages_task', ['project_id', 'task_id'], 'tasks', ['project_id', 'id']],
        ],
    },
    {
        name: 'executions',
        primary: ['id'],
        unique: {
            uq_executions_project_id: ['project_id', 'id'],
            uq_executions_project_session_id: ['project_id', 'session_id', 'id'],
            uq_executions_session_external: ['session_id', 'external_execution_id'],
        },
        foreign: [
            ['fk_executions_project', ['project_id'], 'projects', ['id']],
            ['fk_executions_session', ['project_id', 'session_id'], 'sessions', ['project_id', 'id']],
            ['fk_executions_parent', ['project_id', 'parent_execution_id'], 'executions', ['project_id', 'id']],
            ['fk_executions_task', ['project_id', 'task_id'], 'tasks', ['project_id', 'id']],
        ],
    },
    {
        name: 'execution_messages',
        primary: ['execution_id', 'message_id'],
        unique: {},
        foreign: [
            ['fk_execution_messages_execution', ['execution_id'], 'executions', ['id']],
            ['fk_execution_messages_message', ['message_id'], 'messages', ['id']],
        ],
    },
    {
        name: 'execution_intervals',
        primary: ['id'],
        unique: {
            uq_execution_intervals_open: ['execution_id', 'open_interval_guard'],
        },
        foreign: [['fk_execution_intervals_execution', ['execution_id'], 'executions', ['id']]],
    },
    {
        name: 'activities',
        primary: ['id'],
        unique: {},
        foreign: [
            ['fk_activities_project', ['project_id'], 'projects', ['id']],
            ['fk_activities_session', ['project_id', 'session_id'], 'sessions', ['project_id', 'id']],
            [
                'fk_activities_execution',
                ['project_id', 'session_id', 'execution_id'],
                'executions',
                ['project_id', 'session_id', 'id'],
            ],
            ['fk_activities_task', ['project_id', 'task_id'], 'tasks', ['project_id', 'id']],
        ],
    },
    // Inbox rows intentionally reference only workspaces: domain dependencies may arrive later.
    { name: 'ingestion_events', primary: ['event_id'], unique: {}, foreign: [] },
    {
        name: 'assignment_operations',
        primary: ['id'],
        unique: {},
        foreign: [
            ['fk_assignment_project', ['project_id'], 'projects', ['id']],
            ['fk_assignment_evidence', ['project_id', 'evidence_message_id'], 'messages', ['project_id', 'id']],
        ],
    },
    { name: 'idempotency_keys', primary: ['id'], unique: {}, foreign: [] },
]

const identifier = (value: string): string => {
    if (!/^[a-z_]+$/.test(value)) throw new Error('Unexpected schema identifier')
    return `\`${value}\``
}
const columns = (names: string[]): string => names.map(identifier)
    .join(', ')
const scoped = (names: string[]): string[] => ['workspace_id', ...names]

const workspaceDDL = `CREATE TABLE workspaces (
    id ${uuidColumn} NOT NULL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    active TINYINT UNSIGNED NOT NULL DEFAULT 1,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    CONSTRAINT ck_workspaces_name CHECK (CHAR_LENGTH(TRIM(name)) > 0),
    CONSTRAINT ck_workspaces_active CHECK (active IN (0, 1)),
    CONSTRAINT ck_workspaces_updated CHECK (updated_at >= created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`

const credentialsDDL = `CREATE TABLE workspace_credentials (
    id ${uuidColumn} NOT NULL PRIMARY KEY,
    workspace_id ${uuidColumn} NOT NULL,
    source_id ${uuidColumn} NOT NULL,
    name VARCHAR(255) NOT NULL,
    key_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    active TINYINT UNSIGNED NOT NULL DEFAULT 1,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE KEY uq_credentials_hash (key_hash),
    KEY ix_credentials_workspace (workspace_id, source_id),
    CONSTRAINT fk_credentials_workspace FOREIGN KEY (workspace_id) REFERENCES workspaces (id),
    CONSTRAINT ck_credentials_name CHECK (CHAR_LENGTH(TRIM(name)) > 0),
    CONSTRAINT ck_credentials_active CHECK (active IN (0, 1)),
    CONSTRAINT ck_credentials_hash CHECK (CHAR_LENGTH(key_hash) = 64),
    CONSTRAINT ck_credentials_updated CHECK (updated_at >= created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`

const metadata = async (connection: PoolConnection, query: string): Promise<RowDataPacket[]> => {
    const [rows] = await connection.query<RowDataPacket[]>(query)
    return rows
}

const verifyKeys = async (connection: PoolConnection, workspace: boolean): Promise<void> => {
    const indexes = await metadata(
        connection,
        `SELECT TABLE_NAME AS tbl, INDEX_NAME AS idx,
        GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) AS cols FROM information_schema.STATISTICS
        WHERE TABLE_SCHEMA = DATABASE() AND NON_UNIQUE = 0 GROUP BY TABLE_NAME, INDEX_NAME`
    )
    const keys = await metadata(
        connection,
        `SELECT TABLE_NAME AS tbl, CONSTRAINT_NAME AS fk,
        GROUP_CONCAT(COLUMN_NAME ORDER BY ORDINAL_POSITION) AS cols,
        REFERENCED_TABLE_NAME AS parent,
        GROUP_CONCAT(REFERENCED_COLUMN_NAME ORDER BY ORDINAL_POSITION) AS refs
        FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA = DATABASE()
        AND REFERENCED_TABLE_NAME IS NOT NULL GROUP BY TABLE_NAME, CONSTRAINT_NAME, REFERENCED_TABLE_NAME`
    )
    const names = domainTables.map(table => table.name)
    if (keys.some(row => names.includes(row.parent) && !names.includes(row.tbl))) {
        throw new Error(
            'Additional tables reference the domain; inspect the complete dependency graph before migrating'
        )
    }
    if (workspace) {
        const fields = await metadata(
            connection,
            `SELECT TABLE_NAME AS tbl, IS_NULLABLE AS nullable
            FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND COLUMN_NAME = 'workspace_id'`
        )
        if (names.some(name => !fields.some(row => row.tbl === name && row.nullable === 'NO'))) {
            throw new Error('Every domain table must have a required workspace_id')
        }
    }
    for (const table of domainTables) {
        const prefix = (names: string[]) => (workspace ? scoped(names) : names).join(',')
        const expected = { PRIMARY: table.primary, ...table.unique }
        const actual = indexes.filter(row => row.tbl === table.name)
        if (
            actual.length !== Object.keys(expected).length ||
            Object.entries(expected)
                .some(
                    ([key, names]) => !actual.some(row => row.idx === key && row.cols === prefix(names))
                )
        ) {
            throw new Error(`Unexpected unique indexes on ${table.name}; inspect schema before migrating`)
        }
        const expectedForeign = [...table.foreign]
        if (workspace) expectedForeign.push([`fk_${table.name}_workspace`, [], 'workspaces', ['id']])
        const actualForeign = keys.filter(row => row.tbl === table.name)
        if (
            actualForeign.length !== expectedForeign.length ||
            expectedForeign.some(
                ([name, names, parent, refs]) =>
                    !actualForeign.some(
                        row =>
                            row.fk === name &&
                            row.parent === parent &&
                            row.cols === (names.length ? prefix(names) : 'workspace_id') &&
                            row.refs === (names.length ? prefix(refs) : 'id')
                    )
            )
        ) {
            throw new Error(`Unexpected foreign keys on ${table.name}; inspect schema before migrating`)
        }
    }
}

// Offline development migration: callers must stop every writer and verify an external backup.
// MySQL DDL commits implicitly. Interrupted migrations are refused, never blindly replayed.
export const migrateWorkspaces = async (
    connection: PoolConnection,
    options: { maintenanceConfirmed: boolean; backupConfirmed: boolean; name?: string }
): Promise<{ workspace_id: string; already_applied: boolean }> => {
    if (!options.maintenanceConfirmed || !options.backupConfirmed) {
        throw new Error(
            'Stop all API/producer processes and verify a backup; require --maintenance-confirmed --backup-confirmed'
        )
    }
    const lock = await metadata(
        connection,
        "SELECT GET_LOCK(CONCAT('trazia:migration:', LEFT(SHA2(DATABASE(), 256), 32)), 0) AS acquired"
    )
    if (Number(lock[0].acquired) !== 1) throw new Error('Another workspace migration is running')
    try {
        const checks = await metadata(connection, 'SELECT @@SESSION.foreign_key_checks AS enabled')
        if (Number(checks[0].enabled) !== 1) throw new Error('Foreign key checks must be enabled before migration')
        const sessions = await metadata(
            connection,
            `SELECT ID FROM information_schema.PROCESSLIST
            WHERE DB = DATABASE() AND ID <> CONNECTION_ID()`
        )
        if (sessions.length)
            throw new Error('Other database sessions are connected; stop writers and close them before migrating')
        const tables = await metadata(
            connection,
            `SELECT TABLE_NAME AS name, ENGINE AS engine
            FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()`
        )
        if (tables.some(row => row.name === 'trazia_migrations')) {
            const applied = await metadata(
                connection,
                `SELECT workspace_id, completed FROM trazia_migrations
                WHERE id = '001_workspace_isolation'`
            )
            if (!applied.length || !applied[0].completed)
                throw new Error('Partial workspace migration; keep writers stopped and restore the verified backup')
            const [workspace] = await connection.execute<RowDataPacket[]>('SELECT name FROM workspaces WHERE id = ?', [
                applied[0].workspace_id,
            ])
            if (!workspace.length) throw new Error('Initial workspace not found; inspect migration state')
            if (options.name !== undefined && options.name !== workspace[0].name) {
                throw new Error('Migration already applied with a different workspace name; no data was changed')
            }
            await verifyKeys(connection, true)
            return { workspace_id: applied[0].workspace_id, already_applied: true }
        }
        if (
            domainTables.some(table => !tables.some(row => row.name === table.name && row.engine === 'InnoDB')) ||
            tables.some(row => ['workspaces', 'workspace_credentials'].includes(row.name))
        ) {
            throw new Error(
                'Expected the complete eleven-table legacy schema; partial or unknown workspace schemas require inspection'
            )
        }
        const allColumns = await metadata(
            connection,
            `SELECT TABLE_NAME AS tbl, COLUMN_NAME AS col, EXTRA AS extra
            FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() ORDER BY ORDINAL_POSITION`
        )
        const triggers = await metadata(
            connection,
            'SELECT EVENT_OBJECT_TABLE AS tbl FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = DATABASE()'
        )
        const names = domainTables.map(table => table.name)
        if (
            allColumns.some(
                row => names.includes(row.tbl) && (row.col === 'workspace_id' || /on update/i.test(row.extra))
            ) ||
            triggers.some(row => names.includes(row.tbl))
        )
            throw new Error('Schema drift or triggers detected; inspect before migrating')
        await verifyKeys(connection, false)
        const snapshots = []
        for (const table of domainTables) {
            const fields = allColumns.filter(row => row.tbl === table.name)
                .map(row => row.col as string)
            const query = `SELECT ${columns(fields)} FROM ${identifier(table.name)} ORDER BY ${columns(table.primary)}`
            const rows = await metadata(connection, query)
            snapshots.push({ query, hash: createHash('sha256')
                .update(JSON.stringify(rows))
                .digest('hex') })
        }
        await connection.query(`CREATE TABLE trazia_migrations (
            id VARCHAR(64) NOT NULL PRIMARY KEY, workspace_id ${uuidColumn} NOT NULL,
            completed TINYINT UNSIGNED NOT NULL DEFAULT 0
        ) ENGINE=InnoDB`)
        await connection.execute('INSERT INTO trazia_migrations (id, workspace_id) VALUES (?, ?)', [
            migrationId,
            initialWorkspaceId,
        ])
        await connection.query(workspaceDDL)
        await connection.query(credentialsDDL)
        await connection.execute('INSERT INTO workspaces (id, name) VALUES (?, ?)', [
            initialWorkspaceId,
            options.name ?? 'Personal',
        ])
        for (const table of domainTables) {
            await connection.query(`ALTER TABLE ${identifier(table.name)} ADD COLUMN workspace_id ${uuidColumn} NULL`)
            await connection.execute(`UPDATE ${identifier(table.name)} SET workspace_id = ?`, [initialWorkspaceId])
        }
        for (const table of domainTables) {
            if (table.foreign.length)
                await connection.query(
                    `ALTER TABLE ${identifier(table.name)} ${table.foreign
                        .map(([name]) => `DROP FOREIGN KEY ${identifier(name)}`)
                        .join(', ')}`
                )
        }
        for (const table of domainTables) {
            const actions = [
                `MODIFY COLUMN workspace_id ${uuidColumn} NOT NULL`,
                'DROP PRIMARY KEY',
                `ADD PRIMARY KEY (${columns(scoped(table.primary))})`,
                ...Object.entries(table.unique)
                    .flatMap(([name, fields]) => [
                        `DROP INDEX ${identifier(name)}`,
                        `ADD UNIQUE KEY ${identifier(name)} (${columns(scoped(fields))})`,
                    ]),
            ]
            if (['projects', 'tasks'].includes(table.name))
                actions.push('ADD KEY ix_workspace_created (workspace_id, created_at, id)')
            await connection.query(`ALTER TABLE ${identifier(table.name)} ${actions.join(', ')}`)
        }
        for (const table of domainTables) {
            const actions = [
                `ADD CONSTRAINT ${identifier(`fk_${table.name}_workspace`)} FOREIGN KEY (workspace_id) REFERENCES workspaces (id)`,
                ...table.foreign.map(
                    ([name, fields, parent, refs]) =>
                        `ADD CONSTRAINT ${identifier(name)} FOREIGN KEY (${columns(scoped(fields))}) REFERENCES ${identifier(parent)} (${columns(scoped(refs))})`
                ),
            ]
            await connection.query(`ALTER TABLE ${identifier(table.name)} ${actions.join(', ')}`)
        }
        await verifyKeys(connection, true)
        for (const snapshot of snapshots) {
            const rows = await metadata(connection, snapshot.query)
            if (createHash('sha256')
                .update(JSON.stringify(rows))
                .digest('hex') !== snapshot.hash) {
                throw new Error(
                    'Legacy data changed during migration; keep writers stopped and inspect the verified backup'
                )
            }
        }
        await connection.execute('UPDATE trazia_migrations SET completed = 1 WHERE id = ?', [migrationId])
        return { workspace_id: initialWorkspaceId, already_applied: false }
    } finally {
        await connection.query("SELECT RELEASE_LOCK(CONCAT('trazia:migration:', LEFT(SHA2(DATABASE(), 256), 32)))")
    }
}
