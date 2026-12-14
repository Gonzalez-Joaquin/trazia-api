import { config } from 'dotenv'

config({ quiet: true })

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

const PORT = port('PORT', 5000)
const bodyLogging = process.env.LOG_REQUEST_BODY ?? 'false'
if (bodyLogging !== 'true' && bodyLogging !== 'false') throw new Error('Invalid environment variable: LOG_REQUEST_BODY')
// Optional legacy cursor key, never used to authenticate requests.
const CURSOR_KEY = process.env.API_TOKEN ?? ''
const DB_HOST = required('DB_HOST')
const DB_PORT = port('DB_PORT', 3306)
const DB_NAME = required('DB_NAME')
const DB_USER = required('DB_USER')
const DB_PASSWORD = required('DB_PASSWORD', true)

export const properties = {
    port: PORT,
    cursorKey: CURSOR_KEY,
    logRequestBody: bodyLogging === 'true',
    database: {
        host: DB_HOST,
        port: DB_PORT,
        database: DB_NAME,
        user: DB_USER,
        password: DB_PASSWORD,
    },
}
