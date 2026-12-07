/**
 * Bitácora IA — contrato v1.0.0
 * Generado desde los esquemas del OpenAPI entregado. No implementa validación en runtime.
 * UUID y fechas son string en TS; validar formato y límites definidos en openapi.yaml.
 * Cada DTO de request/response y cada variante de evento están incluidos.
 */

/** UUID estable generado por el cliente; minúsculas. */
export type UUID = string;

/** Instante UTC ISO 8601 con milisegundos, por ejemplo 2026-12-07T11:00:00.000Z. */
export type UtcDateTime = string;

export type ErrorDTO = {
  "error": {
    "code": string;
    "message": string;
    "request_id": string;
    "details"?: Array<{
      "field": string;
      "message": string;
    }>;
  };
};

export type HealthDTO = {
  "status": "ok" | "degraded";
  "service": "bitacora-ia";
  "version": string;
  "database": "up" | "down";
  "time": string;
};

export type PageInfoDTO = {
  "limit": number;
  "next_cursor": (string) | (null);
  "has_more": boolean;
};

/** Solo ejecuciones raíz terminales con timing_status=complete aportan duración consolidada. execution_count cuenta raíces seleccionadas; las otras tres cuentas forman una partición. Los hijos se consultan, no se suman otra vez. */
export type TimeMetricsDTO = {
  "execution_count": number;
  "included_execution_count": number;
  "unfinished_execution_count": number;
  "incomplete_execution_count": number;
  "accumulated_active_ms": number;
  "accumulated_waiting_ms": number;
  "elapsed_execution_ms": number;
  "union_active_ms": number;
};

export type EvidenceDTO = {
  "kind": "file" | "commit" | "test" | "url" | "log" | "message";
  "reference": string;
  "description"?: (string) | (null);
};

export type ObligationDTO = {
  "key": string;
  "description": string;
  "status": "done" | "partial" | "pending" | "blocked" | "not_applicable";
  "details"?: (string) | (null);
  "evidence": Array<EvidenceDTO>;
};

/** Las fechas solo se informan si fueron observadas. No se inventa una duración por problema; puede reconstruirse desde ejecuciones relacionadas. resolved_at >= first_observed_at si ambas existen. */
export type ProblemDTO = {
  "key": string;
  "description": string;
  "status": "open" | "resolved" | "blocked";
  "first_observed_at": (string) | (null);
  "resolved_at": (string) | (null);
  "related_execution_ids": Array<string>;
  "evidence": Array<EvidenceDTO>;
};

/** Descripción derivada de mensajes y resultados observables. Terminar una ejecución no determina outcome=verified ni resuelve la tarea. */
export type ExecutionSummaryContent = {
  "objective": string;
  "work_done": Array<string>;
  "result": string;
  "outcome": "investigated" | "proposed" | "changed" | "verified" | "blocked" | "incomplete";
  "obligations": Array<ObligationDTO>;
  "problems": Array<ProblemDTO>;
  "pending_items": Array<string>;
  "evidence": Array<EvidenceDTO>;
};

export type ProjectDTO = {
  "id": string;
  "code": string;
  "name": string;
  "repository_url": (string) | (null);
  "default_branch": (string) | (null);
  "active": boolean;
  "revision": number;
  "created_at": string;
  "updated_at": string;
};

export type CreateProjectRequest = {
  "id": string;
  "code": string;
  "name": string;
  "repository_url"?: (string) | (null);
  "default_branch"?: (string) | (null);
};

export type UpdateProjectRequest = {
  "expected_revision": number;
  "name"?: string;
  "repository_url"?: (string) | (null);
  "default_branch"?: (string) | (null);
  "active"?: boolean;
};

/** id mantiene la identidad original. canonical_task_id es el destino tras agrupar un provisional con un ticket existente. display_ref no es clave de base de datos. */
export type TaskDTO = {
  "id": string;
  "project_id": string;
  "jira_key": (string) | (null);
  "canonical_task_id": string;
  "merged_into_task_id": (string) | (null);
  "display_ref": string;
  "title": string;
  "description": (string) | (null);
  "status": "open" | "in_progress" | "blocked" | "resolved" | "archived";
  "assignment_source": "provisional" | "user" | "branch" | "context" | "inferred";
  "resolved_at": (string) | (null);
  "revision": number;
  "created_at": string;
  "updated_at": string;
  "session_count": number;
  "user_message_count": number;
  "last_activity_at": (string) | (null);
  "metrics": TimeMetricsDTO;
};

/** Crea una tarea con jira_key=null. Vincular un ticket usa jira-assignment, conservando el ID. assignment_source omitido = provisional. */
export type CreateTaskRequest = {
  "id": string;
  "project_id": string;
  "title": string;
  "description"?: (string) | (null);
  "assignment_source"?: "provisional" | "user" | "branch" | "context" | "inferred";
};

export type UpdateTaskRequest = {
  "expected_revision": number;
  "title"?: string;
  "description"?: (string) | (null);
  "status"?: "open" | "in_progress" | "blocked" | "resolved" | "archived";
};

/** El prefijo debe coincidir con project.code. No crea ni modifica un issue en Jira. Solo provisional->ticket o misma clave; otra clave en tarea ya vinculada devuelve TASK_ALREADY_LINKED. */
export type AssignJiraRequest = {
  "expected_revision": number;
  "jira_key": string;
  "source": "user" | "branch" | "context" | "inferred";
  "reason"?: (string) | (null);
  "evidence_message_id"?: (string) | (null);
};

export type AssignJiraResponse = {
  "assignment_id": string;
  "source_task_id": string;
  "canonical_task_id": string;
  "jira_key": string;
  "merged": boolean;
  "task": TaskDTO;
};

export type SessionDTO = {
  "id": string;
  "project_id": string;
  "source_id": string;
  "external_session_id": string;
  "agent_name": string;
  "agent_version": (string) | (null);
  "title": string;
  "repository_url": (string) | (null);
  "worktree_path": (string) | (null);
  "branch_name": (string) | (null);
  "default_task_id": (string) | (null);
  "canonical_task_id": (string) | (null);
  "context_version": number;
  "metrics_scope_task_id": (string) | (null);
  "revision": number;
  "opened_at": string;
  "last_activity_at": string;
  "created_at": string;
  "updated_at": string;
  "metrics": TimeMetricsDTO;
};

export type MessageDTO = {
  "id": string;
  "project_id": string;
  "session_id": string;
  "external_message_id": string;
  "task_id": (string) | (null);
  "canonical_task_id": (string) | (null);
  "role": "user" | "assistant";
  "content": string;
  "occurred_at": string;
  "revision": number;
  "created_at": string;
  "execution_ids": Array<string>;
};

/** Duraciones consolidadas null hasta cierre confirmado y timing_status=complete. Se calculan desde intervalos; nunca se aceptan del cliente. task_id es la tarea principal para imputar tiempo; las relaciones con mensajes no multiplican la duración. */
export type ExecutionDTO = {
  "id": string;
  "project_id": string;
  "session_id": string;
  "external_execution_id": (string) | (null);
  "parent_execution_id": (string) | (null);
  "task_id": (string) | (null);
  "canonical_task_id": (string) | (null);
  "status": "running" | "waiting" | "completed" | "failed" | "cancelled" | "interrupted" | "unconfirmed";
  "started_at": string;
  "finished_at": (string) | (null);
  "last_lifecycle_sequence": number;
  "timing_status": "running" | "complete" | "partial";
  "elapsed_ms": (number) | (null);
  "active_ms": (number) | (null);
  "waiting_ms": (number) | (null);
  "error_code": (string) | (null);
  "error_message": (string) | (null);
  "summary": (ExecutionSummaryContent) | (null);
  "summary_revision": number;
  "revision": number;
  "created_at": string;
  "updated_at": string;
};

export type ExecutionIntervalDTO = {
  "id": string;
  "execution_id": string;
  "kind": "active" | "waiting";
  "wait_reason": ("user" | "permission") | (null);
  "started_at": string;
  "ended_at": (string) | (null);
};

export type ExecutionMessageLinkDTO = {
  "message_id": string;
  "relation": "request" | "steering" | "response";
};

export type ExecutionDetailDTO = {
  "id": string;
  "project_id": string;
  "session_id": string;
  "external_execution_id": (string) | (null);
  "parent_execution_id": (string) | (null);
  "task_id": (string) | (null);
  "canonical_task_id": (string) | (null);
  "status": "running" | "waiting" | "completed" | "failed" | "cancelled" | "interrupted" | "unconfirmed";
  "started_at": string;
  "finished_at": (string) | (null);
  "last_lifecycle_sequence": number;
  "timing_status": "running" | "complete" | "partial";
  "elapsed_ms": (number) | (null);
  "active_ms": (number) | (null);
  "waiting_ms": (number) | (null);
  "error_code": (string) | (null);
  "error_message": (string) | (null);
  "summary": (ExecutionSummaryContent) | (null);
  "summary_revision": number;
  "revision": number;
  "created_at": string;
  "updated_at": string;
  "messages": Array<ExecutionMessageLinkDTO>;
  "intervals": Array<ExecutionIntervalDTO>;
};

export type ActivityDTO = {
  "id": string;
  "project_id": string;
  "session_id": string;
  "execution_id": (string) | (null);
  "task_id": (string) | (null);
  "canonical_task_id": (string) | (null);
  "kind": "analysis" | "branch_created" | "branch_changed" | "code_changed" | "test_run" | "commit_created" | "problem_detected" | "problem_resolved" | "note";
  "title": string;
  "description": (string) | (null);
  "occurred_at": string;
  "started_at": (string) | (null);
  "finished_at": (string) | (null);
  "evidence": Array<EvidenceDTO>;
  "created_at": string;
};

export type ExecutionSummaryDTO = {
  "execution_id": string;
  "summary_revision": number;
  "summary": ExecutionSummaryContent;
};

export type PutSummaryRequest = {
  "expected_summary_revision": number;
  "summary": ExecutionSummaryContent;
};

export type RevisionTarget = {
  "id": string;
  "expected_revision": number;
};

/** Debe seleccionar al menos una sesión o mensaje o ejecución; máximo 100 objetivos en total. Todo del mismo proyecto. session cambia solo default futuro; mover mensajes NO mueve las ejecuciones no seleccionadas. Todos los cambios y su auditoría son una única transacción. */
export type AssignRecordsRequest = {
  "project_id": string;
  "target_task_id": string;
  "source": "user" | "branch" | "context" | "inferred";
  "reason": string;
  "evidence_message_id"?: (string) | (null);
  "session"?: (RevisionTarget) | (null);
  "messages": Array<RevisionTarget>;
  "executions": Array<RevisionTarget>;
};

export type AssignRecordsResponse = {
  "assignment_id": string;
  "canonical_target_task_id": string;
  "session_id": (string) | (null);
  "message_ids": Array<string>;
  "execution_ids": Array<string>;
  "unmoved_execution_ids": Array<string>;
};

export type ProjectListQuery = {
  "cursor"?: string;
  "limit"?: number;
  "active"?: boolean;
  "q"?: string;
};

export type TaskListQuery = {
  "cursor"?: string;
  "limit"?: number;
  "project_id"?: string;
  "jira_key"?: string;
  "status"?: "open" | "in_progress" | "blocked" | "resolved" | "archived";
  "q"?: string;
  "include_merged"?: boolean;
};

/** task_id incluye sesiones con default o mensajes/ejecuciones/actividades asociados, resolviendo alias. Cuando se filtra tarea, metrics se limita a esa tarea y metrics_scope_task_id devuelve su ID canónico; sin filtro o GET individual, métricas de toda la sesión y scope null. Orden opened_at DESC,id DESC. */
export type SessionListQuery = {
  "cursor"?: string;
  "limit"?: number;
  "project_id"?: string;
  "task_id"?: string;
  "source_id"?: string;
  "q"?: string;
};

/** role por defecto user; rango occurred_at [from,to), ambos límites juntos. Orden occurred_at ASC,id ASC. */
export type MessageListQuery = {
  "cursor"?: string;
  "limit"?: number;
  "role"?: "user" | "assistant" | "all";
  "task_id"?: string;
  "from"?: string;
  "to"?: string;
};

/** Rango por solapamiento: started_at<to y (finished_at null o finished_at>from). Ambos límites juntos; máximo 93 días si se especifican. Orden started_at DESC,id DESC. */
export type ExecutionListQuery = {
  "cursor"?: string;
  "limit"?: number;
  "project_id"?: string;
  "task_id"?: string;
  "session_id"?: string;
  "message_id"?: string;
  "status"?: "running" | "waiting" | "completed" | "failed" | "cancelled" | "interrupted" | "unconfirmed";
  "include_children"?: boolean;
  "from"?: string;
  "to"?: string;
};

/** Incluye actividades con execution_id=null, por ejemplo crear una rama antes del primer prompt. Rango occurred_at [from,to), límites juntos. Orden occurred_at ASC,id ASC. */
export type ActivityListQuery = {
  "cursor"?: string;
  "limit"?: number;
  "project_id"?: string;
  "task_id"?: string;
  "session_id"?: string;
  "execution_id"?: string;
  "kind"?: "analysis" | "branch_created" | "branch_changed" | "code_changed" | "test_run" | "commit_created" | "problem_detected" | "problem_resolved" | "note";
  "from"?: string;
  "to"?: string;
};

/** Intervalo [from,to), from<to y máximo 93 días. timezone IANA afecta group_by=day; backend divide intervalos en límites locales. Solo raíces terminales completas. Máximo 1000 grupos; 422 REPORT_TOO_LARGE si se excede. */
export type TimeReportQuery = {
  "from": string;
  "to": string;
  "project_id"?: string;
  "task_id"?: string;
  "session_id"?: string;
  "group_by"?: "task" | "project" | "session" | "day";
  "timezone"?: string;
};

export type ProjectPageDTO = {
  "data": Array<ProjectDTO>;
  "page": PageInfoDTO;
};

export type TaskPageDTO = {
  "data": Array<TaskDTO>;
  "page": PageInfoDTO;
};

export type SessionPageDTO = {
  "data": Array<SessionDTO>;
  "page": PageInfoDTO;
};

export type MessagePageDTO = {
  "data": Array<MessageDTO>;
  "page": PageInfoDTO;
};

export type ExecutionPageDTO = {
  "data": Array<ExecutionDTO>;
  "page": PageInfoDTO;
};

export type ActivityPageDTO = {
  "data": Array<ActivityDTO>;
  "page": PageInfoDTO;
};

export type TimeReportGroupDTO = {
  "key": (string) | (null);
  "label": string;
  "metrics": TimeMetricsDTO;
};

/** metrics es global; union_active_ms de los grupos NO se suma para obtener el global. Los grupos por día pueden contar la misma ejecución en varios días, recortando su duración en cada uno. */
export type TimeReportDTO = {
  "from": string;
  "to": string;
  "timezone": string;
  "group_by": "task" | "project" | "session" | "day";
  "generated_at": string;
  "metrics": TimeMetricsDTO;
  "groups": Array<TimeReportGroupDTO>;
};

export type TaskCreatedPayload = {
  "id": string;
  "title": string;
  "description"?: (string) | (null);
  "assignment_source"?: "provisional" | "user" | "branch" | "context" | "inferred";
};

export type SessionCreatedPayload = {
  "id": string;
  "external_session_id": string;
  "agent_name": string;
  "agent_version"?: (string) | (null);
  "title": string;
  "repository_url"?: (string) | (null);
  "worktree_path"?: (string) | (null);
  "branch_name"?: (string) | (null);
  "default_task_id"?: (string) | (null);
};

/** Snapshot completo de metadatos. No cambia default_task_id; hacerlo con records.assigned. No aplicar una versión anterior sobre una nueva. */
export type SessionContextUpdatedPayload = {
  "session_id": string;
  "context_version": number;
  "title": string;
  "repository_url": (string) | (null);
  "worktree_path": (string) | (null);
  "branch_name": (string) | (null);
};

/** task_id omitido se guarda como null. El plugin debe enviar la tarea observada en captura. No depende de la existencia de ejecuciones. */
export type MessageRecordedPayload = {
  "id": string;
  "session_id": string;
  "external_message_id": string;
  "role": "user" | "assistant";
  "content": string;
  "task_id"?: (string) | (null);
};

/** Raíz exige message_ids no vacío con mensajes user de la misma sesión. Hijo puede enviar []; parent pertenece al mismo proyecto. started_at=occurred_at. Si task_id falta, null; no inferir al recibir tarde. */
export type ExecutionStartedPayload = {
  "id": string;
  "session_id": string;
  "external_execution_id"?: (string) | (null);
  "parent_execution_id"?: (string) | (null);
  "task_id"?: (string) | (null);
  "lifecycle_sequence": 1;
  "message_ids": Array<string>;
};

export type ExecutionPausedPayload = {
  "execution_id": string;
  "lifecycle_sequence": number;
  "reason": "user" | "permission";
};

export type ExecutionResumedPayload = {
  "execution_id": string;
  "lifecycle_sequence": number;
};

export type ExecutionFinishedPayload = {
  "execution_id": string;
  "lifecycle_sequence": number;
  "status": "completed" | "failed" | "cancelled" | "interrupted";
  "error_code"?: (string) | (null);
  "error_message"?: (string) | (null);
};

/** Una rama creada antes del primer mensaje puede tener execution_id=null. Duración de actividad solo si se observaron ambos extremos; no suma a métricas sobre ejecuciones. */
export type ActivityRecordedPayload = {
  "id": string;
  "session_id": string;
  "execution_id"?: (string) | (null);
  "task_id"?: (string) | (null);
  "kind": "analysis" | "branch_created" | "branch_changed" | "code_changed" | "test_run" | "commit_created" | "problem_detected" | "problem_resolved" | "note";
  "title": string;
  "description"?: (string) | (null);
  "started_at"?: (string) | (null);
  "finished_at"?: (string) | (null);
  "evidence": Array<EvidenceDTO>;
};

/** Misma revisión autoritativa que PUT summary. Nueva revisión=actual+1; superior con hueco queda pending. Menor es stale noop auditable; igual con contenido diferente es SUMMARY_VERSION_CONFLICT. Contadores persistidos por el productor. */
export type ExecutionSummaryUpdatedPayload = {
  "execution_id": string;
  "summary_revision": number;
  "summary": ExecutionSummaryContent;
};

export type TaskJiraAssignedPayload = {
  "task_id": string;
  "expected_revision": number;
  "jira_key": string;
  "source": "user" | "branch" | "context" | "inferred";
  "reason"?: (string) | (null);
  "evidence_message_id"?: (string) | (null);
};

/** Ambas entidades deben existir o el evento queda pendiente. request/steering exigen role=user; response exige role=assistant. Idempotente por par+relación; relación diferente es conflicto. */
export type ExecutionMessagesLinkedPayload = {
  "execution_id": string;
  "links": Array<ExecutionMessageLinkDTO>;
};

export type TaskCreatedEvent = {
  "event_id": string;
  "schema_version": 1;
  "source_id": string;
  "project_id": string;
  "type": "task.created";
  "occurred_at": string;
  "payload": TaskCreatedPayload;
};

export type SessionCreatedEvent = {
  "event_id": string;
  "schema_version": 1;
  "source_id": string;
  "project_id": string;
  "type": "session.created";
  "occurred_at": string;
  "payload": SessionCreatedPayload;
};

export type SessionContextUpdatedEvent = {
  "event_id": string;
  "schema_version": 1;
  "source_id": string;
  "project_id": string;
  "type": "session.context.updated";
  "occurred_at": string;
  "payload": SessionContextUpdatedPayload;
};

export type MessageRecordedEvent = {
  "event_id": string;
  "schema_version": 1;
  "source_id": string;
  "project_id": string;
  "type": "message.recorded";
  "occurred_at": string;
  "payload": MessageRecordedPayload;
};

export type ExecutionStartedEvent = {
  "event_id": string;
  "schema_version": 1;
  "source_id": string;
  "project_id": string;
  "type": "execution.started";
  "occurred_at": string;
  "payload": ExecutionStartedPayload;
};

export type ExecutionPausedEvent = {
  "event_id": string;
  "schema_version": 1;
  "source_id": string;
  "project_id": string;
  "type": "execution.paused";
  "occurred_at": string;
  "payload": ExecutionPausedPayload;
};

export type ExecutionResumedEvent = {
  "event_id": string;
  "schema_version": 1;
  "source_id": string;
  "project_id": string;
  "type": "execution.resumed";
  "occurred_at": string;
  "payload": ExecutionResumedPayload;
};

export type ExecutionFinishedEvent = {
  "event_id": string;
  "schema_version": 1;
  "source_id": string;
  "project_id": string;
  "type": "execution.finished";
  "occurred_at": string;
  "payload": ExecutionFinishedPayload;
};

export type ActivityRecordedEvent = {
  "event_id": string;
  "schema_version": 1;
  "source_id": string;
  "project_id": string;
  "type": "activity.recorded";
  "occurred_at": string;
  "payload": ActivityRecordedPayload;
};

export type ExecutionSummaryUpdatedEvent = {
  "event_id": string;
  "schema_version": 1;
  "source_id": string;
  "project_id": string;
  "type": "execution.summary.updated";
  "occurred_at": string;
  "payload": ExecutionSummaryUpdatedPayload;
};

export type TaskJiraAssignedEvent = {
  "event_id": string;
  "schema_version": 1;
  "source_id": string;
  "project_id": string;
  "type": "task.jira.assigned";
  "occurred_at": string;
  "payload": TaskJiraAssignedPayload;
};

export type RecordsAssignedEvent = {
  "event_id": string;
  "schema_version": 1;
  "source_id": string;
  "project_id": string;
  "type": "records.assigned";
  "occurred_at": string;
  "payload": AssignRecordsRequest;
};

export type ExecutionMessagesLinkedEvent = {
  "event_id": string;
  "schema_version": 1;
  "source_id": string;
  "project_id": string;
  "type": "execution.messages.linked";
  "occurred_at": string;
  "payload": ExecutionMessagesLinkedPayload;
};

export type AgentEvent = (TaskCreatedEvent) | (SessionCreatedEvent) | (SessionContextUpdatedEvent) | (MessageRecordedEvent) | (ExecutionStartedEvent) | (ExecutionPausedEvent) | (ExecutionResumedEvent) | (ExecutionFinishedEvent) | (ActivityRecordedEvent) | (ExecutionSummaryUpdatedEvent) | (TaskJiraAssignedEvent) | (RecordsAssignedEvent) | (ExecutionMessagesLinkedEvent);

/** Máximo 2 MiB de JSON total. El servicio valida cada sobre/payload y procesa cada ítem independientemente. body que no tenga forma de lote devuelve 400. Evento inválido se rechaza por ítem; no frena los válidos. */
export type EventBatchRequest = {
  "events": Array<AgentEvent>;
};

/** accepted/duplicate confirma persistencia durable, no proyección exitosa. delivery=rejected no acepta ese cuerpo (p.ej. EVENT_ID_CONFLICT); processing_status=rejected indica un error de negocio durable y terminal. Verificar cada ítem aunque HTTP=200. */
export type EventResultDTO = {
  "event_index": number;
  "event_id": (string) | (null);
  "delivery": "accepted" | "duplicate" | "rejected";
  "processing_status": ("pending" | "applied" | "rejected") | (null);
  "received_at": (string) | (null);
  "code": (string) | (null);
  "message": (string) | (null);
  "missing_dependencies": Array<string>;
};

export type EventBatchResponse = {
  "results": Array<EventResultDTO>;
};

export type EventReceiptDTO = {
  "event": AgentEvent;
  "received_at": string;
  "processed_at": (string) | (null);
  "processing_status": "pending" | "applied" | "rejected";
  "retry_count": number;
  "code": (string) | (null);
  "message": (string) | (null);
  "missing_dependencies": Array<string>;
};

export const ENDPOINTS = [
  {
    "method": "GET",
    "path": "/health",
    "operation_id": "getHealth",
    "request": null,
    "query": null,
    "response": "HealthDTO",
    "status": 200,
    "summary": "Estado del servicio y de MySQL"
  },
  {
    "method": "GET",
    "path": "/api/v1/projects",
    "operation_id": "listProjects",
    "request": null,
    "query": "ProjectListQuery",
    "response": "ProjectPageDTO",
    "status": 200,
    "summary": "Listar proyectos"
  },
  {
    "method": "POST",
    "path": "/api/v1/projects",
    "operation_id": "createProject",
    "request": "CreateProjectRequest",
    "query": null,
    "response": "ProjectDTO",
    "status": 201,
    "summary": "Crear proyecto y prefijo"
  },
  {
    "method": "GET",
    "path": "/api/v1/projects/{project_id}",
    "operation_id": "getProject",
    "request": null,
    "query": null,
    "response": "ProjectDTO",
    "status": 200,
    "summary": "Consultar proyecto"
  },
  {
    "method": "PATCH",
    "path": "/api/v1/projects/{project_id}",
    "operation_id": "updateProject",
    "request": "UpdateProjectRequest",
    "query": null,
    "response": "ProjectDTO",
    "status": 200,
    "summary": "Actualizar configuración del proyecto"
  },
  {
    "method": "GET",
    "path": "/api/v1/tasks",
    "operation_id": "listTasks",
    "request": null,
    "query": "TaskListQuery",
    "response": "TaskPageDTO",
    "status": 200,
    "summary": "Listar cabeceras de tareas"
  },
  {
    "method": "POST",
    "path": "/api/v1/tasks",
    "operation_id": "createTask",
    "request": "CreateTaskRequest",
    "query": null,
    "response": "TaskDTO",
    "status": 201,
    "summary": "Crear tarea provisional"
  },
  {
    "method": "GET",
    "path": "/api/v1/tasks/{task_id}",
    "operation_id": "getTask",
    "request": null,
    "query": null,
    "response": "TaskDTO",
    "status": 200,
    "summary": "Consultar tarea y métricas"
  },
  {
    "method": "PATCH",
    "path": "/api/v1/tasks/{task_id}",
    "operation_id": "updateTask",
    "request": "UpdateTaskRequest",
    "query": null,
    "response": "TaskDTO",
    "status": 200,
    "summary": "Actualizar descripción o estado local"
  },
  {
    "method": "POST",
    "path": "/api/v1/tasks/{task_id}/jira-assignment",
    "operation_id": "assignJira",
    "request": "AssignJiraRequest",
    "query": null,
    "response": "AssignJiraResponse",
    "status": 200,
    "summary": "Vincular provisional con ticket"
  },
  {
    "method": "GET",
    "path": "/api/v1/sessions",
    "operation_id": "listSessions",
    "request": null,
    "query": "SessionListQuery",
    "response": "SessionPageDTO",
    "status": 200,
    "summary": "Listar chats asociados"
  },
  {
    "method": "GET",
    "path": "/api/v1/sessions/{session_id}",
    "operation_id": "getSession",
    "request": null,
    "query": null,
    "response": "SessionDTO",
    "status": 200,
    "summary": "Consultar sesión y contexto"
  },
  {
    "method": "GET",
    "path": "/api/v1/sessions/{session_id}/messages",
    "operation_id": "listSessionMessages",
    "request": null,
    "query": "MessageListQuery",
    "response": "MessagePageDTO",
    "status": 200,
    "summary": "Listar mensajes de una sesión"
  },
  {
    "method": "GET",
    "path": "/api/v1/messages/{message_id}",
    "operation_id": "getMessage",
    "request": null,
    "query": null,
    "response": "MessageDTO",
    "status": 200,
    "summary": "Consultar mensaje y ejecuciones relacionadas"
  },
  {
    "method": "GET",
    "path": "/api/v1/executions",
    "operation_id": "listExecutions",
    "request": null,
    "query": "ExecutionListQuery",
    "response": "ExecutionPageDTO",
    "status": 200,
    "summary": "Listar ejecuciones registradas"
  },
  {
    "method": "GET",
    "path": "/api/v1/executions/{execution_id}",
    "operation_id": "getExecution",
    "request": null,
    "query": null,
    "response": "ExecutionDetailDTO",
    "status": 200,
    "summary": "Consultar ejecución, intervalos y mensajes"
  },
  {
    "method": "GET",
    "path": "/api/v1/activities",
    "operation_id": "listActivities",
    "request": null,
    "query": "ActivityListQuery",
    "response": "ActivityPageDTO",
    "status": 200,
    "summary": "Listar acciones de tareas, sesiones o ejecuciones"
  },
  {
    "method": "PUT",
    "path": "/api/v1/executions/{execution_id}/summary",
    "operation_id": "putExecutionSummary",
    "request": "PutSummaryRequest",
    "query": null,
    "response": "ExecutionSummaryDTO",
    "status": 200,
    "summary": "Guardar interpretación del trabajo"
  },
  {
    "method": "POST",
    "path": "/api/v1/assignments",
    "operation_id": "assignRecords",
    "request": "AssignRecordsRequest",
    "query": null,
    "response": "AssignRecordsResponse",
    "status": 200,
    "summary": "Cambiar tarea de registros seleccionados o default futuro"
  },
  {
    "method": "POST",
    "path": "/api/v1/events",
    "operation_id": "ingestEvents",
    "request": "EventBatchRequest",
    "query": null,
    "response": "EventBatchResponse",
    "status": 200,
    "summary": "Recibir eventos automáticos del plugin"
  },
  {
    "method": "GET",
    "path": "/api/v1/events/{event_id}",
    "operation_id": "getEventReceipt",
    "request": null,
    "query": null,
    "response": "EventReceiptDTO",
    "status": 200,
    "summary": "Consultar recepción y proyección de un evento"
  },
  {
    "method": "GET",
    "path": "/api/v1/reports/time",
    "operation_id": "getTimeReport",
    "request": null,
    "query": "TimeReportQuery",
    "response": "TimeReportDTO",
    "status": 200,
    "summary": "Totales de tiempo con y sin superposición"
  }
] as const;
