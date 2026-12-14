import { Pool, PoolConnection, RowDataPacket } from 'mysql2/promise'
import { TaskDTO, TimeMetricsDTO } from '../models/api'
import { ApiError } from './errors'

export const taskSelect = `SELECT t.*, p.code, canonical.jira_key AS canonical_jira_key
    FROM tasks t JOIN projects p ON p.workspace_id = t.workspace_id AND p.id = t.project_id
    LEFT JOIN tasks canonical ON canonical.workspace_id = t.workspace_id
        AND canonical.project_id = t.project_id AND canonical.id = t.merged_into_task_id`

const family = `WITH family AS (SELECT workspace_id, id FROM tasks
    WHERE workspace_id = ? AND (id = ? OR merged_into_task_id = ?))`
const terminal = ['completed', 'failed', 'cancelled', 'interrupted']

const metricsDTO = (rows: RowDataPacket[]): TimeMetricsDTO => {
    const metrics: TimeMetricsDTO = {
        execution_count: 0,
        included_execution_count: 0,
        unfinished_execution_count: 0,
        incomplete_execution_count: 0,
        accumulated_active_ms: 0,
        accumulated_waiting_ms: 0,
        elapsed_execution_ms: 0,
        union_active_ms: 0,
    }
    const seen = new Set<string>()
    const active: [number, number][] = []
    for (const row of rows) {
        const included = row.timing_status === 'complete' && terminal.includes(row.status) && row.finished_at !== null
        if (!seen.has(row.execution_id)) {
            seen.add(row.execution_id)
            metrics.execution_count++
            if (included) metrics.included_execution_count++
            else if (row.finished_at === null) metrics.unfinished_execution_count++
            else metrics.incomplete_execution_count++
        }
        if (!included || !row.started_at || !row.ended_at) continue
        const start = row.started_at.getTime()
        const end = row.ended_at.getTime()
        const duration = end - start
        if (row.kind === 'active') {
            metrics.accumulated_active_ms += duration
            active.push([start, end])
        } else if (row.kind === 'waiting') metrics.accumulated_waiting_ms += duration
    }
    active.sort((a, b) => a[0] - b[0])
    let previousEnd = -Infinity
    for (const [start, end] of active) {
        metrics.union_active_ms += Math.max(0, end - Math.max(start, previousEnd))
        previousEnd = Math.max(previousEnd, end)
    }
    metrics.elapsed_execution_ms = metrics.accumulated_active_ms + metrics.accumulated_waiting_ms
    return metrics
}

export const taskDTO = async (
    connection: Pool | PoolConnection,
    workspaceId: string,
    row: RowDataPacket
): Promise<TaskDTO> => {
    const canonicalId = row.merged_into_task_id ?? row.id
    const [counts] = await connection.execute<RowDataPacket[]>(
        `${family}
         SELECT (SELECT COUNT(*) FROM messages
            WHERE (workspace_id, task_id) IN (SELECT workspace_id, id FROM family) AND role = 'user') AS messages,
            COUNT(DISTINCT related.session_id) AS sessions, MAX(related.time) AS last_activity
         FROM (
            SELECT id AS session_id, opened_at AS time FROM sessions
                WHERE (workspace_id, default_task_id) IN (SELECT workspace_id, id FROM family)
            UNION ALL SELECT session_id, occurred_at FROM messages
                WHERE (workspace_id, task_id) IN (SELECT workspace_id, id FROM family)
            UNION ALL SELECT session_id, GREATEST(started_at, COALESCE(finished_at, started_at))
                FROM executions WHERE (workspace_id, task_id) IN (SELECT workspace_id, id FROM family)
            UNION ALL SELECT e.session_id, COALESCE(i.ended_at, i.started_at)
                FROM execution_intervals i JOIN executions e ON e.workspace_id = i.workspace_id AND e.id = i.execution_id
                WHERE (e.workspace_id, e.task_id) IN (SELECT workspace_id, id FROM family)
            UNION ALL SELECT session_id, occurred_at FROM activities
                WHERE (workspace_id, task_id) IN (SELECT workspace_id, id FROM family)
         ) related`,
        [workspaceId, canonicalId, canonicalId]
    )
    const [intervals] = await connection.execute<RowDataPacket[]>(
        `${family}
         SELECT e.id AS execution_id, e.status, e.timing_status, e.finished_at,
            i.kind, i.started_at, i.ended_at
         FROM executions e LEFT JOIN execution_intervals i ON i.workspace_id = e.workspace_id AND i.execution_id = e.id
         WHERE e.parent_execution_id IS NULL AND (e.workspace_id, e.task_id) IN (SELECT workspace_id, id FROM family)`,
        [workspaceId, canonicalId, canonicalId]
    )
    return {
        id: row.id,
        project_id: row.project_id,
        jira_key: row.jira_key,
        canonical_task_id: canonicalId,
        merged_into_task_id: row.merged_into_task_id,
        display_ref: row.canonical_jira_key ?? row.jira_key ?? `${row.code}-XXX · ${row.id.slice(0, 4)
            .toUpperCase()}`,
        title: row.title,
        description: row.description,
        status: row.status,
        assignment_source: row.assignment_source,
        resolved_at: row.resolved_at?.toISOString() ?? null,
        revision: row.revision,
        created_at: row.created_at.toISOString(),
        updated_at: row.updated_at.toISOString(),
        session_count: Number(counts[0].sessions),
        user_message_count: Number(counts[0].messages),
        last_activity_at: counts[0].last_activity?.toISOString() ?? null,
        metrics: metricsDTO(intervals),
    }
}

export const findTask = async (
    connection: Pool | PoolConnection,
    workspaceId: string,
    id: string
): Promise<TaskDTO> => {
    const [rows] = await connection.execute<RowDataPacket[]>(`${taskSelect} WHERE t.workspace_id = ? AND t.id = ?`, [
        workspaceId,
        id,
    ])
    if (!rows.length) throw new ApiError(404, 'NOT_FOUND', 'Task not found')
    return taskDTO(connection, workspaceId, rows[0])
}
