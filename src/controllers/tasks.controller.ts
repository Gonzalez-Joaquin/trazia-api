import { Request, Response } from 'express'
import { RowDataPacket } from 'mysql2/promise'
import getConnection from '../db/database'
import { CreateTaskRequest, TaskDTO, UpdateTaskRequest } from '../models/api'
import { ApiError } from '../utils/errors'
import { checkRevision, mutate } from '../utils/mutation'
import { contains, cursorWhere, page } from '../utils/pagination'
import { findTask, taskDTO, taskSelect } from '../utils/tasks'
import { validateBody, validateId, validateList } from '../utils/validation'

const getAll = async (req: Request, res: Response) => {
    const query = validateList(req, 'tasks')
    const workspaceId = res.locals.workspace.id
    const cursor = cursorWhere('tasks', query, 't', workspaceId)
    const clauses = ['t.workspace_id = ?']
    const values: unknown[] = [workspaceId]
    if (!query.include_merged) clauses.push('t.merged_into_task_id IS NULL')
    for (const key of ['project_id', 'status'] as const) {
        if (query[key] !== undefined) {
            clauses.push(`t.${key} = ?`)
            values.push(query[key])
        }
    }
    if (query.jira_key !== undefined) {
        clauses.push('COALESCE(canonical.jira_key, t.jira_key) = ?')
        values.push(query.jira_key)
    }
    if (query.q !== undefined) {
        clauses.push(
            "(t.title LIKE ? ESCAPE '!' OR t.description LIKE ? ESCAPE '!' OR COALESCE(canonical.jira_key, t.jira_key) LIKE ? ESCAPE '!')"
        )
        values.push(contains(query.q), contains(query.q), contains(query.q))
    }
    const connection = await getConnection()
    const [rows] = await connection.query<RowDataPacket[]>(
        `${taskSelect} WHERE ${clauses.join(' AND ')}${cursor.sql}
             ORDER BY t.created_at DESC, t.id DESC LIMIT ?`,
        [...values, ...cursor.values, query.limit + 1]
    )
    const tasks: TaskDTO[] = []
    for (const row of rows) tasks.push(await taskDTO(connection, workspaceId, row))
    return res.json(page(tasks, 'tasks', query, workspaceId))
}

const create = async (req: Request, res: Response) => {
    const body = validateBody<CreateTaskRequest>(req, 'tasks')
    const workspaceId = res.locals.workspace.id
    const result = await mutate(req, workspaceId, '/api/v1/tasks', async connection => {
        const [projects] = await connection.execute<RowDataPacket[]>(
            'SELECT id FROM projects WHERE workspace_id = ? AND id = ? FOR SHARE',
            [workspaceId, body.project_id]
        )
        if (!projects.length) throw new ApiError(404, 'NOT_FOUND', 'Project not found')
        await connection.execute(
            `INSERT INTO tasks (workspace_id, id, project_id, title, description, assignment_source)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [
                workspaceId,
                body.id,
                body.project_id,
                body.title,
                body.description ?? null,
                body.assignment_source ?? 'provisional',
            ]
        )
        return { status: 201, body: await findTask(connection, workspaceId, body.id) }
    })
    return res.status(result.status)
        .json(result.body)
}

const getEntry = async (req: Request, res: Response) => {
    const id = validateId(req.params.task_id, 'task_id')
    const connection = await getConnection()
    const workspaceId = res.locals.workspace.id
    const task = await findTask(connection, workspaceId, id)
    return res.json(task)
}

const updateEntry = async (req: Request, res: Response) => {
    const id = validateId(req.params.task_id, 'task_id')
    const body = validateBody<UpdateTaskRequest>(req, 'tasks', true)
    const workspaceId = res.locals.workspace.id
    const result = await mutate(req, workspaceId, `/api/v1/tasks/${id}`, async connection => {
        const [rows] = await connection.execute<RowDataPacket[]>(
            'SELECT * FROM tasks WHERE workspace_id = ? AND id = ? FOR UPDATE',
            [workspaceId, id]
        )
        if (!rows.length) throw new ApiError(404, 'NOT_FOUND', 'Task not found')
        const task = rows[0]
        if (task.merged_into_task_id !== null) {
            throw new ApiError(409, 'TASK_MERGED', 'Update the canonical task instead of its merged alias')
        }
        checkRevision(task.revision, body.expected_revision)
        const status = body.status ?? task.status
        await connection.execute(
            `UPDATE tasks SET title = ?, description = ?, status = ?,
                resolved_at = CASE WHEN ? = 'resolved' THEN COALESCE(resolved_at, UTC_TIMESTAMP(3))
                    WHEN ? = 'archived' THEN resolved_at ELSE NULL END,
                revision = revision + 1, updated_at = GREATEST(updated_at, UTC_TIMESTAMP(3))
             WHERE workspace_id = ? AND id = ?`,
            [
                body.title ?? task.title,
                body.description === undefined ? task.description : body.description,
                status,
                status,
                status,
                workspaceId,
                id,
            ]
        )
        return { status: 200, body: await findTask(connection, workspaceId, id) }
    })
    return res.status(result.status)
        .json(result.body)
}

export default { getAll, create, getEntry, updateEntry }
