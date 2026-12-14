import { createPool, Pool } from 'mysql2/promise'
import type { PoolConnection } from 'mysql2/promise'
import { properties } from '../config'

const pool = createPool({
    ...properties.database,
    timezone: 'Z',
    charset: 'utf8mb4_unicode_ci',
    connectionLimit: 10,
    waitForConnections: true,
    queueLimit: 100,
    connectTimeout: 5000,
    supportBigNumbers: true,
    bigNumberStrings: true,
})

pool.pool.on('connection', connection => {
    // Queue UTC before checkout; discard the session synchronously if setup fails.
    connection.query("SET SESSION time_zone = '+00:00'")
        .on('error', () => connection.destroy())
})

const getConnection = async (): Promise<Pool> => pool

export const withConnection = async <T>(work: (connection: PoolConnection) => Promise<T>): Promise<T> => {
    const pool = await getConnection()
    const connection = await pool.getConnection()
    try {
        await connection.query("SET SESSION time_zone = '+00:00'")
        return await work(connection)
    } finally {
        connection.release()
    }
}

export default getConnection
