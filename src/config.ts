const required = (name: string, allowEmpty = false): string => {
    const value = process.env[name]
    if (value === undefined || (!allowEmpty && !value.trim())) {
        throw new Error(`Missing required environment variable: ${name}`)
    }
    return value
}

const port = (name: string, fallback: number): number => {
    const value = process.env[name] ?? String(fallback)
    if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 65535) {
        throw new Error(`Invalid environment variable: ${name}`)
    }
    return Number(value)
}

process.env.TZ = 'UTC'

export const config = {
    port: port('PORT', 5000),
    apiToken: required('API_TOKEN'),
    database: {
        host: required('DB_HOST'),
        port: port('DB_PORT', 3306),
        database: required('DB_NAME'),
        user: required('DB_USER'),
        password: required('DB_PASSWORD', true),
    },
}
