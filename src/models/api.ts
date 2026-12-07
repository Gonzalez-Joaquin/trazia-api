export interface ProjectDTO {
    id: string
    code: string
    name: string
    repository_url: string | null
    default_branch: string | null
    active: boolean
    revision: number
    created_at: string
    updated_at: string
}

export interface CreateProjectRequest {
    id: string
    code: string
    name: string
    repository_url?: string | null
    default_branch?: string | null
}

export interface UpdateProjectRequest {
    expected_revision: number
    name?: string
    repository_url?: string | null
    default_branch?: string | null
    active?: boolean
}

export type TaskStatus = 'open' | 'in_progress' | 'blocked' | 'resolved' | 'archived'
export type AssignmentSource = 'provisional' | 'user' | 'branch' | 'context' | 'inferred'

export interface TimeMetricsDTO {
    execution_count: number
    included_execution_count: number
    unfinished_execution_count: number
    incomplete_execution_count: number
    accumulated_active_ms: number
    accumulated_waiting_ms: number
    elapsed_execution_ms: number
    union_active_ms: number
}

export interface TaskDTO {
    id: string
    project_id: string
    jira_key: string | null
    canonical_task_id: string
    merged_into_task_id: string | null
    display_ref: string
    title: string
    description: string | null
    status: TaskStatus
    assignment_source: AssignmentSource
    resolved_at: string | null
    revision: number
    created_at: string
    updated_at: string
    session_count: number
    user_message_count: number
    last_activity_at: string | null
    metrics: TimeMetricsDTO
}

export interface CreateTaskRequest {
    id: string
    project_id: string
    title: string
    description?: string | null
    assignment_source?: AssignmentSource
}

export interface UpdateTaskRequest {
    expected_revision: number
    title?: string
    description?: string | null
    status?: TaskStatus
}

export interface ListQuery {
    limit: number
    cursor?: string
    active?: boolean
    project_id?: string
    jira_key?: string
    status?: TaskStatus
    q?: string
    include_merged?: boolean
}

export interface PageDTO<T> {
    data: T[]
    page: { limit: number; next_cursor: string | null; has_more: boolean }
}
