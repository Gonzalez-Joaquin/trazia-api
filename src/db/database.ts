import mysql, { PoolConnection } from 'mysql2/promise'
import { config } from '../config'

const pool = mysql.createPool({
    ...config.database,
    timezone: 'Z',
    charset: 'utf8mb4_unicode_ci',
    connectionLimit: 10,
    waitForConnections: true,
    queueLimit: 100,
    connectTimeout: 5000,
    supportBigNumbers: true,
    bigNumberStrings: true,
})

export const withConnection = async <T>(work: (connection: PoolConnection) => Promise<T>): Promise<T> => {
    const connection = await pool.getConnection()
    try {
        await connection.query("SET SESSION time_zone = '+00:00'")
        return await work(connection)
    } finally {
        connection.release()
    }
}

export default pool
