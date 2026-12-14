# Workspace isolation
Add installation credentials, workspace-scoped storage and isolation to the eight existing endpoints. Branch: develop; delivery: semantic local commits explicitly requested after implementation review; forecast: approximately 1,800 authored lines, no publishing.
Checks: Node focused tests, isolated real MySQL migration/HTTP/concurrency/restart probes, typecheck, build, ESLint; inline implementation, independent verification for Risk items 1, 2, 3 and 4.

## Specs

- S1: "Una sola base MySQL compartida." "Separación de los datos mediante workspace_id." "Para este primer alcance, un workspace personal por persona." "Una persona puede tener varias instalaciones de OpenCode vinculadas a su mismo workspace." "La futura API de análisis consultará únicamente los espacios autorizados." Preserve the current App/Router/function controller/model/utils style, shared pool and parameterized SQL; keep `/projects` and `/tasks`.
- S2: "Agregá workspaces con:" "id UUID estable." "name." "active." "created_at." "updated_at." "Creá un workspace personal inicial para asociar mis datos existentes." "source_id debe seguir identificando una instalación o productor." "No lo reemplaces por workspace_id: cumplen funciones diferentes."
- S3: "Usá el encabezado:" "X-Trazia-Key: <clave>" "Validar la clave." "Comprobar que la credencial y el workspace estén activos." "Resolver el workspace desde información del servidor." "Dejar ese contexto disponible antes de ejecutar el controlador." "Guardá únicamente el hash de claves generadas con suficiente aleatoriedad." "Evitá registrar claves completas en logs." "Prepará un procedimiento o comando local sencillo para crear un workspace y emitir una credencial." "Una credencial ausente o inválida debe impedir el acceso a las rutas de negocio. GET /health puede seguir siendo público." "Mantené los DTO de entrada actuales: el servidor asigna workspace_id a partir del contexto validado."
- S4: "Revisá primero el estado real de la base configurada." "Incluí el alcance en las once tablas del esquema actual, aunque algunas todavía no tengan endpoints implementados." "Asocie los registros existentes al workspace personal inicial." "Preserve IDs, relaciones, fechas y resultados de idempotencia." "Termine con workspace_id obligatorio y relaciones coherentes." "El código de proyecto debe ser único dentro de cada workspace." "Las referencias entre proyectos, tareas, sesiones, mensajes, ejecuciones e intervalos deben impedir vínculos entre workspaces." "Las relaciones que hoy comprueban proyecto o sesión deben conservar también esas comprobaciones." "Idempotencia: identidad por workspace_id + clave." "Eventos: deduplicación por workspace_id + event_id." "Revisá las identidades derivadas de eventos o claves de idempotencia, como intervalos y operaciones de asignación, para evitar colisiones entre espacios." "No alcanza con agregar una restricción compuesta si queda una unicidad global anterior que sigue impidiendo el comportamiento esperado." "Conservá la posibilidad de recibir eventos cuyos proyectos o ejecuciones todavía no existan. El workspace sí debe ser conocido y autorizado." "Los proyectos de nuevos workspaces deben tener IDs propios: el seed actual con UUID fijos no debe copiarse sin adaptación." "Aplicá la migración sobre la base local de desarrollo cuando estén disponibles la conexión y las condiciones necesarias para preservar datos. Coordiná las escrituras durante la migración."
- S5: "Aplicá el contexto a todas las consultas pertinentes:" "Listados." "Búsquedas por ID." "Inserciones y actualizaciones." "Bloqueos FOR UPDATE y FOR SHARE." "Búsqueda y almacenamiento de idempotencia." "Familias y alias de tareas." "Conteos y cálculo de métricas." "Consultar o actualizar desde un workspace un recurso que pertenece a otro debe producir una respuesta de recurso no encontrado." "En mutation.ts, la operación, los bloqueos y la idempotencia deben usar el mismo workspace y la misma conexión transaccional." "En pagination.ts, vinculá el cursor al workspace validado, además de los filtros y el recurso." "Usá contexto por petición. No guardes el workspace actual en una variable global mutable." "Agregá workspace_id a los logs técnicos cuando esté disponible." "Priorizá metadatos de la operación y evitá registrar cuerpos completos que puedan contener conversaciones o credenciales."
- S6: "Ejecutá typecheck, build y ESLint." "Realizá comprobaciones puntuales contra MySQL real con dos workspaces y credenciales distintas. Usá datos de prueba identificables." "Ambos pueden tener un proyecto con código OUL." "Cada credencial lista únicamente sus propios proyectos y tareas." "Desde A no se puede consultar ni modificar un registro de B." "Una relación entre recursos de distintos workspaces es rechazada también por las restricciones de MySQL." "La misma Idempotency-Key puede utilizarse en A y B." "Cada replay devuelve el resultado original de su propio workspace." "Un PATCH repetido con su clave original no vuelve a modificar datos." "Un cursor de A se rechaza en B." "Cambiar un campo del body no permite cambiar de workspace." "Peticiones concurrentes de A y B mantienen el aislamiento." "Los datos existentes siguen accesibles en mi workspace." "Los registros persisten después de reiniciar la API." "Si falta MySQL o algún dato de conexión, completá la implementación y las verificaciones posibles, e indicá el impedimento exacto." "Diferenciá claramente las comprobaciones estáticas de las realizadas contra una base real."
- S7: "Concentrá el trabajo en workspaces, credenciales técnicas, migración y aislamiento de los endpoints actuales." "Quedan para etapas posteriores:" "Login humano y gestión de usuarios." "Empresas, equipos y permisos de líderes." "API de análisis y frontend." "Captura de sesiones, mensajes y eventos." "Bases dedicadas por persona." "Entregá:" "Qué quedó implementado." "Archivos principales modificados." "Cómo preparar o migrar la base local." "Cómo crear un workspace y obtener su credencial." "Ejemplos de solicitudes con X-Trazia-Key." "Resultados de las verificaciones." "Pendientes concretos, si existen." Latest delivery instruction: "bien, dejamelo con commis semánticos porfa, y tirame una guía de que necesitas para poder levantar la api y probarla".

## Tasks

- T1 [S1,S2,S4] inline — implemented, isolated MySQL proof passed: data-preserving migration of all eleven populated tables, scoped identities/FKs and local provision commands. Actual development migration pending configuration. No writer trigger, dependent behavior kept together. Commit: `f42322c`. Risk: item 1 (migration), item 2 (credential hashes), item 3 (storage contracts).
- T2 [S1,S3,S5] inline — implemented and verified: request-local authentication, eight scoped operations/locks/derived queries/idempotency/cursors, metadata-only logs. RED unauthorized GET returned 200; GREEN missing keys block all eight routes. Final real suite 22/22 passed. Commit: `6b2f978`. Risk: item 2 (authorization), item 3 (shared helpers), item 4 (transaction isolation).
- T3 [S6,S7] inline — verified within available scope: typecheck/build/lint, four unit tests and 22 real isolated MySQL tests pass; independent verifier S1-S7 satisfied after one bounded B1 correction/recheck. Tests and operator guide accompany behavior in `f42322c` and `6b2f978`; this document records delivery afterward. Actual development migration remains pending missing DB_HOST, not represented by disposable proof. Additional review was explicitly declined for the unchanged implementation; no review receipt or approval created. No publishing authorized.

## Log

- L1 (2026-12-14): Original request, verbatim:

Estamos trabajando en Trazia API.

CONTEXTO Y DECISIÓN DE ARQUITECTURA

Quiero usar Trazia para registrar mi trabajo con IA y dejarlo preparado
para que otras personas puedan usarlo después.

La arquitectura elegida es:
- Una sola base MySQL compartida.
- Separación de los datos mediante workspace_id.
- Para este primer alcance, un workspace personal por persona.
- Una persona puede tener varias instalaciones de OpenCode vinculadas
  a su mismo workspace.
- La futura API de análisis consultará únicamente los espacios autorizados.

OBJETIVO DE ESTE BLOQUE

Implementar espacios de trabajo y aislamiento de datos sobre los ocho
endpoints actuales de proyectos y tareas.

El resultado debe permitir que dos personas usen la misma API y tengan
proyectos, tareas e idempotencia independientes.

ESTADO Y FORMA DE TRABAJO

Continuá en el directorio y la rama actuales, preservando los cambios
locales y los datos existentes.

Revisá los archivos locales necesarios y las instrucciones aplicables
de AGENTS/ODD. Usá el registro ODD existente si corresponde.

El código local actual es la referencia para saber qué está implementado.
La documentación puede conservar decisiones anteriores sobre /api/v1
y Bearer: el alcance vigente mantiene /projects y /tasks sin ese prefijo.

Conservá:
- TypeScript, Express y mysql2.
- La clase App y la estructura actual.
- Rutas con Express Router.
- Controladores con funciones y exportación de un objeto.
- Interfaces y tipos en models.
- Funciones reutilizables en utils cuando sean necesarias.
- SQL parametrizado.
- El formato actual de Prettier y ESLint.
- getConnection() y un único pool compartido por proceso.

1. WORKSPACES Y CONFIGURACIÓN INICIAL

Agregá workspaces con:
- id UUID estable.
- name.
- active.
- created_at.
- updated_at.

Creá un workspace personal inicial para asociar mis datos existentes.

source_id debe seguir identificando una instalación o productor.
No lo reemplaces por workspace_id: cumplen funciones diferentes.

2. IDENTIFICACIÓN AUTOMÁTICA DEL WORKSPACE

Implementá una credencial técnica por instalación o cliente,
vinculada a un único workspace.

Usá el encabezado:
X-Trazia-Key: <clave>

La API debe:
- Validar la clave.
- Comprobar que la credencial y el workspace estén activos.
- Resolver el workspace desde información del servidor.
- Dejar ese contexto disponible antes de ejecutar el controlador.

Guardá únicamente el hash de claves generadas con suficiente
aleatoriedad. Evitá registrar claves completas en logs.

Prepará un procedimiento o comando local sencillo para crear
un workspace y emitir una credencial.

Una credencial ausente o inválida debe impedir el acceso a las rutas
de negocio. GET /health puede seguir siendo público.

El workspace recibido en un body, query o header libre no constituye
autorización y no debe permitir seleccionar datos de otra persona.

Mantené los DTO de entrada actuales: el servidor asigna workspace_id
a partir del contexto validado.

3. ESQUEMA Y MIGRACIÓN DE DATOS

Revisá primero el estado real de la base configurada.

Prepará una migración que:
- Cree workspaces y el almacenamiento de credenciales técnicas.
- Agregue workspace_id a las tablas del dominio.
- Asocie los registros existentes al workspace personal inicial.
- Preserve IDs, relaciones, fechas y resultados de idempotencia.
- Termine con workspace_id obligatorio y relaciones coherentes.

Incluí el alcance en las once tablas del esquema actual, aunque algunas
todavía no tengan endpoints implementados.

Ajustá las restricciones:
- El código de proyecto debe ser único dentro de cada workspace.
- Las referencias entre proyectos, tareas, sesiones, mensajes,
  ejecuciones e intervalos deben impedir vínculos entre workspaces.
- Las relaciones que hoy comprueban proyecto o sesión deben conservar
  también esas comprobaciones.
- Idempotencia: identidad por workspace_id + clave.
- Eventos: deduplicación por workspace_id + event_id.
- Revisá las identidades derivadas de eventos o claves de idempotencia,
  como intervalos y operaciones de asignación, para evitar colisiones
  entre espacios.

No alcanza con agregar una restricción compuesta si queda una unicidad
global anterior que sigue impidiendo el comportamiento esperado.

Conservá la posibilidad de recibir eventos cuyos proyectos o ejecuciones
todavía no existan. El workspace sí debe ser conocido y autorizado.

Los proyectos de nuevos workspaces deben tener IDs propios:
el seed actual con UUID fijos no debe copiarse sin adaptación.

Aplicá la migración sobre la base local de desarrollo cuando estén
disponibles la conexión y las condiciones necesarias para preservar datos.
Coordiná las escrituras durante la migración.

4. AISLAMIENTO EN EL CÓDIGO

Mantené este estilo:

const connection = await getConnection()
const workspaceId = res.locals.workspace.id

const [rows] = await connection.query(
    'SELECT * FROM projects WHERE workspace_id = ?',
    [workspaceId]
)

Aplicá el contexto a todas las consultas pertinentes:
- Listados.
- Búsquedas por ID.
- Inserciones y actualizaciones.
- Bloqueos FOR UPDATE y FOR SHARE.
- Búsqueda y almacenamiento de idempotencia.
- Familias y alias de tareas.
- Conteos y cálculo de métricas.

Consultar o actualizar desde un workspace un recurso que pertenece
a otro debe producir una respuesta de recurso no encontrado.

En mutation.ts, la operación, los bloqueos y la idempotencia deben
usar el mismo workspace y la misma conexión transaccional.

En pagination.ts, vinculá el cursor al workspace validado,
además de los filtros y el recurso.

Usá contexto por petición. No guardes el workspace actual en una
variable global mutable.

Agregá workspace_id a los logs técnicos cuando esté disponible.
Priorizá metadatos de la operación y evitá registrar cuerpos completos
que puedan contener conversaciones o credenciales.

5. VERIFICACIÓN DEL RESULTADO

Ejecutá typecheck, build y ESLint.

Realizá comprobaciones puntuales contra MySQL real con dos workspaces
y credenciales distintas. Usá datos de prueba identificables.

Comprobá:
- Ambos pueden tener un proyecto con código OUL.
- Cada credencial lista únicamente sus propios proyectos y tareas.
- Desde A no se puede consultar ni modificar un registro de B.
- Una relación entre recursos de distintos workspaces es rechazada
  también por las restricciones de MySQL.
- La misma Idempotency-Key puede utilizarse en A y B.
- Cada replay devuelve el resultado original de su propio workspace.
- Un PATCH repetido con su clave original no vuelve a modificar datos.
- Un cursor de A se rechaza en B.
- Cambiar un campo del body no permite cambiar de workspace.
- Peticiones concurrentes de A y B mantienen el aislamiento.
- Los datos existentes siguen accesibles en mi workspace.
- Los registros persisten después de reiniciar la API.

Usá las herramientas existentes y verificaciones enfocadas en este bloque.

Si falta MySQL o algún dato de conexión, completá la implementación
y las verificaciones posibles, e indicá el impedimento exacto.
Diferenciá claramente las comprobaciones estáticas de las realizadas
contra una base real.

6. LÍMITES Y ENTREGA

Concentrá el trabajo en workspaces, credenciales técnicas, migración
y aislamiento de los endpoints actuales.

Quedan para etapas posteriores:
- Login humano y gestión de usuarios.
- Empresas, equipos y permisos de líderes.
- API de análisis y frontend.
- Captura de sesiones, mensajes y eventos.
- Bases dedicadas por persona.

Entregá:
- Qué quedó implementado.
- Archivos principales modificados.
- Cómo preparar o migrar la base local.
- Cómo crear un workspace y obtener su credencial.
- Ejemplos de solicitudes con X-Trazia-Key.
- Resultados de las verificaciones.
- Pendientes concretos, si existen.

Dejá los cambios locales disponibles para revisión.

- L2: Baseline `81d9407`, clean develop; no local instruction files beyond installed rules. Prior feature document remains historical, not overwritten. Configured DB inspection failed before any network connection: `Missing required environment variable: DB_HOST`. Isolated MySQL 8.0.46 launched on loopback with a disposable database for independent real-engine proof; no actual development data accessed.
- L3: Implementation route inline: migration and request isolation share one evolving schema contract, no independent parallel writer reason. New request explicitly authorizes focused tests and an operator guide, superseding the old feature's no-tests/no-docs restriction for this block only. Local-review request overrides automatic work-unit commits; no branch change, commit or publishing.
- L4: First real-engine suite: 17 passing checks on disposable MySQL 8.0.46. All eleven legacy tables populated before migration; original field snapshots identical afterward. Tested identical domain/event/interval/assignment/idempotency IDs across workspaces, OUL uniqueness, auth/disabled controls, endpoint isolation, direct FK rejection, revision replay, cursor/body spoof rejection, aliases/metrics, concurrency, CLI issuance and separate API process restart. No configured development data accessed. Initial GET_LOCK name exceeded MySQL's 64-character limit; bounded hash suffix fixed and rerun on a fresh disposable database passed.
- L5: Added `docs/workspaces.md` and historical-document signposts. Migration is deliberately offline: requires confirmed stopped writers and verified external backup, rejects visible other sessions/schema drift/disabled checks, preserves data hashes and fails closed on interrupted DDL. No false transactional-DDL rollback promise. Static checks pass after Prettier/ESLint normalization; deprecated existing `jsxBracketSameLine` warning only. Four unit tests pass; focused real suite extended with maintenance guards and CLI creation checks before final verification.
- L6: Independent verifier used fresh scratch and real MySQL: all original 19 integration checks and four unit tests passed; 22 normalized baseline/candidate HTTP comparisons matched. Extra rejected commands preserved data hashes; same-ID concurrent POST/PATCH and existing project/session FK checks passed. One blocker B1: completed migration silently ignored incompatible explicit `--name`. Observed RED (`Missing expected rejection`), then one correction batch made name optional, rejected incompatible explicit names without mutation and preserved same/omitted-name reruns. Added durable rejection/hash/concurrent-PATCH probes. Final self-check: 22/22 real-engine checks, 4/4 unit tests, typecheck/build/lint/diff-check pass.
- L7: B1-only independent recheck passed actual CLI for incompatible name (exit 1), omitted name and original name (both exit 0, already_applied true). All table contents and definitions retained the same SHA-256 after each invocation. Parent reran that exact probe successfully. No additional review sweep or correction batch. Actual personal workspace/data migration requires configured DB_HOST and the other DB_* settings plus stopped writers and verified backup; no actual development data has been accessed or changed.
- L8 (2026-12-14): User delivery correction, verbatim: "bien, dejamelo con commis semánticos porfa, y tirame una guía de que necesitas para poder levantar la api y probarla". Semantic commits now explicitly authorized on current develop, no push. Package existing verified behavior into a migration/provisioning unit and an API-isolation unit, keeping relevant tests/docs with each; record actual commit IDs afterward. This is commit packaging, not new implementation. Prior candidate-scoped additional review was explicitly declined and consumed; do not replay it or reopen unchanged implementation merely because it is committed. Startup guide must distinguish configured development data from the completed disposable MySQL proof.
- L9: Created `f42322c feat(workspaces): add safe migration and installation credentials` (929 additions, 1 deletion) and `6b2f978 feat(api): isolate projects and tasks by workspace` (717 additions, 197 deletions), on develop. Two coherent dependent units exceed the advisory line heuristic: persisted identities belong in one complete offline upgrade, and authorization must land with every scoped query/helper, never as an unsafe half-state. No PR is planned or published. Each unit includes its applicable tests and operator instructions; the migration-only guide explicitly keeps writers stopped until the API-isolation unit is installed.
- L10: Both prepared immutable commit trees passed typecheck, lint, build and applicable unit tests (2 in the migration/provisioning unit, 4 in the complete API unit). MySQL suite syntax checks pass; migration unit contains seven storage/provisioning subtests and no concealed HTTP skips. Independent packaging verifier passed both trees; parent reran unit 2 typecheck. All 20 non-ODD files exactly match the pre-packaging SHA-256 manifest, and unchanged tracked paths match baseline `81d9407`. No new behavior, dependencies, credentials or environment-file changes. Prior 22 real-MySQL passes are reused implementation evidence, not claimed as newly rerun checks.
- L11: Informational native assessments: `f42322c` medium/under_budget, `6b2f978` high/high_risk. Untracked future files were explicitly excluded from committed-range assessment using the provider's current inventory digest. The same implementation already had an explicit candidate-scoped additional-review decline, confirmed consumed in memory; commit-only delivery did not replay consent or reopen review of unchanged implementation. No authority or approval was fabricated. Remaining action: configure the intended development MySQL connection, verify backup and stop all writers before applying the migration and starting this API.
