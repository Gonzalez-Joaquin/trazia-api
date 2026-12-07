import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

const root = fileURLToPath(new URL('../', import.meta.url))
const filename = 'src/formatting-fixture.ts'

function runCli(binary, args, input) {
    const result = spawnSync(process.execPath, [join(root, 'node_modules', binary), ...args], {
        cwd: root,
        input,
        encoding: 'utf8',
    })
    assert.ifError(result.error)
    assert.equal(result.status, 0, result.stderr || result.stdout)
    return result.stdout
}

function format(input) {
    const pretty = runCli('prettier/bin/prettier.cjs', ['--stdin-filepath', filename], input)
    const results = JSON.parse(
        runCli('eslint/bin/eslint.js', ['--stdin', '--stdin-filename', filename, '--fix-dry-run', '--format', 'json'], pretty)
    )
    assert.deepEqual(results[0].messages, [])
    return results[0].output ?? pretty
}

test('automatically breaks chained calls after the initial route call', () => {
    assert.equal(
        format("defaultRoutes.route('/').get(controller.getAll).post(controller.create)"),
        "defaultRoutes.route('/')\n    .get(controller.getAll)\n    .post(controller.create)\n"
    )
    assert.equal(
        format("defaultRoutes.route('/').get(controller.getAll)"),
        "defaultRoutes.route('/')\n    .get(controller.getAll)\n"
    )
})

test('preserves single quotes, no semicolons, and four-space indentation', () => {
    assert.equal(
        format('function register(){defaultRoutes.route("/").get(controller.getAll);}'),
        "function register() {\n    defaultRoutes.route('/')\n        .get(controller.getAll)\n}\n"
    )
})

test('retains width 120 without unnecessarily wrapping a single call', () => {
    const config = JSON.parse(readFileSync(join(root, '.prettierrc'), 'utf8'))
    assert.equal(config.printWidth, 120)
    const input = "registerRoutes('/a-route-with-a-description-long-enough-to-exceed-sixty-columns')"
    assert.ok(input.length > 60 && input.length < 120)
    assert.equal(format(input), `${input}\n`)
    assert.equal(format("defaultRoutes.route('/')"), "defaultRoutes.route('/')\n")
})

test('repeated saves produce an identical final result', () => {
    const once = format("defaultRoutes.route('/').get(controller.getAll).post(controller.create)")
    assert.equal(format(once), once)
})

test('save actions run Prettier before ESLint without a competing format-on-save pass', () => {
    const settings = JSON.parse(readFileSync(join(root, '.vscode/settings.json'), 'utf8'))
    assert.equal(settings['[typescript]']['editor.formatOnSave'], false)
    assert.deepEqual(settings['[typescript]']['editor.codeActionsOnSave'], [
        'source.fixAll.prettier',
        'source.fixAll.eslint',
    ])
})
