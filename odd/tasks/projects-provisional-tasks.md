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

- S8: "Usá import { createPool, Pool } from 'mysql2/promise'." "Creá un único pool compartido fuera de la función." "const getConnection = async (): Promise<Pool> => pool" "const connection = await getConnection()" "const [rows] = await connection.query(sql, params)" "Revisá todos los consumidores del módulo: los que importan el pool directamente y los que usan withConnection. Adaptalos de manera coherente." "Mantené la configuración existente mientras hacés esta refactorización." Acceptance: preserve "Sesiones MySQL en UTC; timezone: 'Z' por sí solo no reemplaza SET SESSION.", "Transacciones ejecutadas sobre la misma conexión.", "Liberación de conexiones individuales en finally.", "Idempotencia y validación." and "Tratamiento correcto de valores numéricos." Verify imports, compile/lint and focused protocol-level tests; distinguish synthetic server proof from real MySQL.

## Tasks

- T5 [S8] inline — implemented and verified within available scope; typecheck, build, lint, two synthetic protocol tests and independent verifier pass. Real MySQL remains unavailable. Risk: item 4 (session initialization before queued SQL), item 3 (shared database module). No new commit authorized for this local, diff-resumable adjustment; no new feature document or repository tests.

- T1 [S3,S6] inline — implemented, partial proof; configuration, pool, health, auth and errors; typecheck/build/lint pass. `.env.example` denied by edit policy; docs/AGENTS cancelled by latest scope. Commit `d4ebcf0`. Risk: items 2,3,5. No writer trigger: one dependent implementation, parent writes inline.
- T2 [S1,S4,S5,S6] inline — implemented, partial proof; transactional idempotency and projects; typecheck/build/lint pass. No tests per latest scope. Commit `d4ebcf0`. Risk: items 3,4.
- T3 [S1,S2,S4,S5,S6] inline — implemented, partial proof; provisional tasks, actual derived fields, filters and pagination; typecheck/build/lint pass. No tests per latest scope. Commit `d4ebcf0`. Risk: items 3,4.
- T4 [S2,S7] inline — partial; independent static verification and bounded blocker recheck completed; typecheck/build/lint pass. MySQL acceptance unavailable without connection configuration. No functional tests authorized. Commit `d4ebcf0`; native review declined for this candidate by explicit human selection. Verification worker required by named high-risk items, not task size.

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
- L10: Commit `d4ebcf0` contains implementation and existing ODD record only, not tests or docs/. Human changes remain unstaged. Native assessment of committed-only range from baseline, excluding preserved `.atl/`, reports high risk / review_due true. Exact provider START returned candidate consent v3 for target `sha256:bf71f4b326bce4d07b9810f4d5fc18021ff86bf7e23b805484486594791fca17`, proposed lineage `review-ffc001e24b0f3fe8`; no reviewer started and no choice assumed. Await the native single-select consent decision. Full ODD mirror updated under `odd/projects-provisional-tasks/tasks`.
- L11: Human selected exactly `Omitir esta vez` in native single-select question; validated and mapped once to `declined`. Exact captured provider invocation executed once; confirmed `action: declined`, `consent: declined_this_candidate`, matching target. No review lineage/artifacts created, no approval claimed, mode unchanged. Continue ordinary local delivery. Implementation outcome: eight endpoints plus health, code compiles/lints, no resumed-scope tests or docs/. Unresolved: `.env.example` edit permission and real MySQL schema/HTTP/restart/rollback/race proof. No source changes after candidate freeze.
- L12: New refactor request, verbatim (supersedes the earlier no-execution restriction only for relevant refactor checks):

> Quiero ajustar la implementación para que conserve la forma de programar
> de mi repositorio de ejemplo, incluyendo la interfaz de los módulos.
>
> En src/db/database.ts:
>
> - Usá import { createPool, Pool } from 'mysql2/promise'.
> - Creá un único pool compartido fuera de la función.
> - Exportá por defecto getConnection con esta firma:
>   const getConnection = async (): Promise<Pool> => pool
>
> Quiero mantener en las consultas simples este estilo:
>
> const connection = await getConnection()
> const [rows] = await connection.query(sql, params)
>
> Preferí código directo con async/await y funciones pequeñas.
> Usá helpers cuando resuelvan una necesidad concreta de reutilización,
> preparación de conexiones o transacciones.
>
> Revisá todos los consumidores del módulo: los que importan el pool
> directamente y los que usan withConnection. Adaptalos de manera coherente.
>
> Conservá las garantías funcionales existentes:
> - Sesiones MySQL en UTC; timezone: 'Z' por sí solo no reemplaza SET SESSION.
> - Transacciones ejecutadas sobre la misma conexión.
> - Liberación de conexiones individuales en finally.
> - Idempotencia y validación.
> - Tratamiento correcto de valores numéricos.
>
> Mantené la configuración existente mientras hacés esta refactorización.
> Si proponés quitar una opción, explicá qué comportamiento cambia.
>
> Aplicá el ajuste sobre lo ya implementado y verificá los imports,
> la compilación y las pruebas relevantes.
>
> La prioridad es que el código siga siendo reconocible para mí:
> la estructura, los nombres y la forma de usar los módulos deben
> seguir el estilo del proyecto de referencia.

- L13: Exact getter and named createPool/Pool import implemented with unchanged options. Simple reads use the pool getter; only transactional mutation retains withConnection, which still awaits session preparation and releases the same individual connection in finally. Session initialization uses the raw pool connection event so the UTC statement is queued synchronously before business SQL; synchronous command error handler destroys an unprepared session. All imports checked with dedicated grep (shell rg unavailable). Existing human source edits and deleted formatting test remain preserved. No tests/docs added to the repository.
- L14: Scoped scratch fixture `/tmp/opencode/trazia-pool-refactor.Ra6uH8/pool.test.cjs` uses the installed real mysql2 driver against a local synthetic MySQL-protocol server, not real MySQL. Observed RED: default export was object rather than function. Initial harness timeout came from synthetic server dispatching SET via stmt_prepare; fixture handler and packet sequence reset corrected, then GREEN without warnings. Checks cover singleton/options, UTC on first/reused/new sessions, BIGINT string vs INT number, one connection for transaction commands, release after callback/setup failure, and no business SQL after UTC setup failure. `npm run typecheck`, `npm run build`, `npm run lint`, focused fixture and `git diff --check`: pass. Real MySQL remains unavailable; independent verifier pending.
- L15: Independent verifier `ses_dae6052ccffeCb4K25xZOwHeA7` used an isolated outside-workspace scratch copy; original focused test passes there and fails as expected on baseline `d4ebcf0`. Its independent delayed-SET probe passed for direct query, execute and withConnection failures/recovery; no business SQL reached the synthetic server before successful initialization. Scratch typecheck/build/lint passed; config, mutation and validation modules compare byte-identically with baseline. No blockers. Parent reran both protocol tests against the actual workspace: 2 passed, 0 failed; `git diff --check` passed. No repository tests or documentation added, no real MySQL connection, no source changes after normalization/verification. Scratch cleanup and native assessment are the remaining closeout actions.
- L16: Native current-change assessment with unrelated `.atl/` explicitly excluded returned medium risk, 9 changed paths / 211 lines, `review_due: false`, reason `under_budget`; no review started or prompted, previous candidate decline remains historical. Parent removed both exact temporary scratch paths after observed results and confirmed neither remains. Existing formatting test deletion is preserved and that removed test was not run. No new commit/push. T5 is closed for code and synthetic checks, with real MySQL proof still unavailable. Risk: item 4 (UTC setup ordering), item 3 (shared module interface). Full existing ODD record mirrored after closeout.
