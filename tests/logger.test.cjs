const assert = require('node:assert/strict')
const { test } = require('node:test')
const http = require('node:http')
const { spawnSync } = require('node:child_process')
const { mkdtempSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const path = require('node:path')
const { captureHTTPLogs } = require('./helpers/http-log-output.cjs')

Object.assign(process.env, {
    DB_HOST: '127.0.0.1',
    DB_PORT: '1',
    DB_NAME: 'unused_logger_test',
    DB_USER: 'unused',
    DB_PASSWORD: 'logger-database-secret',
    LOG_REQUEST_BODY: 'true',
})
require('ts-node/register')
const database = require('../src/db/database')
const originalConnection = database.default
const { properties } = require('../src/config')
const { credentialHash } = require('../src/utils/credentials')
const App = require('../src/app').default

test('Morgan HTTP tracing preserves privacy, completion and response correlation', async t => {
    const output = captureHTTPLogs()
    const info = console.info
    let manual = 0
    console.info = () => {
        manual++
    }
    const key = `trazia_${'k'.repeat(43)}`
    const workspace = '11111111-1111-4111-8111-111111111111'
    const credential = '22222222-2222-4222-8222-222222222222'
    let queries = 0
    database.default = async () => ({
        execute: async (sql, values) => {
            queries++
            if (sql.includes('workspace_credentials') && values[0] === credentialHash(key)) {
                return [[{ id: workspace, name: 'Logger fixture', credential_id: credential, source_id: credential }]]
            }
            return [[]]
        },
        query: async () => [[]],
    })
    const server = await new App(0).Listen()
    let harness
    const request = async (url, body, options = {}) => {
        const response = await fetch(`http://127.0.0.1:${server.address().port}${url}`, {
            method: body === undefined ? 'GET' : 'POST',
            headers: {
                ...(options.anonymous ? {} : { 'X-Trazia-Key': key }),
                'Content-Type': 'application/json',
                ...options.headers,
            },
            ...(body === undefined ? {} : { body: options.raw ? body : JSON.stringify(body) }),
        })
        const result = await response.json()
        const id = response.headers.get('x-request-id')
        return { status: response.status, body: result, id, line: await output.waitFor(id) }
    }
    try {
        await t.test('one Morgan record for early 401; no manual emission or raw unprocessed body', async () => {
            const result = await request('/projects', '{"password":"raw-invalid-json-secret"', {
                anonymous: true,
                raw: true,
            })
            assert.equal(result.status, 401)
            assert.equal(queries, 0)
            assert.equal(manual, 0)
            assert.equal(result.body.error.request_id, result.id)
            assert.equal(output.lines.filter(line => line.includes(`request_id=${result.id}`)).length, 1)
            assert.match(result.line, /POST \/projects 401 [\d.]+ ms/)
            assert.ok(result.line.includes('error_code=UNAUTHORIZED'))
            assert.ok(result.line.includes('body=[not processed]'))
            assert.ok(!result.line.includes('raw-invalid-json-secret'))
            if (process.env.TRAZIA_LOG_EXAMPLES === '1') t.diagnostic(result.line)
        })
        await t.test(
            'readable completion metadata includes normalized route, IDs and sanitized params/query',
            async () => {
                const result = await request(`/projects/${workspace}?q=visible&api_key=query-secret`, undefined, {
                    headers: { 'X-Request-Id': 'untrusted-client-id' },
                })
                assert.equal(result.status, 404)
                assert.notEqual(result.id, 'untrusted-client-id')
                assert.equal(result.body.error.request_id, result.id)
                assert.match(result.line, /^\d{4}-\d{2}-\d{2}T\S+ GET \/projects\/:project_id 404 [\d.]+ ms/)
                assert.ok(result.line.includes(`workspace_id=${workspace}`))
                assert.ok(result.line.includes(`credential_id=${credential}`))
                assert.ok(result.line.includes(`params={"project_id":"${workspace}"}`))
                assert.ok(result.line.includes('"q":"visible"'))
                assert.ok(result.line.includes('"api_key":"[REDACTED]"'))
                assert.ok(!result.line.includes('query-secret'))
                assert.ok(!result.line.split(' request_id=')[0].includes('?'))
            }
        )
        await t.test(
            'enabled body preserves ordinary fields and recursively masks nested objects and arrays',
            async () => {
                const result = await request(
                    '/projects',
                    {
                        id: workspace,
                        code: 'LOG',
                        name: 'Traceable project',
                        password: 'password-secret',
                        apiKey: 'api-key-secret',
                        api_key: 'snake-key-secret',
                        access_token: 'access-secret',
                        refresh_token: 'refresh-secret',
                        secret: 'secret-value',
                        nested: {
                            normal: 'visible-normal-field',
                            items: [{ title: 'visible-array-field', password: 'array-secret' }],
                        },
                        Authorization: 'Bearer authorization-secret',
                        cookies: 'cookie-secret',
                        'X-Trazia-Key': key,
                    },
                    { headers: { Authorization: 'Bearer header-secret', Cookie: 'session=cookie-header-secret' } }
                )
                assert.equal(result.status, 400)
                assert.ok(result.line.includes('"name":"Traceable project"'))
                assert.ok(result.line.includes('visible-normal-field'))
                assert.ok(result.line.includes('visible-array-field'))
                for (const secret of [
                    'password-secret',
                    'api-key-secret',
                    'snake-key-secret',
                    'access-secret',
                    'refresh-secret',
                    'secret-value',
                    'array-secret',
                    'authorization-secret',
                    'cookie-secret',
                    'header-secret',
                    'cookie-header-secret',
                    key,
                ]) {
                    assert.ok(!result.line.includes(secret), secret)
                }
                for (const field of ['password', 'apiKey', 'api_key', 'access_token', 'refresh_token', 'secret']) {
                    assert.ok(result.line.includes(`"${field}":"[REDACTED]"`), field)
                }
                for (const field of ['Authorization', 'cookies', 'X-Trazia-Key'])
                    assert.ok(!result.line.includes(`"${field}"`))
                assert.equal(result.body.error.request_id, result.id)
                if (process.env.TRAZIA_LOG_EXAMPLES === '1') t.diagnostic(result.line)
            }
        )
        await t.test('credential strings in ordinary values and object keys cannot escape redaction', async () => {
            const result = await request('/projects', {
                name: 'Visible',
                arbitrary: `copy ${key}`,
                [key]: 'ordinary value',
                note: 'copy logger-database-secret',
            })
            assert.equal(result.status, 400)
            assert.ok(!result.line.includes(key))
            assert.ok(!result.line.includes('logger-database-secret'))
        })
        await t.test(
            'query sanitation handles nested arrays, and never prints raw query in the main route',
            async () => {
                const result = await request(
                    '/projects?filter[apiKey]=nested-query-secret&items[0][refresh_token]=array-query-secret&items[0][name]=visible-query&Authorization=query-auth-secret&cookie=query-cookie-secret'
                )
                assert.equal(result.status, 400)
                assert.ok(result.line.includes('visible-query'))
                for (const secret of [
                    'nested-query-secret',
                    'array-query-secret',
                    'query-auth-secret',
                    'query-cookie-secret',
                ])
                    assert.ok(!result.line.includes(secret))
                assert.ok(!result.line.split(' request_id=')[0].includes('?'))
            }
        )
        await t.test('disabled bodies still emit metadata and sanitized query', async () => {
            properties.logRequestBody = false
            try {
                const result = await request('/projects?q=visible-query', { name: 'disabled-body-marker' })
                assert.equal(result.status, 400)
                assert.ok(result.line.includes('body=[disabled]'))
                assert.ok(result.line.includes('visible-query'))
                assert.ok(result.line.includes(`workspace_id=${workspace}`))
                assert.ok(!result.line.includes('disabled-body-marker'))
            } finally {
                properties.logRequestBody = true
            }
        })
        await t.test('invalid JSON emits once with mapped error and body not processed', async () => {
            const result = await request('/projects', '{"password":"parser-secret",', { raw: true })
            assert.equal(result.status, 400)
            assert.equal(result.body.error.request_id, result.id)
            assert.equal(output.lines.filter(line => line.includes(`request_id=${result.id}`)).length, 1)
            assert.ok(result.line.includes('error_code=VALIDATION_ERROR'))
            assert.ok(result.line.includes('body=[not processed]'))
            assert.ok(!result.line.includes('parser-secret'))
            if (process.env.TRAZIA_LOG_EXAMPLES === '1') t.diagnostic(result.line)
        })
        await t.test('UTF-8 body preview is at most 4 KiB and explicitly truncated after sanitation', async () => {
            const result = await request('/projects', {
                name: 'Traceable',
                description: '🙂'.repeat(3000),
                password: 'truncation-secret',
            })
            const body = result.line.slice(result.line.indexOf(' body=') + 6)
            assert.ok(Buffer.byteLength(body) <= 4096)
            assert.ok(body.endsWith('...[TRUNCATED]'))
            assert.ok(!body.includes('\uFFFD'))
            assert.ok(!body.includes('truncation-secret'))
        })
        const express = require('express')
        const logger = require('../src/utils/logger')
        const { errorHandler } = require('../src/utils/errors')
        const app = express()
        app.use(logger.requestLogger)
        app.use(express.json())
        app.use(logger.captureRequestBody)
        app.post('/echo/:id', (req, res) => {
            const original = JSON.parse(JSON.stringify(req.body))
            req.body.normal = 'changed-by-controller'
            res.json({ original, responseOnly: 'never-log-response-body' })
        })
        app.get('/parameter/:api_key', (_req, res) => res.json({ ok: true }))
        app.get('/slow', (_req, res) => {
            res.write('headers already sent')
            const timer = setTimeout(() => res.end('finished'), 60)
            res.once('close', () => clearTimeout(timer))
        })
        let started
        app.get('/abort', (_req, res) => started(res.locals.requestId))
        app.use(errorHandler)
        harness = await new Promise(resolve => {
            const listener = app.listen(0, () => resolve(listener))
        })
        const base = `http://127.0.0.1:${harness.address().port}`
        await t.test('body copy does not mutate req.body or follow later controller mutations', async () => {
            const input = {
                normal: 'original-before-controller',
                password: 'preserved-input-secret',
                entries: [{ name: 'kept', secret: 'nested-input-secret' }],
            }
            const response = await fetch(`${base}/echo/example`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(input),
            })
            assert.deepEqual((await response.json()).original, input)
            const line = await output.waitFor(response.headers.get('x-request-id'))
            assert.ok(line.includes('original-before-controller'))
            for (const hidden of [
                'preserved-input-secret',
                'nested-input-secret',
                'changed-by-controller',
                'never-log-response-body',
            ])
                assert.ok(!line.includes(hidden))
            if (process.env.TRAZIA_LOG_EXAMPLES === '1') t.diagnostic(line)
        })
        await t.test(
            'sensitive route parameters are masked and route templates replace actual path values',
            async () => {
                const response = await fetch(`${base}/parameter/private-parameter-secret`)
                await response.json()
                const line = await output.waitFor(response.headers.get('x-request-id'))
                assert.ok(line.includes('GET /parameter/:api_key 200'))
                assert.ok(line.includes('params={"api_key":"[REDACTED]"}'))
                assert.ok(!line.includes('private-parameter-secret'))
            }
        )
        await t.test('duration includes response streaming, not only the time until headers', async () => {
            const response = await fetch(`${base}/slow`)
            await response.text()
            const line = await output.waitFor(response.headers.get('x-request-id'))
            assert.ok(Number(/ ([\d.]+) ms /.exec(line)[1]) >= 40)
            assert.equal(output.lines.filter(value => value.includes(response.headers.get('x-request-id'))).length, 1)
        })
        await t.test(
            'aborts before headers emit one record with total duration and no fabricated HTTP status',
            async () => {
                let client
                const id = await new Promise(resolve => {
                    started = resolve
                    client = http.get(`${base}/abort`)
                    client.on('error', () => {})
                })
                client.destroy()
                const line = await output.waitFor(id)
                assert.match(line, /GET \/abort - [\d.]+ ms/)
                assert.ok(line.includes('aborted=true'))
                assert.equal(output.lines.filter(value => value.includes(`request_id=${id}`)).length, 1)
                if (process.env.TRAZIA_LOG_EXAMPLES === '1') t.diagnostic(line)
            }
        )
        await t.test('aborts after headers also emit once rather than duplicating finish/close records', async () => {
            let client
            const id = await new Promise(resolve => {
                client = http.get(`${base}/slow`, response => {
                    response.once('data', () => {
                        resolve(response.headers['x-request-id'])
                        client.destroy()
                    })
                })
                client.on('error', () => {})
            })
            const line = await output.waitFor(id)
            assert.match(line, /GET \/slow 200 [\d.]+ ms/)
            assert.ok(line.includes('aborted=true'))
            assert.equal(output.lines.filter(value => value.includes(`request_id=${id}`)).length, 1)
        })
        await t.test('LOG_REQUEST_BODY defaults false, accepts true/false and rejects other values', () => {
            const directory = mkdtempSync(path.join(tmpdir(), 'trazia-log-config-'))
            try {
                const env = { ...process.env, TS_NODE_PROJECT: path.join(__dirname, '../tsconfig.json') }
                const script = `console.log(require(${JSON.stringify(path.join(__dirname, '../src/config.ts'))}).properties.logRequestBody)`
                for (const [value, expected] of [
                    [undefined, 'false'],
                    ['true', 'true'],
                    ['false', 'false'],
                    ['invalid', null],
                ]) {
                    if (value === undefined) delete env.LOG_REQUEST_BODY
                    else env.LOG_REQUEST_BODY = value
                    const result = spawnSync(
                        process.execPath,
                        ['-r', require.resolve('ts-node/register'), '-e', script],
                        { cwd: directory, env, encoding: 'utf8' }
                    )
                    assert.equal(result.status, expected === null ? 1 : 0)
                    if (expected !== null) assert.equal(result.stdout.trim(), expected)
                    else assert.ok(result.stderr.includes('Invalid environment variable: LOG_REQUEST_BODY'))
                }
            } finally {
                rmSync(directory, { recursive: true, force: true })
            }
        })
        assert.equal(manual, 0)
    } finally {
        if (harness) await new Promise(resolve => harness.close(resolve))
        await new Promise(resolve => server.close(resolve))
        database.default = originalConnection
        await (await originalConnection()).end()
        console.info = info
        output.restore()
    }
})
