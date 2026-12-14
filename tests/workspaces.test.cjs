const assert = require('node:assert/strict')
const { test } = require('node:test')
const { spawnSync } = require('node:child_process')

Object.assign(process.env, {
    DB_HOST: '127.0.0.1',
    DB_PORT: '1',
    DB_NAME: 'unused_workspace_unit_test',
    DB_USER: 'unused',
    DB_PASSWORD: '',
})

test('installation keys contain 256 random bits and only their SHA-256 digest is persisted', () => {
    const { generateCredential, credentialHash, credentialPattern } = require('../src/utils/credentials')
    const keys = Array.from({ length: 16 }, generateCredential)
    assert.equal(new Set(keys).size, keys.length)
    for (const key of keys) {
        assert.match(key, credentialPattern)
        assert.equal(Buffer.from(key.slice('trazia_'.length), 'base64url').length, 32)
        assert.match(credentialHash(key), /^[0-9a-f]{64}$/)
        assert.equal(credentialHash(key), credentialHash(key))
        assert.notEqual(credentialHash(key), key)
    }
})

test('cursor binding includes resource, filters and the authenticated workspace', () => {
    const { page, cursorWhere } = require('../src/utils/pagination')
    const rows = [
        { id: '11111111-1111-4111-8111-111111111111', created_at: '2026-01-01T00:00:00.000Z' },
        { id: '22222222-2222-4222-8222-222222222222', created_at: '2025-01-01T00:00:00.000Z' },
    ]
    const first = page(rows, 'projects', { limit: 1 }, 'workspace-a')
    const query = { limit: 1, cursor: first.page.next_cursor }
    assert.ok(cursorWhere('projects', query, 'p', 'workspace-a').sql)
    for (const [resource, filters, workspace] of [
        ['projects', query, 'workspace-b'],
        ['tasks', query, 'workspace-a'],
        ['projects', { ...query, q: 'changed' }, 'workspace-a'],
    ])
        assert.throws(() => cursorWhere(resource, filters, 'p', workspace), { code: 'VALIDATION_ERROR' })
})

test('local administration help and invalid options require no DB connection and fail closed', () => {
    const env = { ...process.env }
    for (const name of ['DB_HOST', 'DB_NAME', 'DB_USER', 'DB_PASSWORD']) delete env[name]
    const invoke = args =>
        spawnSync(process.execPath, ['-r', 'ts-node/register', 'src/commands/workspaces.ts', ...args], {
            env,
            encoding: 'utf8',
        })
    const help = invoke(['--help'])
    assert.equal(help.status, 0)
    assert.match(help.stdout, /X-Trazia-Key/)
    for (const args of [
        ['create', '--unknown', 'value'],
        ['migrate'],
        ['issue', '--workspace-id', 'invalid', '--client-name', 'Fixture'],
    ]) {
        const result = invoke(args)
        assert.equal(result.status, 1)
        assert.ok(
            !result.stderr.includes('Missing required environment variable'),
            'reject CLI input before loading configuration'
        )
    }
})
require('ts-node/register')

const database = require('../src/db/database')
const original = database.default
const App = require('../src/app').default

test('an absent installation key blocks all eight business operations before querying', async () => {
    let queries = 0
    database.default = async () => ({
        query: async () => {
            queries++
            return [[]]
        },
        execute: async () => {
            queries++
            return [[]]
        },
    })
    const server = await new App(0).Listen()
    try {
        const base = `http://127.0.0.1:${server.address().port}`
        const id = '11111111-1111-4111-8111-111111111111'
        for (const resource of ['projects', 'tasks']) {
            for (const [method, suffix] of [
                ['GET', ''],
                ['POST', ''],
                ['GET', `/${id}`],
                ['PATCH', `/${id}`],
            ]) {
                const response = await fetch(`${base}/${resource}${suffix}`, { method })
                assert.equal(response.status, 401, `${method} /${resource}${suffix}`)
                assert.equal((await response.json()).error.code, 'UNAUTHORIZED')
            }
        }
        assert.equal(queries, 0, 'missing credentials must not reach business SQL')
        assert.equal((await fetch(`${base}/health`)).status, 200)
    } finally {
        await new Promise(resolve => server.close(resolve))
        database.default = original
        await (await original()).end()
    }
})
