const help = `Workspace administration (local operator only):
  npm run workspace -- migrate --maintenance-confirmed --backup-confirmed [--name Personal]
  npm run workspace -- create --name "Person" --client-name "Laptop" [--source-id UUID]
  npm run workspace -- issue --workspace-id UUID --client-name "Second installation" [--source-id UUID]

Use the configured DB_* connection. Stop every API/producer and verify a backup before migration.
The migrate command preserves legacy records in one initial personal workspace, but issues no key.
On rerun, omit --name or supply the original name; an incompatible explicit name is rejected.
The create/issue commands print a fresh 256-bit X-Trazia-Key once; store it securely.
No projects are seeded. Each installation has its own source_id and credential.
Partial DDL migrations require operator recovery from the verified backup; do not rerun blindly.`

const main = async (): Promise<void> => {
    const args = process.argv.slice(2)
    if (!args.length || (args.length === 1 && ['--help', '-h'].includes(args[0]))) {
        console.log(help)
        return
    }
    const command = args.shift()
    const allowed: Record<string, string[]> = {
        migrate: ['--maintenance-confirmed', '--backup-confirmed', '--name'],
        create: ['--name', '--client-name', '--source-id'],
        issue: ['--workspace-id', '--client-name', '--source-id'],
    }
    if (!command || !allowed[command]) throw new Error('Unknown workspace command; use --help')
    const flags = new Map<string, string>()
    while (args.length) {
        const flag = args.shift() as string
        if (!allowed[command].includes(flag) || flags.has(flag))
            throw new Error('Unknown or repeated option; use --help')
        if (flag.endsWith('-confirmed')) flags.set(flag, 'true')
        else {
            const value = args.shift()
            if (!value || value.startsWith('--') || !value.trim() || Array.from(value).length > 255) {
                throw new Error('Option requires a nonblank value of at most 255 characters')
            }
            flags.set(flag, value)
        }
    }
    if (command === 'migrate' && (!flags.has('--maintenance-confirmed') || !flags.has('--backup-confirmed'))) {
        throw new Error(
            'Migration requires --maintenance-confirmed --backup-confirmed; stop writers and verify a backup first'
        )
    }
    if (
        command !== 'migrate' &&
        (!flags.has('--client-name') || !flags.has(command === 'create' ? '--name' : '--workspace-id'))
    ) {
        throw new Error('Missing required option; use --help')
    }
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
    for (const field of ['--workspace-id', '--source-id']) {
        if (flags.has(field) && !uuid.test(flags.get(field) as string)) throw new Error(`Invalid UUID for ${field}`)
    }
    const { default: getConnection, withConnection } = await import('../db/database')
    try {
        if (command === 'migrate') {
            const { migrateWorkspaces } = await import('../db/workspace-migration')
            const result = await withConnection(connection =>
                migrateWorkspaces(connection, {
                    maintenanceConfirmed: true,
                    backupConfirmed: true,
                    name: flags.get('--name'),
                })
            )
            console.log(JSON.stringify(result))
        } else {
            const { provisionWorkspace } = await import('../utils/workspaces')
            const result = await provisionWorkspace(
                flags.get('--name') ?? '',
                flags.get('--client-name') as string,
                flags.get('--workspace-id'),
                flags.get('--source-id')
            )
            console.log(JSON.stringify(result))
        }
    } finally {
        await (await getConnection()).end()
    }
}

main()
    .catch((error: unknown) => {
    // Never echo driver messages, connection strings or credential values.
        const failure = error as { code?: string; message?: string }
        console.error(
            failure.code
                ? `Workspace operation failed (${failure.code})`
                : (failure.message ?? 'Workspace operation failed')
        )
        process.exitCode = 1
    })
