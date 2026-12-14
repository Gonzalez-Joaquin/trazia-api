import { randomUUID } from 'crypto'
import { RowDataPacket } from 'mysql2/promise'
import { withConnection } from '../db/database'
import { IssuedCredential, WorkspaceContext } from '../models/workspace'
import { credentialHash, generateCredential } from './credentials'

export const provisionWorkspace = async (
    name: string,
    clientName: string,
    workspaceId?: string,
    sourceId: string = randomUUID()
): Promise<{ workspace: WorkspaceContext; credential: IssuedCredential }> =>
    withConnection(async connection => {
        await connection.beginTransaction()
        try {
            const id = workspaceId ?? randomUUID()
            if (!workspaceId) await connection.execute('INSERT INTO workspaces (id, name) VALUES (?, ?)', [id, name])
            const [rows] = await connection.execute<RowDataPacket[]>(
                'SELECT id, name FROM workspaces WHERE id = ? AND active = 1 FOR SHARE',
                [id]
            )
            if (!rows.length) throw new Error('Active workspace not found')
            const credential = { id: randomUUID(), source_id: sourceId, key: generateCredential() }
            await connection.execute(
                `INSERT INTO workspace_credentials (id, workspace_id, source_id, name, key_hash)
             VALUES (?, ?, ?, ?, ?)`,
                [credential.id, id, sourceId, clientName, credentialHash(credential.key)]
            )
            await connection.commit()
            return { workspace: { id, name: rows[0].name }, credential }
        } catch (error) {
            await connection.rollback()
            throw error
        }
    })
