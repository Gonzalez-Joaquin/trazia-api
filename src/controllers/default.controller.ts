import { Request, Response } from 'express'
import getConnection from '../db/database'

const getBasic = async (_req: Request, res: Response) => {
    return res.json({ message: 'Welcome to Trazia' })
}

const getHealth = async (_req: Request, res: Response) => {
    let up = false
    try {
        const connection = await getConnection()
        await connection.query('SELECT 1')
        up = true
    } catch {
        // Never expose connection details in public health responses.
    }
    return res.status(up ? 200 : 503)
        .json({
            status: up ? 'ok' : 'degraded',
            service: 'bitacora-ia',
            version: '0.0.1',
            database: up ? 'up' : 'down',
            time: new Date()
                .toISOString(),
        })
}

export default { getBasic, getHealth }
