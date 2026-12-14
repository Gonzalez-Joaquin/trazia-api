const assert = require('node:assert/strict')
const { test } = require('node:test')
const { randomUUID, createHash } = require('node:crypto')
const { readFileSync } = require('node:fs')
const { spawn, execFile } = require('node:child_process')
const { promisify } = require('node:util')
const path = require('node:path')

const enabled = process.env.TRAZIA_TEST_MYSQL === '1'

test('real MySQL: preserve legacy data and provision isolated workspaces', { skip: !enabled }, async t => {
    assert.ok(['127.0.0.1', 'localhost', '::1'].includes(process.env.DB_HOST), 'test server must be loopback')
    assert.match(
        process.env.DB_NAME ?? '',
        /^trazia_[a-z0-9_]*test[a-z0-9_]*$/,
        'requires an explicit disposable test database'
    )
    require('ts-node/register')
    const mysql = require('mysql2/promise')
    const { properties } = require('../src/config')
    const { migrateWorkspaces, initialWorkspaceId, domainTables } = require('../src/db/workspace-migration')
    const { provisionWorkspace } = require('../src/utils/workspaces')
    const { normalizedJSON } = require('../src/utils/mutation')
    const getConnection = require('../src/db/database').default
    const App = require('../src/app').default
    const connection = await mysql.createConnection({ ...properties.database, timezone: 'Z', multipleStatements: true })
    let server
    let child
    const logs = []
    const originalInfo = console.info
    console.info = line => logs.push(JSON.parse(line))
    const old = Object.fromEntries(
        [
            'project',
            'task',
            'session',
            'source',
            'message',
            'execution',
            'interval',
            'activity',
            'event',
            'operation',
        ].map(name => [name, randomUUID()])
    )
    const stamp = '2026-01-01 00:00:00.000'
    const options = { maintenanceConfirmed: true, backupConfirmed: true, name: 'Legacy personal test workspace' }
    const execute = (sql, values = []) => connection.execute(sql, values)
    const quote = value => {
        assert.match(value, /^[a-z_]+$/)
        return `\`${value}\``
    }
    const snapshot = async () => {
        const result = {}
        for (const table of domainTables) {
            const [rows] = await connection.query(
                `SELECT * FROM ${quote(table.name)} ORDER BY ${table.primary.map(quote).join(',')}`
            )
            result[table.name] = rows.map(({ workspace_id, ...row }) => row)
        }
        return result
    }
    try {
        const [existing] = await connection.query('SHOW TABLES')
        assert.equal(existing.length, 0, 'refuse to initialize a nonempty database; never drop or truncate data')
        const schema = readFileSync(path.join(__dirname, '../docs/01_schema.sql'), 'utf8').replace(
            /CREATE DATABASE IF NOT EXISTS `bitacora_ia`[\s\S]*?;\s*USE `bitacora_ia`;/,
            ''
        )
        assert.ok(!schema.includes('USE `bitacora_ia`'))
        await connection.query(schema)
        await execute('INSERT INTO projects (id,code,name,created_at,updated_at) VALUES (?,?,?,?,?)', [
            old.project,
            'LEGACY',
            'Legacy fixture project',
            stamp,
            stamp,
        ])
        await execute('INSERT INTO tasks (id,project_id,title,created_at,updated_at) VALUES (?,?,?,?,?)', [
            old.task,
            old.project,
            'Legacy fixture task',
            stamp,
            stamp,
        ])
        await execute(
            `INSERT INTO sessions (id,project_id,source_id,external_session_id,agent_name,title,default_task_id,opened_at,last_activity_at,created_at,updated_at)
            VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
            [
                old.session,
                old.project,
                old.source,
                'legacy-session',
                'OpenCode',
                'Legacy fixture session',
                old.task,
                stamp,
                stamp,
                stamp,
                stamp,
            ]
        )
        await execute(
            `INSERT INTO messages (id,project_id,session_id,external_message_id,task_id,role,content,occurred_at,created_at)
            VALUES (?,?,?,?,?,'user','Legacy fixture message',?,?)`,
            [old.message, old.project, old.session, 'legacy-message', old.task, stamp, stamp]
        )
        await execute(
            `INSERT INTO executions (id,project_id,session_id,task_id,status,started_at,finished_at,timing_status,created_at,updated_at)
            VALUES (?,?,?,?,'completed',?,'2026-01-01 00:00:01.000','complete',?,?)`,
            [old.execution, old.project, old.session, old.task, stamp, stamp, stamp]
        )
        await execute(
            "INSERT INTO execution_messages (execution_id,message_id,relation,created_at) VALUES (?,?,'request',?)",
            [old.execution, old.message, stamp]
        )
        await execute(
            `INSERT INTO execution_intervals (id,execution_id,kind,started_at,ended_at)
            VALUES (?,?,'active',?,'2026-01-01 00:00:01.000')`,
            [old.interval, old.execution, stamp]
        )
        await execute(
            `INSERT INTO activities (id,project_id,session_id,execution_id,task_id,kind,title,occurred_at,evidence,created_at)
            VALUES (?,?,?,?,?,'note','Legacy fixture activity',?,'[]',?)`,
            [old.activity, old.project, old.session, old.execution, old.task, stamp, stamp]
        )
        await execute(
            `INSERT INTO ingestion_events (event_id,source_id,project_id,event_type,occurred_at,payload,event_hash,execution_id,lifecycle_sequence,lifecycle_hash)
            VALUES (?,?,?,'execution.started',?,'{}',?,?,1,?)`,
            [old.event, old.source, randomUUID(), stamp, 'a'.repeat(64), randomUUID(), 'b'.repeat(64)]
        )
        await execute(
            `INSERT INTO assignment_operations (id,project_id,operation_type,source,evidence_message_id,before_state,after_state,result,created_at)
            VALUES (?,?,'record_assignment','user',?,'{}','{}','{}',?)`,
            [old.operation, old.project, old.message, stamp]
        )
        const legacyBody = { id: old.project, code: 'LEGACY', name: 'Legacy fixture project' }
        const legacyResult = {
            id: old.project,
            code: 'LEGACY',
            name: 'Legacy fixture project',
            repository_url: null,
            default_branch: null,
            active: true,
            revision: 1,
            created_at: '2026-01-01T00:00:00.000Z',
            updated_at: '2026-01-01T00:00:00.000Z',
        }
        await execute(
            `INSERT INTO idempotency_keys (id,method,request_path,request_hash,response_status,response_body,created_at)
            VALUES (?,'POST','/api/v1/projects',?,201,?,?)`,
            [
                old.operation,
                createHash('sha256').update(normalizedJSON(legacyBody)).digest('hex'),
                JSON.stringify(legacyResult),
                stamp,
            ]
        )
        const before = await snapshot()

        await t.test('migration refuses missing maintenance/backup confirmation without changing data', async () => {
            await assert.rejects(migrateWorkspaces(connection, { ...options, backupConfirmed: false }), /backup/)
            assert.deepEqual(await snapshot(), before)
        })
        await t.test('migration refuses another connected writer without starting DDL', async () => {
            const other = await mysql.createConnection(properties.database)
            try {
                await assert.rejects(migrateWorkspaces(connection, options), /Other database sessions/)
                assert.deepEqual(await snapshot(), before)
            } finally {
                await other.end()
            }
        })
        await t.test('migration refuses disabled foreign key checks without changing data', async () => {
            await connection.query('SET SESSION foreign_key_checks = 0')
            try {
                await assert.rejects(migrateWorkspaces(connection, options), /Foreign key checks must be enabled/)
                assert.deepEqual(await snapshot(), before)
            } finally {
                await connection.query('SET SESSION foreign_key_checks = 1')
            }
        })
        const migration = await migrateWorkspaces(connection, options)
        assert.equal(migration.workspace_id, initialWorkspaceId)
        await t.test(
            'migration preserves every legacy value in all eleven tables and is safely recognized on rerun',
            async () => {
                assert.deepEqual(await snapshot(), before)
                for (const table of domainTables) {
                    const [rows] = await execute(
                        `SELECT COUNT(*) AS n FROM ${quote(table.name)} WHERE workspace_id = ?`,
                        [initialWorkspaceId]
                    )
                    assert.equal(Number(rows[0].n), 1, table.name)
                }
                assert.deepEqual(await migrateWorkspaces(connection, options), {
                    workspace_id: initialWorkspaceId,
                    already_applied: true,
                })
            }
        )
        await t.test('migration rerun rejects an incompatible explicit name without mutating data', async () => {
            const original = await snapshot()
            const [workspace] = await execute('SELECT * FROM workspaces WHERE id = ?', [initialWorkspaceId])
            await assert.rejects(
                migrateWorkspaces(connection, {
                    ...options,
                    name: 'Explicitly different personal workspace',
                }),
                /name/i
            )
            assert.deepEqual(await snapshot(), original)
            const [after] = await execute('SELECT * FROM workspaces WHERE id = ?', [initialWorkspaceId])
            assert.deepEqual(after, workspace)
            assert.deepEqual(
                await migrateWorkspaces(connection, {
                    maintenanceConfirmed: true,
                    backupConfirmed: true,
                }),
                { workspace_id: initialWorkspaceId, already_applied: true }
            )
        })
        const a = await provisionWorkspace('', 'A laptop fixture', initialWorkspaceId)
        const b = await provisionWorkspace('B personal fixture', 'B laptop fixture')
        const secondA = await provisionWorkspace('', 'A desktop fixture', initialWorkspaceId)
        await t.test(
            'only hashes are stored; installations retain separate source identities in one workspace',
            async () => {
                assert.notEqual(a.credential.source_id, secondA.credential.source_id)
                assert.equal(a.workspace.id, secondA.workspace.id)
                const [rows] = await execute('SELECT * FROM workspace_credentials')
                assert.equal(rows.length, 3)
                assert.ok(rows.every(row => /^[0-9a-f]{64}$/.test(row.key_hash)))
                assert.ok(!JSON.stringify(rows).includes(a.credential.key))
            }
        )
        await t.test(
            'all legacy identity keys, events, derived intervals and assignment operations are workspace-scoped',
            async () => {
                for (const table of domainTables) {
                    const [fields] = await execute(
                        `SELECT COLUMN_NAME AS name, EXTRA AS extra FROM information_schema.COLUMNS
                    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? ORDER BY ORDINAL_POSITION`,
                        [table.name]
                    )
                    const names = fields
                        .filter(row => row.name !== 'workspace_id' && !/GENERATED/.test(row.extra))
                        .map(row => row.name)
                    await execute(
                        `INSERT INTO ${quote(table.name)} (workspace_id,${names.map(quote).join(',')})
                    SELECT ?,${names.map(quote).join(',')} FROM ${quote(table.name)} WHERE workspace_id = ?`,
                        [b.workspace.id, a.workspace.id]
                    )
                }
            }
        )

    } finally {
        console.info = originalInfo
        if (child) child.kill('SIGTERM')
        if (server) await new Promise(resolve => server.close(resolve))
        await connection.end()
        await (await getConnection()).end()
    }
})
