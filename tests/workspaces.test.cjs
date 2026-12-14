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

require('ts-node/register')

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
