const assert = require('node:assert/strict')
const { test } = require('node:test')
const { randomUUID, createHash } = require('node:crypto')
const { readFileSync } = require('node:fs')
const { spawn, execFile } = require('node:child_process')
const { promisify } = require('node:util')
const path = require('node:path')
const { captureHTTPLogs } = require('./helpers/http-log-output.cjs')

const enabled = process.env.TRAZIA_TEST_MYSQL === '1'

test('real MySQL: migrate legacy data and isolate two personal workspaces', { skip: !enabled }, async t => {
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
    const logOutput = captureHTTPLogs()
    const logs = logOutput.lines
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

        server = await new App(0).Listen()
        let base = `http://127.0.0.1:${server.address().port}`
        const request = async (key, method, url, body, idempotency = randomUUID(), headers = {}) => {
            const response = await fetch(base + url, {
                method,
                headers: {
                    ...(key ? { 'X-Trazia-Key': key } : {}),
                    'Content-Type': 'application/json',
                    'Idempotency-Key': idempotency,
                    ...headers,
                },
                ...(body === undefined ? {} : { body: JSON.stringify(body) }),
            })
            return {
                status: response.status,
                body: await response.json(),
                requestId: response.headers.get('x-request-id'),
            }
        }
        const callA = (...args) => request(a.credential.key, ...args)
        const callB = (...args) => request(b.credential.key, ...args)
        await t.test('missing, invalid and disabled credentials/workspaces fail; health remains public', async () => {
            for (const key of [undefined, 'invalid', `trazia_${'x'.repeat(43)}`])
                assert.equal((await request(key, 'GET', '/projects')).status, 401)
            assert.equal((await request(undefined, 'GET', '/health')).status, 200)
            await execute('UPDATE workspace_credentials SET active=0 WHERE id=?', [a.credential.id])
            assert.equal((await callA('GET', '/projects')).status, 401)
            await execute('UPDATE workspace_credentials SET active=1 WHERE id=?', [a.credential.id])
            await execute('UPDATE workspaces SET active=0 WHERE id=?', [a.workspace.id])
            assert.equal((await callA('GET', '/projects')).status, 401)
            await execute('UPDATE workspaces SET active=1 WHERE id=?', [a.workspace.id])
        })
        const projectA = { id: randomUUID(), code: 'OUL', name: 'Workspace fixture A' }
        const projectB = { id: randomUUID(), code: 'OUL', name: 'Workspace fixture B' }
        const projectKey = randomUUID()
        let createdA, createdB
        await t.test(
            'both workspaces create OUL with the same idempotency key and replay their own result',
            async () => {
                createdA = await callA('POST', '/projects', projectA, projectKey)
                createdB = await callB('POST', '/projects', projectB, projectKey)
                assert.equal(createdA.status, 201)
                assert.equal(createdB.status, 201)
                for (const [call, input, result] of [
                    [callA, projectA, createdA],
                    [callB, projectB, createdB],
                ]) {
                    const replay = await call('POST', '/projects', input, projectKey)
                    assert.equal(replay.status, 201)
                    assert.deepEqual(replay.body, result.body)
                    assert.equal(
                        (await call('POST', '/projects', { ...input, name: 'Different' }, projectKey)).status,
                        409
                    )
                    assert.equal((await call('POST', '/projects', { ...input, id: randomUUID() })).status, 409)
                }
                const legacyReplay = await callA('POST', '/projects', legacyBody, old.operation)
                assert.equal(legacyReplay.status, 201)
                assert.deepEqual(legacyReplay.body, legacyResult)
            }
        )
        const taskA = { id: randomUUID(), project_id: projectA.id, title: 'Fixture task A' }
        const taskB = { id: randomUUID(), project_id: projectB.id, title: 'Fixture task B' }
        await t.test(
            'task creation and project/task list/detail queries stay inside the credential workspace',
            async () => {
                for (const [call, task] of [
                    [callA, taskA],
                    [callB, taskB],
                ])
                    assert.equal((await call('POST', '/tasks', task)).status, 201)
                for (const [call, ownProject, otherProject, ownTask, otherTask] of [
                    [callA, projectA, projectB, taskA, taskB],
                    [callB, projectB, projectA, taskB, taskA],
                ]) {
                    const projects = await call('GET', '/projects')
                    assert.ok(projects.body.data.some(row => row.id === ownProject.id))
                    assert.ok(!projects.body.data.some(row => row.id === otherProject.id))
                    const tasks = await call('GET', '/tasks')
                    assert.ok(tasks.body.data.some(row => row.id === ownTask.id))
                    assert.ok(!tasks.body.data.some(row => row.id === otherTask.id))
                    assert.equal((await call('GET', `/projects/${ownProject.id}`)).body.id, ownProject.id)
                    assert.equal((await call('GET', `/tasks/${ownTask.id}`)).body.id, ownTask.id)
                    assert.equal((await call('GET', `/projects/${otherProject.id}`)).status, 404)
                    assert.equal((await call('GET', `/tasks/${otherTask.id}`)).status, 404)
                    const counts = await snapshot()
                    assert.equal(
                        (
                            await call('PATCH', `/projects/${otherProject.id}`, {
                                expected_revision: 1,
                                name: 'Forbidden',
                            })
                        ).status,
                        404
                    )
                    assert.equal(
                        (await call('PATCH', `/tasks/${otherTask.id}`, { expected_revision: 1, title: 'Forbidden' }))
                            .status,
                        404
                    )
                    assert.deepEqual(await snapshot(), counts, 'rejected writes preserve persisted data')
                }
                assert.equal((await request(secondA.credential.key, 'GET', `/projects/${projectA.id}`)).status, 200)
            }
        )
        await t.test('cross-workspace project relations are hidden by API and rejected by MySQL', async () => {
            assert.equal(
                (
                    await callA('POST', '/tasks', {
                        id: randomUUID(),
                        project_id: projectB.id,
                        title: 'Forbidden relation',
                    })
                ).status,
                404
            )
            await assert.rejects(
                execute('INSERT INTO tasks (workspace_id,id,project_id,title) VALUES (?,?,?,?)', [
                    a.workspace.id,
                    randomUUID(),
                    projectB.id,
                    'Forbidden SQL relation',
                ]),
                { code: 'ER_NO_REFERENCED_ROW_2' }
            )
            await assert.rejects(
                execute(
                    'INSERT INTO execution_messages (workspace_id,execution_id,message_id,relation) VALUES (?,?,?,?)',
                    [randomUUID(), old.execution, old.message, 'request']
                ),
                { code: 'ER_NO_REFERENCED_ROW_2' }
            )
        })
        await t.test('PATCH replay precedes revision checks and never increments a second time', async () => {
            const patchKey = randomUUID()
            for (const [call, project, task] of [
                [callA, projectA, taskA],
                [callB, projectB, taskB],
            ]) {
                for (const [url, body] of [
                    [
                        `/projects/${project.id}`,
                        { expected_revision: 1, name: 'Updated fixture', repository_url: null },
                    ],
                    [`/tasks/${task.id}`, { expected_revision: 1, status: 'resolved' }],
                ]) {
                    const first = await call('PATCH', url, body, url.includes('/tasks/') ? task.id : patchKey)
                    assert.equal(first.status, 200)
                    assert.equal(first.body.revision, 2)
                    const replay = await call('PATCH', url, body, url.includes('/tasks/') ? task.id : patchKey)
                    assert.equal(replay.status, 200)
                    assert.deepEqual(replay.body, first.body)
                    assert.deepEqual((await call('GET', url)).body, first.body)
                    assert.equal((await call('PATCH', url, body)).status, 409)
                }
            }
        })
        await t.test('workspace-bound cursors reject cross-workspace/resource/filter reuse', async () => {
            for (const resource of ['projects', 'tasks']) {
                const first = await callA('GET', `/${resource}?limit=1`)
                assert.equal(first.status, 200)
                assert.ok(first.body.page.next_cursor)
                const cursor = encodeURIComponent(first.body.page.next_cursor)
                assert.equal((await callA('GET', `/${resource}?limit=1&cursor=${cursor}`)).status, 200)
                assert.equal((await callB('GET', `/${resource}?limit=1&cursor=${cursor}`)).status, 400)
                assert.equal((await callA('GET', `/${resource}?limit=1&q=changed&cursor=${cursor}`)).status, 400)
            }
        })
        await t.test('body/query/free-header workspace spoofing cannot change authorization', async () => {
            assert.equal(
                (await callA('POST', '/projects', { ...projectB, id: randomUUID(), workspace_id: b.workspace.id }))
                    .status,
                400
            )
            assert.equal(
                (
                    await callA('PATCH', `/projects/${projectA.id}`, {
                        expected_revision: 2,
                        name: 'Spoof',
                        workspace_id: b.workspace.id,
                    })
                ).status,
                400
            )
            assert.equal((await callA('GET', `/projects?workspace_id=${b.workspace.id}`)).status, 400)
            assert.equal(
                (
                    await request(a.credential.key, 'GET', `/projects/${projectB.id}`, undefined, randomUUID(), {
                        'X-Workspace-Id': b.workspace.id,
                    })
                ).status,
                404
            )
        })
        await t.test(
            'families, aliases, counts and interval metrics do not mix identical IDs across workspaces',
            async () => {
                const alias = randomUUID()
                for (const [workspace, jira, count] of [
                    [a.workspace.id, 'LEGACY-1', 1],
                    [b.workspace.id, 'LEGACY-2', 2],
                ]) {
                    await execute('UPDATE tasks SET jira_key=? WHERE workspace_id=? AND id=?', [
                        jira,
                        workspace,
                        old.task,
                    ])
                    await execute(
                        'INSERT INTO tasks (workspace_id,id,project_id,title,merged_into_task_id) VALUES (?,?,?,?,?)',
                        [workspace, alias, old.project, 'Alias fixture', old.task]
                    )
                    for (let n = 0; n < count; n++)
                        await execute(
                            `INSERT INTO messages (workspace_id,id,project_id,session_id,external_message_id,task_id,role,content,occurred_at)
                    VALUES (?,?,?,?,?,?,'user','Alias fixture message',?)`,
                            [workspace, randomUUID(), old.project, old.session, `alias-${n}`, alias, stamp]
                        )
                }
                const left = await callA('GET', `/tasks/${alias}`)
                const right = await callB('GET', `/tasks/${alias}`)
                assert.equal(left.body.display_ref, 'LEGACY-1')
                assert.equal(right.body.display_ref, 'LEGACY-2')
                assert.equal(left.body.user_message_count, 2)
                assert.equal(right.body.user_message_count, 3)
                for (const result of [left, right]) {
                    assert.equal(result.body.session_count, 1)
                    assert.equal(result.body.metrics.execution_count, 1)
                    assert.equal(result.body.metrics.accumulated_active_ms, 1000)
                    assert.equal(result.body.metrics.union_active_ms, 1000)
                }
            }
        )
        await t.test('concurrent writes and replays in A and B preserve request-local isolation', async () => {
            const key = randomUUID()
            const inputs = [
                [callA, { id: randomUUID(), code: 'CONCURRENT', name: 'Concurrent A fixture' }],
                [callB, { id: randomUUID(), code: 'CONCURRENT', name: 'Concurrent B fixture' }],
            ]
            const results = await Promise.all(
                inputs.flatMap(([call, body]) => Array.from({ length: 4 }, () => call('POST', '/projects', body, key)))
            )
            results.forEach(result => assert.equal(result.status, 201))
            for (let index = 0; index < results.length; index++)
                assert.equal(results[index].body.id, inputs[index < 4 ? 0 : 1][1].id)
            const checks = await Promise.all(
                Array.from({ length: 12 }, (_, index) =>
                    index % 2 ? callA('GET', `/projects/${projectB.id}`) : callB('GET', `/projects/${projectA.id}`)
                )
            )
            checks.forEach(result => assert.equal(result.status, 404))
        })
        await t.test('rejected boundary inputs preserve all domain values and validation output', async () => {
            for (const [url, field, message] of [
                ['/projects?limit=0', 'limit', 'Invalid value'],
                ['/tasks?limit=1&limit=2', 'limit', 'Expected a single query value'],
                ['/tasks?cursor=broken', 'cursor', 'Invalid cursor or changed filters'],
            ]) {
                const original = await snapshot()
                const result = await callA('GET', url)
                assert.equal(result.status, 400)
                assert.deepEqual(result.body.error, {
                    code: 'VALIDATION_ERROR',
                    message: 'Invalid request',
                    request_id: result.requestId,
                    details: [{ field, message }],
                })
                assert.deepEqual(await snapshot(), original)
            }
        })
        await t.test(
            'Morgan emits one sanitized completion record with workspace metadata and optional body',
            async () => {
                const marker = 'do-not-log-conversation-fixture'
                const created = await callA('POST', '/tasks', {
                    id: randomUUID(),
                    project_id: projectA.id,
                    title: marker,
                    description: marker,
                })
                const listed = await callA('GET', `/tasks?q=${marker}`)
                const createdLog = await logOutput.waitFor(created.requestId)
                const listedLog = await logOutput.waitFor(listed.requestId)
                const output = logs.join('\n')
                for (const secret of [a.credential.key, b.credential.key, secondA.credential.key])
                    assert.ok(!output.includes(secret))
                assert.ok(createdLog.includes(`workspace_id=${a.workspace.id}`))
                assert.ok(createdLog.includes(`credential_id=${a.credential.id}`))
                assert.equal(logs.filter(line => line.includes(`request_id=${created.requestId}`)).length, 1)
                assert.ok(createdLog.includes(properties.logRequestBody ? `"title":"${marker}"` : 'body=[disabled]'))
                assert.ok(listedLog.includes(`query={"q":"${marker}"}`))
                assert.ok(!createdLog.includes('response='))
            }
        )
        await t.test(
            'local CLI issues another installation credential without creating another workspace',
            async () => {
                const { stdout } = await promisify(execFile)(
                    process.execPath,
                    [
                        '-r',
                        'ts-node/register',
                        'src/commands/workspaces.ts',
                        'issue',
                        '--workspace-id',
                        a.workspace.id,
                        '--client-name',
                        'CLI fixture',
                    ],
                    { cwd: path.join(__dirname, '..'), env: process.env }
                )
                const issued = JSON.parse(stdout.trim())
                assert.equal(issued.workspace.id, a.workspace.id)
                assert.equal((await request(issued.credential.key, 'GET', `/projects/${projectA.id}`)).status, 200)
                const created = await promisify(execFile)(
                    process.execPath,
                    [
                        '-r',
                        'ts-node/register',
                        'src/commands/workspaces.ts',
                        'create',
                        '--name',
                        'CLI personal fixture',
                        '--client-name',
                        'CLI laptop fixture',
                    ],
                    { cwd: path.join(__dirname, '..'), env: process.env }
                )
                const person = JSON.parse(created.stdout.trim())
                assert.notEqual(person.workspace.id, a.workspace.id)
                assert.notEqual(person.workspace.id, b.workspace.id)
                const projects = await request(person.credential.key, 'GET', '/projects')
                assert.equal(projects.status, 200)
                assert.deepEqual(projects.body.data, [], 'new workspaces never copy fixed-UUID legacy seed projects')
            }
        )
        await t.test('concurrent PATCH replays increment each workspace exactly once', async () => {
            const id = randomUUID()
            const createKey = randomUUID()
            const patchKey = randomUUID()
            for (const call of [callA, callB]) {
                const result = await call(
                    'POST',
                    '/projects',
                    { id, code: 'OWNPATCH', name: 'Concurrent replay fixture' },
                    createKey
                )
                assert.equal(result.status, 201)
            }
            const results = await Promise.all(
                [callA, callB].flatMap(call =>
                    Array.from({ length: 3 }, () =>
                        call(
                            'PATCH',
                            `/projects/${id}`,
                            {
                                expected_revision: 1,
                                name: 'Patched exactly once',
                            },
                            patchKey
                        )
                    )
                )
            )
            for (const result of results) {
                assert.equal(result.status, 200)
                assert.equal(result.body.revision, 2)
            }
            for (const call of [callA, callB]) assert.equal((await call('GET', `/projects/${id}`)).body.revision, 2)
        })
        await t.test('records remain accessible after restarting the API process', async () => {
            await new Promise(resolve => server.close(resolve))
            server = undefined
            const script = `const App=require('./src/app').default;const db=require('./src/db/database').default;new App(0).Listen().then(server=>{console.log('READY:'+server.address().port);process.on('SIGTERM',()=>server.close(async()=>{await(await db()).end();process.exit(0)}))})`
            child = spawn(process.execPath, ['-r', 'ts-node/register', '-e', script], {
                cwd: path.join(__dirname, '..'),
                env: process.env,
                stdio: ['ignore', 'pipe', 'pipe'],
            })
            const port = await new Promise((resolve, reject) => {
                let output = ''
                const timer = setTimeout(() => reject(new Error('API restart timed out')), 15000)
                child.on('error', error => {
                    clearTimeout(timer)
                    reject(error)
                })
                child.on('exit', code => {
                    clearTimeout(timer)
                    reject(new Error(`Restarted API exited early (${code})`))
                })
                child.stdout.on('data', chunk => {
                    output += chunk.toString()
                    const ready = /READY:(\d+)/.exec(output)
                    if (ready) {
                        clearTimeout(timer)
                        resolve(Number(ready[1]))
                    }
                })
            })
            base = `http://127.0.0.1:${port}`
            assert.equal((await callA('GET', `/projects/${projectA.id}`)).body.id, projectA.id)
            assert.equal((await callB('GET', `/tasks/${taskB.id}`)).body.id, taskB.id)
            assert.equal((await callA('GET', `/projects/${old.project}`)).body.name, 'Legacy fixture project')
            const exit = new Promise(resolve => child.once('exit', resolve))
            child.kill('SIGTERM')
            await exit
            child = undefined
        })
    } finally {
        logOutput.restore()
        if (child) child.kill('SIGTERM')
        if (server) await new Promise(resolve => server.close(resolve))
        await connection.end()
        await (await getConnection()).end()
    }
})
