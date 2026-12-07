import { Request, Response } from 'express'
import { PoolConnection, RowDataPacket } from 'mysql2/promise'
import { withConnection } from '../db/database'
import { CreateProjectRequest, ProjectDTO, UpdateProjectRequest } from '../models/api'
import { ApiError } from '../utils/errors'
import { checkRevision, mutate } from '../utils/mutation'
import { contains, cursorWhere, page } from '../utils/pagination'
import { validateBody, validateId, validateList } from '../utils/validation'

const projectDTO = (row: RowDataPacket): ProjectDTO => ({
    id: row.id,
    code: row.code,
    name: row.name,
    repository_url: row.repository_url,
    default_branch: row.default_branch,
    active: Boolean(row.active),
    revision: row.revision,
    created_at: row.created_at.toISOString(),
    updated_at: row.updated_at.toISOString(),
})

const findProject = async (connection: PoolConnection, id: string, lock = false): Promise<ProjectDTO> => {
    const [rows] = await connection.execute<RowDataPacket[]>(
        `SELECT * FROM projects WHERE id = ?${lock ? ' FOR UPDATE' : ''}`,
        [id]
    )
    if (!rows.length) throw new ApiError(404, 'NOT_FOUND', 'Project not found')
    return projectDTO(rows[0])
}

const getAll = async (req: Request, res: Response) => {
    const query = validateList(req, 'projects')
    const cursor = cursorWhere('projects', query, 'p')
    const clauses = ['1 = 1']
    const values: unknown[] = []
    if (query.active !== undefined) {
        clauses.push('p.active = ?')
        values.push(query.active)
    }
    if (query.q !== undefined) {
        clauses.push("(p.code LIKE ? ESCAPE '!' OR p.name LIKE ? ESCAPE '!')")
        values.push(contains(query.q), contains(query.q))
    }
    const result = await withConnection(async connection => {
        const [rows] = await connection.query<RowDataPacket[]>(
            `SELECT p.* FROM projects p WHERE ${clauses.join(' AND ')}${cursor.sql}
             ORDER BY p.created_at DESC, p.id DESC LIMIT ?`,
            [...values, ...cursor.values, query.limit + 1]
        )
        return page(rows.map(projectDTO), 'projects', query)
    })
    return res.json(result)
}

const create = async (req: Request, res: Response) => {
    const body = validateBody<CreateProjectRequest>(req, 'projects')
    const result = await mutate(req, '/api/v1/projects', async connection => {
        await connection.execute(
            'INSERT INTO projects (id, code, name, repository_url, default_branch) VALUES (?, ?, ?, ?, ?)',
            [body.id, body.code, body.name, body.repository_url ?? null, body.default_branch ?? null]
        )
        return { status: 201, body: await findProject(connection, body.id) }
    })
    return res.status(result.status)
        .json(result.body)
}

const getEntry = async (req: Request, res: Response) => {
    const id = validateId(req.params.project_id, 'project_id')
    const project = await withConnection(connection => findProject(connection, id))
    return res.json(project)
}

const updateEntry = async (req: Request, res: Response) => {
    const id = validateId(req.params.project_id, 'project_id')
    const body = validateBody<UpdateProjectRequest>(req, 'projects', true)
    const result = await mutate(req, `/api/v1/projects/${id}`, async connection => {
        const project = await findProject(connection, id, true)
        checkRevision(project.revision, body.expected_revision)
        await connection.execute(
            `UPDATE projects SET name = ?, repository_url = ?, default_branch = ?, active = ?,
                revision = revision + 1, updated_at = GREATEST(updated_at, UTC_TIMESTAMP(3)) WHERE id = ?`,
            [
                body.name ?? project.name,
                body.repository_url === undefined ? project.repository_url : body.repository_url,
                body.default_branch === undefined ? project.default_branch : body.default_branch,
                body.active ?? project.active,
                id,
            ]
        )
        return { status: 200, body: await findProject(connection, id) }
    })
    return res.status(result.status)
        .json(result.body)
}

export default { getAll, create, getEntry, updateEntry }
