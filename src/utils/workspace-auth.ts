import { Request, Response } from 'express'
import { RowDataPacket } from 'mysql2/promise'
import getConnection from '../db/database'
import { credentialHash, credentialPattern } from './credentials'
import { ApiError } from './errors'
import '../models/workspace'

export const authenticateWorkspace = async (req: Request, res: Response): Promise<void> => {
    const key = req.get('X-Trazia-Key')
    if (!key || !credentialPattern.test(key)) {
        throw new ApiError(401, 'UNAUTHORIZED', 'Missing or invalid X-Trazia-Key')
    }
    const connection = await getConnection()
    const [rows] = await connection.execute<RowDataPacket[]>(
        `SELECT w.id, w.name, c.id AS credential_id, c.source_id
         FROM workspace_credentials c JOIN workspaces w ON w.id = c.workspace_id
         WHERE c.key_hash = ? AND c.active = 1 AND w.active = 1`,
        [credentialHash(key)]
    )
    if (!rows.length) throw new ApiError(401, 'UNAUTHORIZED', 'Missing or invalid X-Trazia-Key')
    res.locals.workspace = { id: rows[0].id, name: rows[0].name }
    res.locals.credential = { id: rows[0].credential_id, source_id: rows[0].source_id }
}
