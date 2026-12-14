-- Bitacora IA v1: esquema inicial para MySQL 8.0.16+ / MySQL 8.4.
-- Legacy bootstrap only. After import, follow docs/workspaces.md and run the workspace migration.
-- Do not import this file into an existing or workspace-migrated database.
-- Importar una sola vez, antes de 02_seed_projects.sql.
-- Este archivo define tablas y restricciones; no implementa la API ni el worker.
-- No contiene DROP, no desactiva restricciones ni crea datos operativos.
-- Si alguna tabla existe, CREATE TABLE falla: revisar el esquema en vez de ocultar drift.
-- DDL produce commits implicitos en MySQL. Ante un error, revisar lo ya creado.
-- Las FK omiten ON DELETE/ON UPDATE: InnoDB aplica NO ACTION = RESTRICT.
-- Asi se evita combinar acciones referenciales con columnas usadas en CHECK.
-- Las referencias compuestas apuntan a UNIQUE completos, compatibles con MySQL 8.4.
-- UUID: lowercase validado en API, CHAR(36) ASCII con comparacion exacta.
-- Fechas: UTC, DATETIME(3). Configurar tambien time_zone='+00:00' en cada conexion
-- del pool mysql2; esta instruccion solo afecta la conexion de importacion.
-- updated_at/revision se actualizan explicitamente por la API en la misma transaccion.
-- Referencias:
-- https://dev.mysql.com/doc/refman/8.4/en/create-table-check-constraints.html
-- https://dev.mysql.com/doc/refman/8.4/en/create-table-foreign-keys.html

SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;
SET SESSION time_zone = '+00:00';

CREATE DATABASE IF NOT EXISTS `bitacora_ia`
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `bitacora_ia`;

CREATE TABLE `projects` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `code` VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL
    COMMENT 'Prefijo Jira inmutable, por ejemplo OUL; formato validado en API',
  `name` VARCHAR(255) NOT NULL,
  `repository_url` VARCHAR(2048) NULL,
  `default_branch` VARCHAR(255) NULL,
  `active` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `revision` INT UNSIGNED NOT NULL DEFAULT 1,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_projects_code` (`code`),
  KEY `ix_projects_created` (`created_at`, `id`),
  CONSTRAINT `ck_projects_code_nonempty` CHECK (CHAR_LENGTH(TRIM(`code`)) > 0),
  CONSTRAINT `ck_projects_name_nonempty` CHECK (CHAR_LENGTH(TRIM(`name`)) > 0),
  CONSTRAINT `ck_projects_active` CHECK (`active` IN (0, 1)),
  CONSTRAINT `ck_projects_revision` CHECK (`revision` >= 1),
  CONSTRAINT `ck_projects_updated` CHECK (`updated_at` >= `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `tasks` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `project_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `jira_key` VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL
    COMMENT 'NULL para provisional; nunca guardar OUL-XXX como identificador real',
  `title` VARCHAR(255) NOT NULL,
  `description` TEXT NULL,
  `status` VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'open',
  `assignment_source` VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin
    NOT NULL DEFAULT 'provisional',
  `merged_into_task_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL
    COMMENT 'Alias conservado: destino canonico del mismo proyecto; sin cadenas/ciclos',
  `resolved_at` DATETIME(3) NULL,
  `revision` INT UNSIGNED NOT NULL DEFAULT 1,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_tasks_project_id` (`project_id`, `id`),
  UNIQUE KEY `uq_tasks_project_jira` (`project_id`, `jira_key`),
  KEY `ix_tasks_merge_target` (`project_id`, `merged_into_task_id`),
  KEY `ix_tasks_created` (`created_at`, `id`),
  KEY `ix_tasks_project_created` (`project_id`, `created_at`, `id`),
  KEY `ix_tasks_project_status_created` (`project_id`, `status`, `created_at`, `id`),
  CONSTRAINT `fk_tasks_project` FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`),
  CONSTRAINT `fk_tasks_merge_target` FOREIGN KEY (`project_id`, `merged_into_task_id`)
    REFERENCES `tasks` (`project_id`, `id`),
  CONSTRAINT `ck_tasks_title_nonempty` CHECK (CHAR_LENGTH(TRIM(`title`)) > 0),
  CONSTRAINT `ck_tasks_jira_nonempty`
    CHECK (`jira_key` IS NULL OR CHAR_LENGTH(TRIM(`jira_key`)) > 0),
  CONSTRAINT `ck_tasks_status`
    CHECK (`status` IN ('open', 'in_progress', 'blocked', 'resolved', 'archived')),
  CONSTRAINT `ck_tasks_assignment_source`
    CHECK (`assignment_source` IN ('provisional', 'user', 'branch', 'context', 'inferred')),
  CONSTRAINT `ck_tasks_merge_not_self`
    CHECK (`merged_into_task_id` IS NULL OR `merged_into_task_id` <> `id`),
  CONSTRAINT `ck_tasks_merge_without_jira`
    CHECK (`merged_into_task_id` IS NULL OR `jira_key` IS NULL),
  CONSTRAINT `ck_tasks_resolved_at`
    CHECK (`status` <> 'resolved' OR `resolved_at` IS NOT NULL),
  CONSTRAINT `ck_tasks_revision` CHECK (`revision` >= 1),
  CONSTRAINT `ck_tasks_updated` CHECK (`updated_at` >= `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- El servicio verifica que el destino de un merge tenga Jira y no sea otro alias.
-- Normaliza jira_key, comprueba su prefijo contra projects.code y conserva auditoria.
-- La API borra resolved_at al reabrir; puede conservarlo cuando archiva una resuelta.

CREATE TABLE `sessions` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `project_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `source_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL
    COMMENT 'UUID estable de la instalacion productora; no se regenera por arranque',
  `external_session_id` VARCHAR(191) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  `agent_name` VARCHAR(64) NOT NULL,
  `agent_version` VARCHAR(64) NULL,
  `title` VARCHAR(255) NOT NULL,
  `repository_url` VARCHAR(2048) NULL,
  `worktree_path` TEXT NULL,
  `branch_name` VARCHAR(255) NULL,
  `default_task_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL
    COMMENT 'Default futuro; actualizar con assignments, no con snapshots de contexto',
  `context_version` INT UNSIGNED NOT NULL DEFAULT 1,
  `revision` INT UNSIGNED NOT NULL DEFAULT 1,
  `opened_at` DATETIME(3) NOT NULL,
  `last_activity_at` DATETIME(3) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_sessions_project_id` (`project_id`, `id`),
  UNIQUE KEY `uq_sessions_source_external` (`source_id`, `external_session_id`),
  KEY `ix_sessions_default_task` (`project_id`, `default_task_id`),
  KEY `ix_sessions_opened` (`opened_at`, `id`),
  KEY `ix_sessions_project_opened` (`project_id`, `opened_at`, `id`),
  KEY `ix_sessions_task_opened` (`default_task_id`, `opened_at`, `id`),
  CONSTRAINT `fk_sessions_project` FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`),
  CONSTRAINT `fk_sessions_default_task` FOREIGN KEY (`project_id`, `default_task_id`)
    REFERENCES `tasks` (`project_id`, `id`),
  CONSTRAINT `ck_sessions_external_nonempty`
    CHECK (CHAR_LENGTH(TRIM(`external_session_id`)) > 0),
  CONSTRAINT `ck_sessions_agent_nonempty` CHECK (CHAR_LENGTH(TRIM(`agent_name`)) > 0),
  CONSTRAINT `ck_sessions_title_nonempty` CHECK (CHAR_LENGTH(TRIM(`title`)) > 0),
  CONSTRAINT `ck_sessions_context_version` CHECK (`context_version` >= 1),
  CONSTRAINT `ck_sessions_revision` CHECK (`revision` >= 1),
  CONSTRAINT `ck_sessions_activity_time` CHECK (`last_activity_at` >= `opened_at`),
  CONSTRAINT `ck_sessions_updated` CHECK (`updated_at` >= `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `messages` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `project_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `session_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `external_message_id` VARCHAR(191) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  `task_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `role` VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `content` LONGTEXT NOT NULL COMMENT 'Contenido visible; no requiere razonamiento interno',
  `occurred_at` DATETIME(3) NOT NULL,
  `revision` INT UNSIGNED NOT NULL DEFAULT 1,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_messages_project_id` (`project_id`, `id`),
  UNIQUE KEY `uq_messages_session_external` (`session_id`, `external_message_id`),
  KEY `ix_messages_project_session` (`project_id`, `session_id`),
  KEY `ix_messages_project_task` (`project_id`, `task_id`),
  KEY `ix_messages_session_time` (`session_id`, `occurred_at`, `id`),
  KEY `ix_messages_task_time` (`task_id`, `occurred_at`, `id`),
  CONSTRAINT `fk_messages_project` FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`),
  CONSTRAINT `fk_messages_session` FOREIGN KEY (`project_id`, `session_id`)
    REFERENCES `sessions` (`project_id`, `id`),
  CONSTRAINT `fk_messages_task` FOREIGN KEY (`project_id`, `task_id`)
    REFERENCES `tasks` (`project_id`, `id`),
  CONSTRAINT `ck_messages_external_nonempty`
    CHECK (CHAR_LENGTH(TRIM(`external_message_id`)) > 0),
  CONSTRAINT `ck_messages_role` CHECK (`role` IN ('user', 'assistant')),
  CONSTRAINT `ck_messages_revision` CHECK (`revision` >= 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `executions` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `project_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `session_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `external_execution_id` VARCHAR(191) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
  `parent_execution_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL
    COMMENT 'Subagente del mismo proyecto; puede pertenecer a otra sesion',
  `task_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL
    COMMENT 'Tarea principal para imputar tiempo; no se deduce de mensajes al consultar',
  `status` VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'running',
  `started_at` DATETIME(3) NOT NULL,
  `finished_at` DATETIME(3) NULL,
  `last_lifecycle_sequence` INT UNSIGNED NOT NULL DEFAULT 1,
  `timing_status` VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'running',
  `error_code` VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `error_message` TEXT NULL,
  `summary` JSON NULL,
  `summary_revision` INT UNSIGNED NOT NULL DEFAULT 0,
  `revision` INT UNSIGNED NOT NULL DEFAULT 1,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_executions_project_id` (`project_id`, `id`),
  UNIQUE KEY `uq_executions_project_session_id` (`project_id`, `session_id`, `id`),
  UNIQUE KEY `uq_executions_session_external` (`session_id`, `external_execution_id`),
  KEY `ix_executions_parent` (`project_id`, `parent_execution_id`),
  KEY `ix_executions_project_task` (`project_id`, `task_id`),
  KEY `ix_executions_started` (`started_at`, `id`),
  KEY `ix_executions_project_started` (`project_id`, `started_at`, `id`),
  KEY `ix_executions_session_started` (`session_id`, `started_at`, `id`),
  KEY `ix_executions_task_started` (`task_id`, `started_at`, `id`),
  KEY `ix_executions_report` (`parent_execution_id`, `timing_status`, `started_at`, `id`),
  CONSTRAINT `fk_executions_project` FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`),
  CONSTRAINT `fk_executions_session` FOREIGN KEY (`project_id`, `session_id`)
    REFERENCES `sessions` (`project_id`, `id`),
  CONSTRAINT `fk_executions_parent` FOREIGN KEY (`project_id`, `parent_execution_id`)
    REFERENCES `executions` (`project_id`, `id`),
  CONSTRAINT `fk_executions_task` FOREIGN KEY (`project_id`, `task_id`)
    REFERENCES `tasks` (`project_id`, `id`),
  CONSTRAINT `ck_executions_external_nonempty`
    CHECK (`external_execution_id` IS NULL OR CHAR_LENGTH(TRIM(`external_execution_id`)) > 0),
  CONSTRAINT `ck_executions_parent_not_self`
    CHECK (`parent_execution_id` IS NULL OR `parent_execution_id` <> `id`),
  CONSTRAINT `ck_executions_status`
    CHECK (`status` IN ('running', 'waiting', 'completed', 'failed', 'cancelled', 'interrupted', 'unconfirmed')),
  CONSTRAINT `ck_executions_timing_status`
    CHECK (`timing_status` IN ('running', 'complete', 'partial')),
  CONSTRAINT `ck_executions_lifecycle_sequence` CHECK (`last_lifecycle_sequence` >= 1),
  CONSTRAINT `ck_executions_time_order`
    CHECK (`finished_at` IS NULL OR `finished_at` >= `started_at`),
  CONSTRAINT `ck_executions_status_times` CHECK (
    (`status` IN ('running', 'waiting') AND `finished_at` IS NULL
      AND `timing_status` IN ('running', 'partial'))
    OR (`status` IN ('completed', 'failed', 'cancelled', 'interrupted')
      AND `finished_at` IS NOT NULL AND `timing_status` IN ('complete', 'partial'))
    OR (`status` = 'unconfirmed' AND `finished_at` IS NULL AND `timing_status` = 'partial')
  ),
  CONSTRAINT `ck_executions_summary_object`
    CHECK (`summary` IS NULL OR JSON_TYPE(`summary`) = 'OBJECT'),
  CONSTRAINT `ck_executions_summary_revision` CHECK (
    (`summary` IS NULL AND `summary_revision` = 0)
    OR (`summary` IS NOT NULL AND `summary_revision` >= 1)
  ),
  CONSTRAINT `ck_executions_revision` CHECK (`revision` >= 1),
  CONSTRAINT `ck_executions_updated` CHECK (`updated_at` >= `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- El servicio valida la estructura de summary y la jerarquia de parent_execution_id.
-- No se guardan duration_ms ni horas decimales: se derivan de intervalos observados.

CREATE TABLE `execution_messages` (
  `execution_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `message_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `relation` VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`execution_id`, `message_id`),
  KEY `ix_execution_messages_message` (`message_id`, `execution_id`),
  CONSTRAINT `fk_execution_messages_execution` FOREIGN KEY (`execution_id`) REFERENCES `executions` (`id`),
  CONSTRAINT `fk_execution_messages_message` FOREIGN KEY (`message_id`) REFERENCES `messages` (`id`),
  CONSTRAINT `ck_execution_messages_relation` CHECK (`relation` IN ('request', 'steering', 'response'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Al vincular, validar en la transaccion que mensaje y ejecucion comparten sesion y
-- proyecto: user -> request/steering; assistant -> response. No duplicar tiempo al JOIN.

CREATE TABLE `execution_intervals` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL
    COMMENT 'event_id del start/pause/resume que abre este intervalo; sin FK al inbox',
  `execution_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `kind` VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `wait_reason` VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `started_at` DATETIME(3) NOT NULL,
  `ended_at` DATETIME(3) NULL,
  `open_interval_guard` TINYINT GENERATED ALWAYS AS
    (CASE WHEN `ended_at` IS NULL THEN 1 ELSE NULL END) STORED
    COMMENT 'Campo interno, no DTO; UNIQUE permite solo un intervalo abierto por ejecucion',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_execution_intervals_open` (`execution_id`, `open_interval_guard`),
  KEY `ix_execution_intervals_time` (`execution_id`, `started_at`, `id`),
  KEY `ix_execution_intervals_kind_time` (`kind`, `started_at`, `ended_at`),
  CONSTRAINT `fk_execution_intervals_execution` FOREIGN KEY (`execution_id`) REFERENCES `executions` (`id`),
  CONSTRAINT `ck_execution_intervals_kind` CHECK (`kind` IN ('active', 'waiting')),
  CONSTRAINT `ck_execution_intervals_reason` CHECK (
    (`kind` = 'active' AND `wait_reason` IS NULL)
    OR (`kind` = 'waiting' AND `wait_reason` IS NOT NULL AND `wait_reason` IN ('user', 'permission'))
  ),
  CONSTRAINT `ck_execution_intervals_order`
    CHECK (`ended_at` IS NULL OR `ended_at` >= `started_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Aplicar lifecycle secuencial bajo bloqueo de la fila de executions. Cerrar el
-- intervalo anterior ANTES de abrir el siguiente, dentro de la misma transaccion.
-- UNIQUE evita dos abiertos; el servicio evita solapamientos entre intervalos cerrados.

CREATE TABLE `activities` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `project_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `session_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `execution_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `task_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `kind` VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `description` TEXT NULL,
  `occurred_at` DATETIME(3) NOT NULL,
  `started_at` DATETIME(3) NULL,
  `finished_at` DATETIME(3) NULL,
  `evidence` JSON NOT NULL COMMENT 'Array de evidencias visibles; [] si no hay',
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `ix_activities_project_session` (`project_id`, `session_id`),
  KEY `ix_activities_project_execution` (`project_id`, `session_id`, `execution_id`),
  KEY `ix_activities_project_task` (`project_id`, `task_id`),
  KEY `ix_activities_time` (`occurred_at`, `id`),
  KEY `ix_activities_project_time` (`project_id`, `occurred_at`, `id`),
  KEY `ix_activities_execution_time` (`execution_id`, `occurred_at`, `id`),
  KEY `ix_activities_session_time` (`session_id`, `occurred_at`, `id`),
  KEY `ix_activities_task_time` (`task_id`, `occurred_at`, `id`),
  CONSTRAINT `fk_activities_project` FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`),
  CONSTRAINT `fk_activities_session` FOREIGN KEY (`project_id`, `session_id`)
    REFERENCES `sessions` (`project_id`, `id`),
  CONSTRAINT `fk_activities_execution` FOREIGN KEY (`project_id`, `session_id`, `execution_id`)
    REFERENCES `executions` (`project_id`, `session_id`, `id`),
  CONSTRAINT `fk_activities_task` FOREIGN KEY (`project_id`, `task_id`)
    REFERENCES `tasks` (`project_id`, `id`),
  CONSTRAINT `ck_activities_kind` CHECK (`kind` IN (
    'analysis', 'branch_created', 'branch_changed', 'code_changed', 'test_run',
    'commit_created', 'problem_detected', 'problem_resolved', 'note'
  )),
  CONSTRAINT `ck_activities_title_nonempty` CHECK (CHAR_LENGTH(TRIM(`title`)) > 0),
  CONSTRAINT `ck_activities_time_order`
    CHECK (`finished_at` IS NULL OR (`started_at` IS NOT NULL AND `finished_at` >= `started_at`)),
  CONSTRAINT `ck_activities_evidence_array` CHECK (JSON_TYPE(`evidence`) = 'ARRAY')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Una actividad sin ejecucion es valida (p. ej. crear rama antes del primer prompt).
-- Sus marcas son evidencia propia: nunca sumar su duracion otra vez a los reportes.

CREATE TABLE `ingestion_events` (
  `event_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `schema_version` SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  `source_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `project_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `event_type` VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `occurred_at` DATETIME(3) NOT NULL,
  `received_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `payload` JSON NOT NULL,
  `event_hash` CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL
    COMMENT 'SHA-256 hex de todo el sobre canonico, incluido event_id; no solo payload',
  `execution_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL
    COMMENT 'Derivado al admitir un evento lifecycle; no FK para admitir fuera de orden',
  `lifecycle_sequence` INT UNSIGNED NULL,
  `lifecycle_hash` CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL
    COMMENT 'SHA-256 semantico sin event_id: type/source/project/time/payload canonicos',
  `processing_status` VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'pending',
  `error_code` VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `error_message` TEXT NULL,
  `missing_dependencies` JSON NULL,
  `retry_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `processed_at` DATETIME(3) NULL,
  PRIMARY KEY (`event_id`),
  KEY `ix_ingestion_pending` (`processing_status`, `received_at`, `event_id`),
  KEY `ix_ingestion_project_time` (`project_id`, `occurred_at`, `event_id`),
  KEY `ix_ingestion_source_time` (`source_id`, `occurred_at`, `event_id`),
  KEY `ix_ingestion_lifecycle` (`execution_id`, `lifecycle_sequence`, `processing_status`),
  CONSTRAINT `ck_ingestion_schema_version` CHECK (`schema_version` = 1),
  CONSTRAINT `ck_ingestion_event_type` CHECK (`event_type` IN (
    'task.created', 'session.created', 'session.context.updated', 'message.recorded',
    'execution.started', 'execution.paused', 'execution.resumed', 'execution.finished',
    'activity.recorded', 'execution.summary.updated', 'execution.messages.linked',
    'task.jira.assigned', 'records.assigned'
  )),
  CONSTRAINT `ck_ingestion_payload_object` CHECK (JSON_TYPE(`payload`) = 'OBJECT'),
  CONSTRAINT `ck_ingestion_event_hash_length` CHECK (CHAR_LENGTH(`event_hash`) = 64),
  CONSTRAINT `ck_ingestion_lifecycle_metadata` CHECK (
    (`event_type` IN ('execution.started', 'execution.paused', 'execution.resumed', 'execution.finished')
      AND `execution_id` IS NOT NULL AND `lifecycle_sequence` IS NOT NULL
      AND `lifecycle_sequence` >= 1 AND `lifecycle_hash` IS NOT NULL
      AND CHAR_LENGTH(`lifecycle_hash`) = 64)
    OR (`event_type` NOT IN ('execution.started', 'execution.paused', 'execution.resumed', 'execution.finished')
      AND `execution_id` IS NULL AND `lifecycle_sequence` IS NULL AND `lifecycle_hash` IS NULL)
  ),
  CONSTRAINT `ck_ingestion_processing_status`
    CHECK (`processing_status` IN ('pending', 'applied', 'rejected')),
  CONSTRAINT `ck_ingestion_processed_state` CHECK (
    (`processing_status` = 'pending' AND `processed_at` IS NULL)
    OR (`processing_status` IN ('applied', 'rejected') AND `processed_at` IS NOT NULL)
  ),
  CONSTRAINT `ck_ingestion_processed_time`
    CHECK (`processed_at` IS NULL OR `processed_at` >= `received_at`),
  CONSTRAINT `ck_ingestion_dependencies_array`
    CHECK (`missing_dependencies` IS NULL OR JSON_TYPE(`missing_dependencies`) = 'ARRAY')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Sin FK hacia projects ni entidades: primero se acepta el sobre durable y luego
-- se proyecta. Si faltan dependencias, el worker conserva pending y reintenta.
-- Duplicado de event_id + mismo hash: devolver resultado previo. Otro hash:
-- delivery='rejected', code='EVENT_ID_CONFLICT' para ese item dentro del HTTP 200
-- del lote; no reemplazar el evento original ni rechazar el lote completo con 409.
-- El indice lifecycle NO es UNIQUE: conserva eventos con distinto event_id que
-- repiten secuencia; mismo contenido = noop auditable, distinto = rechazo auditable.
-- Para lifecycle, derivar los tres campos auxiliares antes de INSERT (no llegan en DTO).
-- El worker valida secuencia contigua y fuente de sesion, y serializa por ejecucion.

CREATE TABLE `assignment_operations` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL
    COMMENT 'Idempotency-Key REST o event_id del comando de asignacion',
  `project_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `operation_type` VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `source` VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `reason` TEXT NULL,
  `evidence_message_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `before_state` JSON NOT NULL,
  `after_state` JSON NOT NULL,
  `result` JSON NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `ix_assignment_project_created` (`project_id`, `created_at`, `id`),
  KEY `ix_assignment_evidence` (`project_id`, `evidence_message_id`),
  CONSTRAINT `fk_assignment_project` FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`),
  CONSTRAINT `fk_assignment_evidence` FOREIGN KEY (`project_id`, `evidence_message_id`)
    REFERENCES `messages` (`project_id`, `id`),
  CONSTRAINT `ck_assignment_operation_type`
    CHECK (`operation_type` IN ('jira_assignment', 'record_assignment')),
  CONSTRAINT `ck_assignment_source` CHECK (`source` IN ('user', 'branch', 'context', 'inferred')),
  CONSTRAINT `ck_assignment_before_object` CHECK (JSON_TYPE(`before_state`) = 'OBJECT'),
  CONSTRAINT `ck_assignment_after_object` CHECK (JSON_TYPE(`after_state`) = 'OBJECT'),
  CONSTRAINT `ck_assignment_result_object` CHECK (JSON_TYPE(`result`) = 'OBJECT')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `idempotency_keys` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `method` VARCHAR(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `request_path` VARCHAR(512) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  `request_hash` CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `response_status` SMALLINT UNSIGNED NOT NULL,
  `response_body` JSON NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `ix_idempotency_created` (`created_at`, `id`),
  CONSTRAINT `ck_idempotency_method` CHECK (`method` IN ('POST', 'PUT', 'PATCH', 'DELETE')),
  CONSTRAINT `ck_idempotency_request_path` CHECK (CHAR_LENGTH(`request_path`) > 0),
  CONSTRAINT `ck_idempotency_hash_length` CHECK (CHAR_LENGTH(`request_hash`) = 64),
  CONSTRAINT `ck_idempotency_success_status` CHECK (`response_status` BETWEEN 200 AND 299)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Solo resultados exitosos, guardados atomicamente con la mutacion de negocio.
-- No insertar una fila running separada. Si compiten dos peticiones, la PK resuelve
-- la carrera y la transaccion perdedora debe revertirse/releer el resultado previo.
-- Comparar id + method + request_path + request_hash antes de devolver un replay.
-- No aplicar TTL en v1. POST /events utiliza ingestion_events, no esta tabla.
-- La validacion runtime, permisos, merges, reglas entre tablas y el worker son
-- responsabilidad de la API; este SQL no puede reemplazarlos.
