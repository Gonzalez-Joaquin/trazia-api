# Projects and provisional tasks
Implement the first persistent API block on the existing Express application. Branch: feat/projects-provisional-tasks; delivery: single-pr (one functional block, no publishing authorized); forecast: approximately 1,800 authored lines.
Checks: typecheck, build, ESLint and ordered Prettier/ESLint normalization. Latest user correction forbids tests and documentation; no further tests, guides or AGENTS edits. MySQL proof remains pending configuration.

## Specs

- S1: "Implementá estas ocho operaciones:" `GET /api/v1/projects`, `POST /api/v1/projects`, `GET /api/v1/projects/{project_id}`, `PATCH /api/v1/projects/{project_id}`, `GET /api/v1/tasks`, `POST /api/v1/tasks`, `GET /api/v1/tasks/{task_id}`, `PATCH /api/v1/tasks/{task_id}`. "Respetá los DTO completos, filtros, paginación, códigos HTTP y errores definidos en docs/openapi.yaml." Acceptance: HTTP input/output tests against the documented DTOs; stable filter-bound keyset pagination.
- S2: "El resultado debe permitir crear un proyecto, crear una tarea, reiniciar la API y consultar ambos registros conservando sus datos." "Usá el esquema de docs/01_schema.sql." "Primero comprobá si la estructura ya está creada en la base configurada." "Conservá los datos existentes y evitá repetir una inicialización ya aplicada." Acceptance: inspect schema before initialization; no seed by default; opt-in real MySQL restart test, or explicitly pending when configuration is unavailable.
- S3: "Implementar autenticación Bearer para /api/v1 conforme al contrato." "Centralizar validación de entrada y respuestas de error." "Implementar GET /health según el contrato si todavía no existe." "Centralizar la configuración y validar las variables de entorno." "Incluir .env.example sin credenciales reales." "Configurar las conexiones y el tratamiento de fechas en UTC." Acceptance: missing/invalid auth, malformed/oversized JSON, invalid input and missing resource tests; public dependency-aware health; safe configuration errors.
- S4: "Los IDs internos son UUID estables." "El prefijo del proyecto y los IDs son inmutables." "Una tarea nueva se crea con jira_key = null." "OUL-XXX es una representación visual, no una clave real de base de datos." "Los PATCH requieren expected_revision." "Una actualización válida incrementa revision." "Una revisión desactualizada produce el conflicto definido en el contrato." "Omitir un campo en PATCH conserva su valor." "null borra un valor solo cuando el DTO lo permite." "Los campos calculados de las respuestas deben representar los datos reales." Acceptance: revision, omission/null, immutable fields, derived values, and status transition tests.
- S5: "Misma clave y misma petición: devolver la respuesta original sin repetir la escritura." "Misma clave con otra petición: devolver 409." "Resolver el reintento idempotente antes de rechazar por expected_revision." "Guardar los cambios de negocio y el resultado de idempotencia en una única transacción." "Un error no debe dejar escrituras parciales." Acceptance: transactional test doubles including raced requests, rollback and replay; real MySQL concurrency/restart tests when available.
- S6: "La prioridad es que el código nuevo siga siendo reconocible y consistente con el proyecto existente." "src/index.ts como punto de entrada." "La clase App de src/app.ts y su organización general." "src/routes/ con Express Router y llamadas encadenadas." "src/controllers/ con funciones de controlador y exportación de un objeto." "src/models/ para interfaces, tipos y DTO." "src/db/database.ts para el pool compartido de mysql2/promise." "src/utils/ para funciones reutilizables que sean necesarias." "Consultas SQL parametrizadas mediante mysql2." "El formato actual de Prettier y ESLint." Acceptance: structural readback; commands for dev/build/start/typecheck; source-only build; brief root AGENTS and runnable examples in docs.
- S7: "Ejecutá typecheck, build y las pruebas pertinentes." "Diferenciá las pruebas con dobles de las realizadas contra MySQL." "La captura de eventos, la asignación de Jira, los reportes y el plugin se implementarán en etapas siguientes." Acceptance: record all command outcomes and unavailable proof; independent verifier for security (item 2), concurrency (item 4), build/configuration (item 5), and shared App behavior (item 3). No out-of-scope endpoints.

## Tasks

- T1 [S3,S6] inline — implemented, partial proof; configuration, pool, health, auth and errors; typecheck/build/lint pass. `.env.example` denied by edit policy; docs/AGENTS cancelled by latest scope. Commit pending. Risk: items 2,3,5. No writer trigger: one dependent implementation, parent writes inline.
- T2 [S1,S4,S5,S6] inline — implemented, partial proof; transactional idempotency and projects; typecheck/build/lint pass. No tests per latest scope. Commit pending. Risk: items 3,4.
- T3 [S1,S2,S4,S5,S6] inline — implemented, partial proof; provisional tasks, actual derived fields, filters and pagination; typecheck/build/lint pass. No tests per latest scope. Commit pending. Risk: items 3,4.
- T4 [S2,S7] inline — partial; independent static verification and bounded blocker recheck completed; typecheck/build/lint pass. MySQL acceptance unavailable without connection configuration. No functional tests authorized. Commit pending. Verification worker required by named high-risk items, not task size.

## Log

- L1 (2026-12-07): Original request follows verbatim.

> Estamos trabajando en Trazia API.
>
> ESTADO ACTUAL
>
> La API ya está preparada y corre.
> La documentación del proyecto ya está cargada en docs/.
>
> Continuá sobre la implementación existente y preservá los cambios locales.
>
> OBJETIVO
>
> Implementar el primer bloque funcional de Trazia:
> proyectos y tareas provisionales con persistencia real en MySQL.
>
> El resultado debe permitir crear un proyecto, crear una tarea, reiniciar
> la API y consultar ambos registros conservando sus datos.
>
> INSTRUCCIONES Y DOCUMENTACIÓN
>
> 1. Leé los AGENTS.md aplicables y las instrucciones de OpenCode/ODD
>    disponibles en este entorno.
>
> 2. Usá el flujo ODD que esté configurado para registrar esta tarea,
>    su alcance, criterios de aceptación y resultado.
>
> 3. Consultá:
>    - docs/README.md
>    - docs/openapi.yaml
>    - docs/api_contract.ts
>    - docs/01_schema.sql
>    - docs/02_seed_projects.sql
>
> 4. Conservá docs/ como ubicación de la especificación.
>    OpenAPI define el contrato HTTP; el README explica las reglas de negocio.
>    Los DTO TypeScript son la referencia tipada del contrato.
>
> 5. Creá o actualizá un AGENTS.md breve en la raíz para que futuras
>    sesiones encuentren esa documentación y los comandos reales del proyecto.
>    Respetá las instrucciones que ya existan.
>
> ALCANCE FUNCIONAL
>
> Implementá estas ocho operaciones:
>
> - GET /api/v1/projects
> - POST /api/v1/projects
> - GET /api/v1/projects/{project_id}
> - PATCH /api/v1/projects/{project_id}
>
> - GET /api/v1/tasks
> - POST /api/v1/tasks
> - GET /api/v1/tasks/{task_id}
> - PATCH /api/v1/tasks/{task_id}
>
> Respetá los DTO completos, filtros, paginación, códigos HTTP y errores
> definidos en docs/openapi.yaml.
>
> La captura de eventos, la asignación de Jira, los reportes y el plugin
> se implementarán en etapas siguientes.
>
> BASE TÉCNICA NECESARIA
>
> - Mantener TypeScript, Express y mysql2.
> - Reutilizar la estructura de rutas y controladores existente.
> - Separar las reglas de negocio y el acceso a datos de los controladores.
> - Usar un único pool compartido de mysql2/promise.
> - Centralizar la configuración y validar las variables de entorno.
> - Incluir .env.example sin credenciales reales.
> - Configurar las conexiones y el tratamiento de fechas en UTC.
> - Implementar autenticación Bearer para /api/v1 conforme al contrato.
> - Centralizar validación de entrada y respuestas de error.
> - Implementar GET /health según el contrato si todavía no existe.
>
> Revisá los scripts existentes y dejá comandos claros para:
> - Desarrollo.
> - Compilación.
> - Ejecución del código compilado.
> - Comprobación de tipos.
>
> Limitá la compilación de la aplicación a src.
> Los archivos de referencia de docs no deben alterar la estructura de build.
>
> Respetá el formato y las verificaciones existentes de Prettier y ESLint.
>
> BASE DE DATOS
>
> Usá el esquema de docs/01_schema.sql.
>
> Primero comprobá si la estructura ya está creada en la base configurada.
> Conservá los datos existentes y evitá repetir una inicialización ya aplicada.
>
> El seed de proyectos es opcional: aplicalo únicamente si corresponde
> al estado de la base.
>
> Las mutaciones que requieren varios cambios deben usar una transacción
> sobre la misma conexión del pool.
>
> REGLAS FUNCIONALES
>
> - Los IDs internos son UUID estables.
> - El prefijo del proyecto y los IDs son inmutables.
> - Una tarea nueva se crea con jira_key = null.
> - OUL-XXX es una representación visual, no una clave real de base de datos.
> - Los PATCH requieren expected_revision.
> - Una actualización válida incrementa revision.
> - Una revisión desactualizada produce el conflicto definido en el contrato.
> - Omitir un campo en PATCH conserva su valor.
> - null borra un valor solo cuando el DTO lo permite.
> - Los campos calculados de las respuestas deben representar los datos reales.
> - La autenticación, la validación y los errores deben respetar OpenAPI.
>
> IDEMPOTENCIA
>
> Implementá Idempotency-Key en las mutaciones de este bloque:
>
> 1. Misma clave y misma petición:
>    devolver la respuesta original sin repetir la escritura.
>
> 2. Misma clave con otra petición:
>    devolver 409.
>
> 3. Resolver el reintento idempotente antes de rechazar por expected_revision.
>    Un PATCH ya completado debe poder devolver su respuesta original aunque
>    la revisión del registro haya avanzado.
>
> 4. Guardar los cambios de negocio y el resultado de idempotencia
>    en una única transacción.
>
> 5. Un error no debe dejar escrituras parciales.
>
> CRITERIOS DE ACEPTACIÓN
>
> - Crear un proyecto y una tarea provisional.
> - Reiniciar la API y volver a consultar ambos.
> - Verificar que la tarea conserva su UUID y jira_key = null.
> - Reenviar una creación con la misma clave sin duplicar filas.
> - Reutilizar una clave con otro cuerpo y obtener 409.
> - Actualizar con la revisión correcta y comprobar su incremento.
> - Actualizar con una revisión anterior y obtener 409.
> - Reintentar un PATCH exitoso y recuperar la respuesta original.
> - Verificar filtros y paginación de los listados.
> - Verificar credencial ausente, datos inválidos y recursos inexistentes.
> - Comprobar que los cambios mantienen las verificaciones existentes.
>
> VERIFICACIÓN Y ENTREGA
>
> Ejecutá typecheck, build y las pruebas pertinentes.
>
> Verificá la persistencia contra MySQL real cuando el entorno disponga
> de la conexión necesaria.
>
> Si falta un dato de conexión, completá el código y las verificaciones
> posibles, y detallá exactamente qué comprobación real quedó pendiente.
> Diferenciá las pruebas con dobles de las realizadas contra MySQL.
>
> Implementá este bloque y entregá:
> 1. Qué quedó funcionando.
> 2. Archivos principales modificados.
> 3. Comandos ejecutados y resultados.
> 4. Ejemplos de solicitudes para probar los endpoints.
> 5. Pendientes concretos del entorno, si existen.
> 6. Registro de cierre o avance conforme al flujo ODD disponible.
>
> ESTILO Y ESTRUCTURA A RESPETAR
>
> Quiero conservar la forma de organización y programación de mi repositorio
> de ejemplo y de la base actual de Trazia.
>
> Mantené:
> - src/index.ts como punto de entrada.
> - La clase App de src/app.ts y su organización general.
> - src/routes/ con Express Router y llamadas encadenadas.
> - src/controllers/ con funciones de controlador y exportación de un objeto.
> - src/models/ para interfaces, tipos y DTO.
> - src/db/database.ts para el pool compartido de mysql2/promise.
> - src/utils/ para funciones reutilizables que sean necesarias.
> - Consultas SQL parametrizadas mediante mysql2.
> - El formato actual de Prettier y ESLint.
>
> La prioridad es que el código nuevo siga siendo reconocible y consistente
> con el proyecto existente.
>
> Podés mantener las consultas en los controladores cuando la operación sea
> simple. Extraé lógica compartida o transaccional cuando tenga una necesidad
> concreta, explicando brevemente esa decisión al entregar el trabajo.
>
> Aplicá las mejoras necesarias de validación, errores, conexiones,
> transacciones e idempotencia dentro de esta organización.
>
> Los documentos de docs/ definen el comportamiento y el contrato de la API.
> La estructura del código debe seguir estas instrucciones y la base existente.
>
> Usá ODD para organizar el alcance, los criterios de aceptación y la
> verificación, respetando esta estructura.

- L2: Baseline `8d4d9eb95d27d62cbb4fb017456aa1fef98ed6be`; branch `develop`; existing untracked `.atl/` is user-owned and excluded. No AGENTS existed below the supplied global instructions. No database environment variables or env file found; no DB connection or schema mutation attempted. Optional seed deferred. Context7 quota unavailable; local contract and installed library types are the verification basis. Pagination order is not specified for projects/tasks: use immutable `created_at DESC, id DESC` and bind cursors to filters/order.

- L3 (2026-12-07): User correction, verbatim:

> Continuá con la implementación que te pedí en trazia-api, sobre la rama
> actual feat/projects-provisional-tasks.
>
> Está autorizada la creación y modificación de los archivos necesarios
> para implementar los endpoints acordados. Conservá los cambios locales,
> el registro ODD y la estructura y estilo del proyecto de referencia.
> Usá los contratos que ya están en docs/.
>
> Si existe un rechazo real de una herramienta, indicame:
> - El nombre de la herramienta.
> - La ruta del archivo que intentaste modificar.
> - El mensaje literal del rechazo.
> - La configuración o instrucción que origina el bloqueo, si podés identificarla.
>
> Si la pausa se debe a una instrucción del flujo ODD, citá el archivo
> y la regla concreta para que podamos resolver ese paso.
>
> La falta de configuración MySQL no impide avanzar con la implementación:
> prepará la configuración mediante variables de entorno y .env.example,
> y dejá claramente identificadas las verificaciones que necesitan
> una conexión real a la base.
>
> No hagas test ni documentación, solo código minimo necesario,
>
> https://github.com/Gonzalez-Joaquin/Clase-3---Api-Rest-pero-con-datos-en-base-de-datos/tree/Ciro
>
> Basate en mi forma de programar

- L4: S1-S7 retain their quoted functional scope. Acceptance involving tests is superseded by L3: no new test files or test execution; existing `tests/http.test.cjs` is preserved unmodified and excluded from delivery. S6 root AGENTS/guides are cancelled. Only this existing ODD record is maintained for continuity. Reference branch Ciro App/routes/controllers inspected via public read-only fetch; retain its organization and function/object naming.
- L5: `patch` of `src/config.ts` plus `.env.example` returned literal `Permission denied: edit` (`permission.rejected`). Read-only configuration inspection identifies `permission.edit["**/.env.*"] = "deny"` in user OpenCode configuration. Neither file was created by the rejected batch. Source-only `src/config.ts` was then accepted; protected `.env.example` was not retried, written through shell, or renamed. No permission configuration changed.
- L6: Source implementation preserves SQL in controllers for straightforward operations. `src/utils/mutation.ts` owns shared transactions, rollback, idempotency and revision checks; `src/utils/tasks.ts` derives canonical IDs, real counts and interval metrics from stored data, rather than fixed zeros. `GET /` response preserved. Shared pool forces UTC before every checkout operation. No schema migration or seed performed.
- L7: Observed `npm run typecheck`, `npm run build`, `npm run lint`: all exit 0. Ordered normalization `prettier --write src package.json` then `eslint src --fix`: exit 0 (existing deprecated `jsxBracketSameLine` warning only). Build files are directly under `build/`, with no `docs/` emitted. No tests run on resumed scope. Real persistence, constraints, races, rollback and HTTP acceptance are explicitly unverified without MySQL and functional-test authorization.
- L8: Independent static verifier `ses_dae85540fffetkoHYIShwyngib` identified missing `TASK_MERGED` on task PATCH (OpenAPI lines 689-690). One correction batch adds 409 before revision/update, still after idempotent replay. Also identified concurrent human renames `getAll` -> `getBasic` in welcome controller/router; readback confirmed these are coherent and preserved unstaged. Human deletion of `tests/formatting.test.mjs` and removal of the prior untracked HTTP test are preserved without staging or recreating tests. Verifier did not execute functional probes or mutate files. Bounded static recheck pending.
- L9: Bounded static recheck by the same verifier resolved B1/B2; no new sweep or tests. Parent reran typecheck/build/lint after the correction: all exit 0. Approximately 1,200 authored additions/deletions including ODD tracking form one dependent functional unit: splitting auth/transaction helpers away would leave the requested endpoints unusable, so retain the coherent single-pr strategy; no publishing. Commit staged implementation only; concurrent welcome renames and test deletion remain unstaged. Native review is enabled; risk escalation item 2 (Bearer auth), with item 4 transaction concurrency also covered by independent static verification. `.env.example` and MySQL proof remain concrete unresolved environment limitations, not claimed complete.
