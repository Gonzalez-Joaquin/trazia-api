-- Bitacora IA v1: catalogo inicial de proyectos, sin tareas/sesiones falsas.
-- Ejecutar una sola vez despues de 01_schema.sql.
-- Los UUID son estables: usarlos en la configuracion del plugin y en los DTO.
-- Si el seed ya se importo o hay colisiones de code/id, el INSERT debe fallar.
-- No usa INSERT IGNORE ni sobrescribe configuracion existente.

SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;
SET SESSION time_zone = '+00:00';
USE `bitacora_ia`;

START TRANSACTION;

INSERT INTO `projects`
  (`id`, `code`, `name`, `repository_url`, `default_branch`, `active`, `revision`)
VALUES
  ('10000000-0000-4000-8000-000000000001', 'OUL', 'OUL', NULL, NULL, 1, 1),
  ('10000000-0000-4000-8000-000000000002', 'PRT', 'PRT', NULL, NULL, 1, 1),
  ('10000000-0000-4000-8000-000000000003', 'FRN', 'FRN', NULL, NULL, 1, 1);

COMMIT;

-- Completar los nombres descriptivos, repository_url y default_branch mediante
-- PATCH /api/v1/projects/{project_id}; no se asumen repositorios ni ramas del usuario.
-- Legacy initial-owner seed only: run before the workspace migration, never for new workspaces.
-- Provisioning creates no projects; use fresh UUIDs through the API. See docs/workspaces.md.
