import { createHash } from 'crypto'
import { Request } from 'express'
import { PoolConnection, RowDataPacket } from 'mysql2/promise'
import { withConnection } from '../db/database'
import { ApiError } from './errors'
import { validateId } from './validation'

interface MutationResult {
    status: number
    body: unknown
}

export const normalizedJSON = (body: object): string => JSON.stringify(body, Object.keys(body)
    .sort())

const replay = async (
    connection: PoolConnection,
    workspaceId: string,
    key: string,
    method: string,
    path: string,
    hash: string
): Promise<MutationResult | null> => {
    const [rows] = await connection.execute<RowDataPacket[]>(
        'SELECT * FROM idempotency_keys WHERE workspace_id = ? AND id = ?',
        [workspaceId, key]
    )
    if (!rows.length) return null
    const row = rows[0]
    if (row.method !== method || row.request_path !== path || row.request_hash !== hash) {
        throw new ApiError(409, 'IDEMPOTENCY_KEY_REUSED', 'Idempotency key belongs to a different request')
    }
    return { status: row.response_status, body: row.response_body }
}

export const mutate = async (
    req: Request,
    workspaceId: string,
    path: string,
    work: (connection: PoolConnection) => Promise<MutationResult>
): Promise<MutationResult> => {
    const key = validateId(req.get('Idempotency-Key'), 'Idempotency-Key')
    const hash = createHash('sha256')
        .update(normalizedJSON(req.body))
        .digest('hex')
    return withConnection(async connection => {
        for (let attempt = 0; ; attempt++) {
            await connection.beginTransaction()
            try {
                const existing = await replay(connection, workspaceId, key, req.method, path, hash)
                if (existing) {
                    await connection.commit()
                    return existing
                }
                const result = await work(connection)
                await connection.execute(
                    `INSERT INTO idempotency_keys
                        (workspace_id, id, method, request_path, request_hash, response_status, response_body)
                     VALUES (?, ?, ?, ?, ?, ?, ?)`,
                    [workspaceId, key, req.method, path, hash, result.status, JSON.stringify(result.body)]
                )
                await connection.commit()
                return result
            } catch (error) {
                await connection.rollback()
                // A competing request may have committed while this transaction waited.
                const existing = await replay(connection, workspaceId, key, req.method, path, hash)
                if (existing) return existing
                if ((error as { code?: string }).code === 'ER_LOCK_DEADLOCK' && attempt < 2) continue
                throw error
            }
        }
    })
}

export const checkRevision = (actual: number, expected: number): void => {
    if (actual !== expected) throw new ApiError(409, 'REVISION_CONFLICT', 'Resource revision has changed')
    if (actual === 4294967295) throw new ApiError(409, 'REVISION_CONFLICT', 'Resource revision limit reached')
}
