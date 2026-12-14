# Bitácora IA — contrato de API v1

> Current implementation and database upgrade: [Workspace isolation guide](workspaces.md).
> The eight project/task endpoints use `/projects` and `/tasks` with `X-Trazia-Key`.
> The older `/api/v1`, Bearer and single-owner decisions below are historical; the remaining endpoint catalog is future scope.

Este paquete define la API y la base de datos para una bitácora automática de trabajo con IA. Está pensado para que implementes el servidor desde cero con **TypeScript, Express y MySQL mediante `mysql2`**, siguiendo la base tecnológica de tu repositorio de curso.

La aplicación registra proyectos, tareas, sesiones, mensajes, ejecuciones y actividades. Una tarea puede empezar sin ticket de Jira y vincularse más adelante, conservando el historial. La web consulta esta información; el plugin de OpenCode la genera automáticamente.

**Esto es un contrato y un esquema inicial.** Importar el SQL crea la estructura de datos. Los controladores, servicios, validaciones, autenticación y procesamiento de eventos son el código que vas a implementar.

## 1. Archivos y orden de uso

| Archivo | Uso |
| --- | --- |
| `01_schema.sql` | Crear la base y sus tablas en MySQL. |
| `02_seed_projects.sql` | Cargar los proyectos iniciales de ejemplo OUL, PRT y FRN. Es opcional. |
| `api_contract.ts` | DTO de entrada y salida para usar como referencia en TypeScript. |
| `openapi.yaml` | Contrato HTTP: rutas, parámetros, cuerpos, respuestas y errores. |
| `README.md` | Reglas funcionales y técnicas necesarias para implementar el contrato. |
| `examples.http` | Recorrido de solicitudes para REST Client o adaptación a Postman. |
| `events_example.json` | Lote ilustrativo de 15 eventos que cubre los 13 tipos definidos. |
| `dto_examples.json` | Ejemplos independientes de DTO de entrada y de algunas respuestas. |
| `endpoint_catalog.json` | Inventario de las 22 operaciones y sus DTO, para consulta o generación de documentación. |

Empezá por importar el esquema, configurar una conexión compartida y levantar `/health`. Después implementá proyectos y tareas, la recepción de eventos y, finalmente, las consultas para la web.

La fuente de verdad de los campos y su obligatoriedad es `openapi.yaml`. Los tipos de TypeScript sirven para desarrollar; la API también debe validar los datos en tiempo de ejecución.

## 2. Alcance y decisiones de la versión 1

- Una API para un propietario o espacio de trabajo.
- Un prefijo estable por proyecto: por ejemplo, `OUL`, `PRT` o `FRN`.
- Identificadores internos UUID generados por el cliente. Se pueden generar antes de tener conexión.
- Identificadores originales de OpenCode conservados en campos separados.
- Tarea provisional con `jira_key: null`.
- Captura automática mediante un endpoint de eventos, con reintentos seguros.
- Consultas por proyecto, tarea, sesión, mensaje y ejecución.
- Tiempos calculados desde intervalos observados, con espera y concurrencia diferenciadas.
- Estado local del trabajo independiente del estado del ticket en Jira.
- Conservación del historial mediante archivo y reasignaciones auditadas.

La asignación de una clave Jira en esta versión relaciona datos de la bitácora. No verifica la existencia remota del ticket ni crea o modifica issues en Jira.

## 3. Convenciones HTTP

### URL y autenticación

Las rutas de negocio usan `/api/v1`. El chequeo de salud está en `/health`.

```http
Authorization: Bearer <TOKEN_DE_LA_API>
Content-Type: application/json
```

`GET /health` es público. El resto requiere autenticación.

Para esta primera versión, el token puede configurarse en el servidor y en la integración de OpenCode. Cuando construyas la web, su backend autenticado puede comunicarse con esta API; la credencial del agente se mantiene fuera del código público del navegador.

### Formatos

| Dato | Regla |
| --- | --- |
| Nombres de propiedades | `snake_case`. |
| ID interno | UUID en minúsculas. |
| Identificador de OpenCode | Cadena original conservada; no se convierte en UUID. |
| Fechas HTTP | ISO 8601 en UTC, terminadas en `Z`, con milisegundos. |
| Fechas MySQL | `DATETIME(3)`, guardadas en UTC por la aplicación. |
| Duraciones | Milisegundos enteros calculados por el servidor. |
| Campos opcionales | La omisión conserva el valor existente en un `PATCH`. |
| Campos anulables | `null` borra el valor cuando el DTO lo permite. |
| Objetos de entrada | Aceptar únicamente las propiedades declaradas en el DTO. |

Ejemplo de fecha: `2026-12-07T11:00:00.000Z`.

`PATCH` requiere al menos un campo modificable además de `expected_revision`. Los prefijos de proyecto y los IDs son inmutables.

### Paginación

Las colecciones usan `limit` y `cursor`:

- `limit`: 50 por defecto; máximo 100.
- `cursor`: opaco para el cliente; lo devuelve la API.
- Orden estable con un desempate por ID.
- El cursor queda asociado a los filtros y al orden originales. Cambiar filtros requiere iniciar otra consulta.

La respuesta de una colección tiene esta estructura:

```json
{
  "data": [],
  "page": {
    "limit": 50,
    "next_cursor": null,
    "has_more": false
  }
}
```

Para mensajes, el orden temporal usa `occurred_at ASC, id ASC`; para sesiones, `opened_at DESC, id DESC`; para ejecuciones, `started_at DESC, id DESC`. Las otras colecciones usan el orden declarado en su esquema. Implementá paginación por clave, conservando el criterio de cada endpoint.

## 4. Listado de endpoints y DTO

La tabla usa rutas completas. Los detalles de propiedades, límites y valores admitidos están en los esquemas de OpenAPI y en los DTO de TypeScript.

| Método y endpoint | Entrada | Salida correcta | Finalidad |
| --- | --- | --- | --- |
| `GET /health` | Sin cuerpo | `HealthDTO` | Confirmar disponibilidad del servidor y la conexión de datos. |
| `GET /api/v1/projects` | `ProjectListQuery` | `ProjectPageDTO` | Listar proyectos. |
| `POST /api/v1/projects` | `CreateProjectRequest` | `ProjectDTO` | Crear un proyecto y su prefijo. |
| `GET /api/v1/projects/{project_id}` | UUID en ruta | `ProjectDTO` | Obtener configuración de un proyecto. |
| `PATCH /api/v1/projects/{project_id}` | UUID y `UpdateProjectRequest` | `ProjectDTO` | Cambiar nombre, repositorio, rama base o disponibilidad. |
| `GET /api/v1/tasks` | `TaskListQuery` | `TaskPageDTO` | Consultar las cabeceras de trabajo. |
| `POST /api/v1/tasks` | `CreateTaskRequest` | `TaskDTO` | Crear una tarea provisional. |
| `GET /api/v1/tasks/{task_id}` | UUID en ruta | `TaskDTO` | Leer una tarea y su referencia canónica. |
| `PATCH /api/v1/tasks/{task_id}` | UUID y `UpdateTaskRequest` | `TaskDTO` | Actualizar descripción o estado local. |
| `POST /api/v1/tasks/{task_id}/jira-assignment` | UUID y `AssignJiraRequest` | `AssignJiraResponse` | Vincular con Jira o agrupar en una cabecera existente. |
| `GET /api/v1/sessions` | `SessionListQuery` | `SessionPageDTO` | Listar chats con sus asociaciones y contexto. |
| `GET /api/v1/sessions/{session_id}` | UUID en ruta | `SessionDTO` | Obtener una sesión. |
| `GET /api/v1/sessions/{session_id}/messages` | UUID y `MessageListQuery` | `MessagePageDTO` | Recorrer los mensajes del chat. |
| `GET /api/v1/messages/{message_id}` | UUID en ruta | `MessageDTO` | Leer un mensaje y sus ejecuciones relacionadas. |
| `GET /api/v1/executions` | `ExecutionListQuery` | `ExecutionPageDTO` | Consultar ejecuciones y sus estados. |
| `GET /api/v1/executions/{execution_id}` | UUID en ruta | `ExecutionDetailDTO` | Consultar una ejecución, intervalos y resultado. |
| `GET /api/v1/activities` | `ActivityListQuery` | `ActivityPageDTO` | Ver acciones de proyectos, tareas, sesiones o ejecuciones, incluidas las previas al primer mensaje. |
| `PUT /api/v1/executions/{execution_id}/summary` | UUID y `PutSummaryRequest` | `ExecutionSummaryDTO` | Publicar o corregir el resumen estructurado. |
| `POST /api/v1/assignments` | `AssignRecordsRequest` | `AssignRecordsResponse` | Reasignar registros concretos o cambiar la tarea futura de una sesión. |
| `POST /api/v1/events` | `EventBatchRequest` | `EventBatchResponse` | Recibir eventos del plugin con deduplicación. |
| `GET /api/v1/events/{event_id}` | UUID en ruta | `EventReceiptDTO` | Consultar si un evento se aplicó, espera dependencias o fue rechazado. |
| `GET /api/v1/reports/time` | `TimeReportQuery` | `TimeReportDTO` | Obtener tiempos acumulados y sin superposición. |

Las creaciones de proyecto y tarea responden `201`. Las lecturas y restantes operaciones correctas responden `200`. Las operaciones REST que modifican datos requieren `Idempotency-Key`, salvo `/events`, que utiliza los IDs de sus eventos.

### Filtros que debe resolver cada colección

| Colección | Criterios de consulta |
| --- | --- |
| Proyectos | Disponibilidad y búsqueda por código o nombre. |
| Tareas | Proyecto, clave Jira, estado y búsqueda. `include_merged` habilita listar aliases; se omiten por defecto. |
| Sesiones | Proyecto, tarea, productor y búsqueda; el filtro por tarea considera trabajo histórico relacionado, además de la tarea futura de la sesión. |
| Mensajes | Tarea, rol y período de `occurred_at`, además de la sesión indicada en la ruta. El rol predeterminado es `user`; `all` permite ver ambos roles. |
| Ejecuciones | Proyecto, tarea, sesión, mensaje, estado, período e inclusión de subagentes mediante `include_children`. |
| Actividades | Proyecto, tarea, sesión, ejecución, tipo y período de `occurred_at`. Incluye actividades sin ejecución asociada. |

En consultas que aceptan período, `from` es inclusivo y `to` exclusivo. Si se usa el período, se envían ambos. Los campos concretos admitidos por cada ruta son los declarados en OpenAPI.

En ejecuciones, el criterio temporal es el solapamiento con el período: una ejecución que empezó antes de `from` puede tener trabajo dentro del rango.

`GET /activities` permite consultar, por ejemplo, la creación de una rama al abrir la sesión, aunque todavía no haya un mensaje o una ejecución. En ese caso, `execution_id` queda en `null`. Para mostrar únicamente las acciones de un turno, se usa el filtro `execution_id`.

Las métricas de una sesión declaran su alcance mediante `metrics_scope_task_id`. En `GET /sessions?task_id=T`, `metrics` cuenta solamente ejecuciones de esa tarea canónica y sus aliases, y `metrics_scope_task_id` contiene el ID canónico de T. Sin filtro de tarea, y en `GET /sessions/{session_id}`, las métricas corresponden a toda la sesión y el campo vale `null`. Así, un chat que participó en varias tareas no aporta todas sus horas a cada cabecera.

## 5. Qué representa cada entidad

| Tabla | Responsabilidad |
| --- | --- |
| `projects` | Prefijo, nombre y configuración inicial del proyecto. |
| `tasks` | Cabecera del trabajo y vínculo opcional con Jira. |
| `sessions` | Identidad del chat, contexto y tarea predeterminada futura. |
| `messages` | Contenido original y asociación de cada mensaje. |
| `executions` | Intentos reales del agente, su ciclo de vida y resumen. |
| `execution_messages` | Relación entre una ejecución y los mensajes que atiende. |
| `execution_intervals` | Tramos de actividad o espera usados para calcular tiempos. |
| `activities` | Hechos observados: análisis, creación de rama, cambios, pruebas, commits o problemas. |
| `ingestion_events` | Eventos originales recibidos y estado de procesamiento. |
| `assignment_operations` | Auditoría de vínculos con Jira y reasignaciones. |
| `idempotency_keys` | Respuestas de operaciones REST ya completadas para resolver reintentos. |

Los IDs de proyecto, tarea, sesión, mensaje y ejecución son distintos. Una sesión puede trabajar varias tareas; una ejecución puede atender varios mensajes; un mensaje puede relacionarse con más de un intento de ejecución.

Cada ejecución tiene una tarea principal para imputar su tiempo. Relacionarla con varios mensajes no multiplica la duración.

## 6. Creación y vinculación de tareas

### Tarea provisional

Se crea con un UUID y el proyecto. El campo `jira_key` queda en `null`. La interfaz puede mostrar una referencia como `OUL-XXX · A7F3` usando el prefijo y una parte del ID.

Dos tareas provisionales mantienen identidades separadas aunque compartan el prefijo. El título puede describir el trabajo antes de conocer su ticket.

### Asignación posterior de Jira

El endpoint `jira-assignment` recibe la clave, la revisión esperada y el origen de la asociación. Tiene dos resultados posibles:

1. **La clave todavía no tiene cabecera:** la tarea existente recibe esa clave y conserva su ID.
2. **La clave ya tiene cabecera en el proyecto:** la tarea provisional pasa a apuntar a esa tarea canónica mediante `merged_into_task_id`.

En el segundo caso se conservan los registros y sus IDs originales. Las consultas agrupan utilizando la tarea canónica. El enlace a la tarea provisional sigue siendo resoluble.

Toda consulta filtrada por tarea resuelve también las referencias guardadas con IDs de aliases. El DTO conserva el `task_id` original y expone `canonical_task_id` para agrupar. Un evento capturado antes de la fusión puede llegar después y seguir referenciando la tarea provisional sin perder procedencia.

Reglas del servicio:

- Normalizar la clave a mayúsculas y verificar que su prefijo corresponda al proyecto.
- Conservar el formato numérico recibido; no inventar ceros iniciales.
- Fusionar únicamente una tarea provisional hacia una tarea canónica que ya tiene clave.
- Mantener la fusión dentro del mismo proyecto.
- Mantener un único salto de alias e impedir ciclos.
- Procesar la comprobación, asignación o fusión y su auditoría en una transacción.
- Respetar la unicidad `(project_id, jira_key)` también cuando llegan solicitudes simultáneas.

Una tarea ya vinculada a otra clave devuelve `TASK_ALREADY_LINKED`. Para corregir una clasificación de trabajo ya identificado, se usa una reasignación explícita de los registros a la tarea correcta.

### Reasignar trabajo y cambiar de tema

`POST /assignments` recibe listas explícitas de mensajes y ejecuciones, con sus revisiones esperadas. También puede recibir la sesión cuya tarea predeterminada se quiere cambiar.

- Seleccionar la sesión cambia su tarea futura.
- Seleccionar mensajes cambia la clasificación de esos mensajes.
- Seleccionar ejecuciones cambia la imputación de esos intervalos de trabajo.
- Los registros no seleccionados conservan su asociación.

Mover un mensaje por sí solo no cambia el tiempo de una ejecución compartida. La respuesta informa ejecuciones relacionadas que quedaron sin mover para que el consumidor pueda representar correctamente la decisión.

El servicio valida el proyecto de cada registro y aplica el conjunto en una única transacción. Si una revisión dejó de ser actual, la operación completa devuelve un conflicto; el cliente vuelve a leer antes de decidir otro cambio.

## 7. Captura automática mediante eventos

### Sobre de cada evento

Todos los eventos tienen estos campos:

```json
{
  "event_id": "77777777-7777-4777-8777-777777777701",
  "schema_version": 1,
  "source_id": "66666666-6666-4666-8666-666666666666",
  "project_id": "10000000-0000-4000-8000-000000000001",
  "type": "task.created",
  "occurred_at": "2026-12-07T11:00:00.000Z",
  "payload": {
    "id": "22222222-2222-4222-8222-222222222222",
    "title": "Revisar navegación de giras",
    "assignment_source": "provisional"
  }
}
```

`source_id` identifica de manera estable la instalación o productor. `occurred_at` indica cuándo ocurrió el hecho; `received_at` lo agrega la API cuando lo recibe. Una sincronización tardía conserva ambos horarios. El ID de proyecto del ejemplo corresponde al proyecto OUL del seed opcional.

Los nombres siguientes son eventos normalizados de esta API. El plugin debe convertir los eventos disponibles en su versión de OpenCode a este contrato.

| Tipo | Qué registra |
| --- | --- |
| `task.created` | Creación de una tarea provisional. |
| `session.created` | Apertura e identidad de una sesión. |
| `session.context.updated` | Nueva versión del título, repositorio, worktree y rama. |
| `message.recorded` | Mensaje original, sin depender de que ya exista una ejecución. |
| `execution.started` | Comienzo de una ejecución y sus mensajes iniciales. |
| `execution.messages.linked` | Vínculos posteriores con solicitudes, aclaraciones o respuestas. |
| `execution.paused` | Inicio de una espera por usuario o permiso. |
| `execution.resumed` | Reanudación después de la espera. |
| `execution.finished` | Fin confirmado, exitoso, fallido, cancelado o interrumpido. |
| `activity.recorded` | Acción o resultado observado. |
| `execution.summary.updated` | Nueva versión del resumen estructurado. |
| `task.jira.assigned` | Asociación con Jira, incluso después de trabajar sin conexión. |
| `records.assigned` | Reasignación explícita de registros o tarea futura de la sesión. |

`session.context.updated` es una instantánea completa de metadatos, con `context_version` creciente. No cambia `default_task_id`: esa asociación se modifica mediante `assignments` o `records.assigned`. Esto evita que una instantánea tardía revierta una clasificación posterior.

El cuerpo de `/events` envuelve entre 1 y 100 eventos en la propiedad `events`: `{ "events": [evento] }`. El límite del cuerpo HTTP es 2 MiB. La API devuelve un resultado por evento; el cliente revisa esos resultados antes de retirar elementos de su cola local.

Cada resultado incluye `event_index`, que identifica la posición del elemento en el lote empezando por cero. `event_id` puede ser `null` si el elemento no tenía un UUID válido. Así se puede informar qué ítem se rechazó sin impedir la aceptación de otros eventos válidos. Un cuerpo que no tiene forma de lote devuelve `400`; los errores de un ítem se informan en su resultado individual.

En Express, el middleware de `/events` valida la envoltura, el tamaño máximo y que `events` sea un arreglo de 1 a 100 elementos. Después, el servicio valida cada `AgentEvent` dentro del recorrido de ítems y produce un resultado por elemento. Validar el esquema completo de todos los eventos en un middleware que aborte ante el primer error incumpliría este contrato de aceptación parcial.

### Recepción durable y aplicación

La API primero valida y guarda el evento. Luego aplica sus efectos sobre las tablas de consulta.

Un evento válido puede estar:

- `pending`: recibido y conservado; todavía faltan dependencias o eventos anteriores.
- `applied`: sus efectos ya se aplicaron, o se reconoció una versión anterior como operación sin cambios.
- `rejected`: se conservó el evento, pero una regla de negocio impide aplicarlo.

Una aceptación durable no significa necesariamente que la web ya pueda consultar todas sus consecuencias. Por ejemplo, el final de una ejecución puede llegar antes de su inicio y quedar pendiente.

La respuesta distingue `delivery` (`accepted`, `duplicate` o `rejected`) de `processing_status`. Una entrega aceptada o duplicada confirma que el evento ya está conservado. Un rechazo de entrega, como reutilizar un ID con otro contenido, no acepta esa nueva versión. Un `processing_status: rejected` conserva el evento y su motivo de rechazo, pero es terminal para ese `event_id`: la corrección se envía con un ID nuevo y datos o revisiones corregidos.

Implementá un proceso que reintente los eventos pendientes cuando aparezcan sus dependencias. Puede ser un trabajador dentro de la misma aplicación que consulte MySQL. **Ese procesamiento no lo ejecuta el script SQL.**

### Secuencia de una ejecución

El ciclo de vida comienza con `lifecycle_sequence: 1`. Cada pausa, reanudación o cierre incrementa esa secuencia en uno.

| Evento | Estado anterior | Efecto |
| --- | --- | --- |
| `execution.started` | Ejecución inexistente | Crea la ejecución y abre un intervalo `active`. |
| `execution.paused` | `running` | Cierra el tramo activo, abre `waiting` y pasa a `waiting`. |
| `execution.resumed` | `waiting` | Cierra la espera, abre `active` y pasa a `running`. |
| `execution.finished` | `running` o `waiting` | Cierra el intervalo abierto y guarda el estado terminal. |

Si llega la secuencia 3 antes de la 2, permanece pendiente. El servicio no omite el hueco ni estima el tiempo perdido.

Dos eventos con distinto `event_id` pero igual ejecución y secuencia requieren comparar su contenido semántico. Si representan exactamente el mismo hecho, el segundo es una operación sin cambios. Si difieren, se rechaza con `SEQUENCE_CONFLICT`.

Las fechas de una ejecución no pueden retroceder respecto de eventos de ciclo de vida anteriores. Una inconsistencia de reloj se señala como información parcial; no se transforma en una duración negativa ni en una fecha inventada.

Retomar un intento que ya terminó o se interrumpió crea otro `execution_id`. Ambos pueden referenciar el mismo mensaje.

Una ejecución raíz exige al menos un mensaje de usuario de su propia sesión. Un subagente con `parent_execution_id` puede iniciarse con `message_ids: []`; su padre puede pertenecer a otra sesión del mismo proyecto. El vínculo padre-hijo evita tener que copiar mensajes entre sesiones.

### Mensajes durante una ejecución

Los mensajes tienen un ID propio y se conservan una sola vez. `message.recorded` no depende de una ejecución: de ese modo no se forma una dependencia circular entre el mensaje que inicia el trabajo y la ejecución que lo atiende.

`execution.started` establece las solicitudes iniciales. Para vínculos posteriores, `execution.messages.linked` indica `request` o `steering` cuando el mensaje es del usuario y `response` cuando es una respuesta del agente. Repetir el mismo par y relación es una operación sin cambios; intentar otra relación para el mismo par es un conflicto.

Una aclaración enviada mientras el agente trabaja puede vincularse a una ejecución existente. Su registro no abre por sí mismo otro cronómetro.

La tarea del mensaje se captura al producir el evento. Una sincronización tardía no debe recalcularla usando la tarea predeterminada actual de la sesión.

## 8. Reintentos y concurrencia

### Operaciones REST

Cada mutación REST, salvo `/events`, lleva un `Idempotency-Key` UUID estable para esa operación:

```http
Idempotency-Key: 99999999-9999-4999-8999-999999999999
```

La API calcula una huella de método, ruta y cuerpo normalizado. Después:

1. Si la clave no existe, ejecuta la operación y conserva su respuesta correcta.
2. Si existe con la misma huella, devuelve la respuesta original sin repetir los cambios.
3. Si existe para otra petición, devuelve `409`.

La escritura de negocio y el registro de idempotencia se confirman en la misma transacción. Se guardan respuestas `2xx`; los errores de validación no producen un cambio parcial. En esta versión no se eliminan las claves por vencimiento.

La API debe consultar la clave de idempotencia antes de rechazar por revisión desactualizada: un reintento de una operación ya completada tiene derecho a recibir su respuesta original.

### Eventos

`event_id` cumple la función de deduplicación. Reenviar el mismo sobre devuelve el estado ya conocido. Reutilizar el mismo ID con contenido distinto produce un conflicto.

El hash incluye el sobre completo normalizado, no solamente `payload`. La comparación de eventos semánticamente duplicados de una misma secuencia excluye el ID de transporte y compara el hecho representado.

### Revisiones

`revision` permite detectar cambios concurrentes en una entidad. `expected_revision` indica sobre qué versión está decidiendo el cliente.

Para que las revisiones sean previsibles, aplicá estas reglas:

- Proyecto: incrementa al cambiar su configuración.
- Tarea: incrementa al modificar título, descripción, estado, asociación Jira o merge; recibir nuevos mensajes no modifica esa revisión.
- Sesión: incrementa al aplicar un nuevo snapshot de contexto o cambiar su tarea futura. Actualizar `last_activity_at` por actividad recibida no incrementa `revision` ni `context_version`.
- Mensaje: incrementa al cambiar su asociación de tarea. El contenido original permanece inmutable.
- Ejecución: incrementa al cambiar su ciclo de vida, calidad temporal o tarea principal. Los resúmenes tienen su propia revisión; agregar vínculos con mensajes no modifica los tiempos.

El productor conserva localmente `source_id`, los IDs internos y los contadores de contexto, ciclo de vida y resumen. Reiniciar OpenCode no reinicia estos contadores. Los comandos con revisión desactualizada se reconcilian leyendo el estado actual; una corrección deliberada usa una nueva clave de operación o un nuevo evento.

La versión del resumen es independiente: `expected_summary_revision` y `summary_revision`. El ciclo de vida usa su propia secuencia. Esta separación permite completar un resumen después del cierre sin alterar los horarios.

El `PUT` REST exige que `expected_summary_revision` coincida con la versión actual y la incrementa en uno. Los eventos `execution.summary.updated` también se aplican de forma contigua: si llega una versión mayor que la actual más uno, queda `pending` hasta recibir la versión faltante. Un resumen de una versión ya superada se conserva como operación sin cambios; otro contenido para la misma versión es un conflicto. Las instantáneas de contexto antiguas también pueden registrarse como procesadas sin modificar el estado actual.

## 9. Cómo se calculan los tiempos

El servidor calcula los tiempos a partir de `execution_intervals`. El cliente no declara un total de horas que el servidor acepte como autoridad.

| Métrica | Definición |
| --- | --- |
| `accumulated_active_ms` | Suma de intervalos activos de las ejecuciones incluidas. |
| `accumulated_waiting_ms` | Suma de las esperas registradas. |
| `elapsed_execution_ms` | Actividad acumulada más espera acumulada. |
| `union_active_ms` | Duración de la unión de intervalos activos, contando una sola vez las superposiciones. |

Ejemplo: una ejecución activa de 08:00 a 08:10 y otra de 08:04 a 08:12 producen 18 minutos acumulados y 12 minutos sin superposición.

Ninguna de esas dos medidas representa automáticamente las horas personales del usuario. La bitácora mide la actividad observada de agentes.

### Reglas del reporte

- `from` y `to` son obligatorios; el período máximo es de 93 días.
- `from` es inclusivo y `to` exclusivo.
- Cada intervalo se recorta al período solicitado.
- Los totales consolidados usan ejecuciones terminales con información temporal completa.
- Las ejecuciones fallidas, canceladas o interrumpidas con cierre confirmado también aportan su duración real.
- Las ejecuciones abiertas o incompletas se informan en contadores separados. `execution_count` cuenta las ejecuciones raíz seleccionadas, y se descompone en `included_execution_count`, `unfinished_execution_count` e `incomplete_execution_count`.
- El resumen de IA puede estar pendiente sin impedir contabilizar un intervalo completo.
- Las actividades describen trabajo incluido en las ejecuciones: no se suman nuevamente sobre ellas.
- Los subagentes tienen `parent_execution_id`; sus duraciones no se añaden a los totales de las ejecuciones raíz.
- Las uniones calculadas por tarea o sesión no se suman para obtener la unión global. La unión global se calcula sobre el conjunto completo de intervalos.

`group_by` permite agrupar por tarea, proyecto, sesión o día. Para días, el servidor utiliza la zona IANA solicitada, con `America/Argentina/Buenos_Aires` como valor predeterminado. La API resuelve los límites del día; no depende de que el servidor MySQL tenga cargadas sus tablas de zonas horarias. Una misma ejecución puede aparecer en varios grupos diarios, con su duración recortada a cada día. El reporte admite hasta 1.000 grupos; superar ese límite devuelve `422 REPORT_TOO_LARGE` y requiere acotar el rango o los filtros.

### Tiempo de resolución

El estado de ejecución y el resultado del problema son dimensiones diferentes. Un turno puede terminar correctamente con una integración pendiente.

El resumen conserva problemas, obligaciones, evidencias y pendientes. Una actividad puede declarar fechas observadas de inicio y fin cuando existen. Si un turno abordó varios problemas sin límites temporales registrados, se describen los resultados sin inventar un reparto de minutos.

## 10. Resúmenes y evidencias

El resumen estructurado debe permitir consultar:

- Qué se pidió.
- Qué trabajo se realizó.
- Qué resultado se obtuvo.
- Qué obligaciones del pedido se cumplieron o quedaron pendientes.
- Qué problemas aparecieron y qué evidencia hay sobre su resolución.
- Qué falta hacer.

Los mensajes originales, actividades y resúmenes se conservan por separado. Una corrección del resumen no reemplaza la solicitud original ni altera la duración de la ejecución.

Las evidencias pueden referenciar archivos, pruebas, commits, enlaces o resultados observados. El resultado `completed` de la ejecución indica que finalizó su ciclo; por sí solo no afirma que todo el trabajo haya quedado validado.

## 11. Errores y validaciones

| HTTP | Uso |
| --- | --- |
| `400` | Cuerpo, parámetros o cursor inválidos. |
| `401` | Credencial ausente o inválida. |
| `404` | Recurso solicitado inexistente. |
| `409` | Revisión desactualizada, clave de idempotencia en conflicto o identidad incompatible. |
| `413` | Cuerpo por encima del límite permitido. |
| `422` | Petición con estructura válida que incumple una regla de negocio. |
| `429` | Límite temporal de solicitudes, si se configura. |
| `500` / `503` | Error interno o dependencia no disponible. |

`POST /events` admite resultados distintos dentro del mismo lote. Un `200` del lote requiere inspeccionar cada resultado; no significa que todos los eventos hayan sido aplicados.

La API debe validar también las relaciones: mismo proyecto, sesión correcta, rol del mensaje compatible con el vínculo y productor correspondiente a la sesión. Los IDs válidos en forma no garantizan que la asociación tenga sentido.

Para JSON, responder con `res.status(codigo).json(cuerpo)`. La respuesta de error no debe intentar enviar un segundo cuerpo después de haber terminado la respuesta HTTP.

## 12. Implementación recomendada con Express y mysql2

Una sola aplicación puede alojar rutas, controladores, servicios y el trabajador de eventos pendientes.

| Capa | Responsabilidad |
| --- | --- |
| Rutas | Declarar método, URL y middleware. |
| Validación | Convertir y validar parámetros y cuerpos contra el contrato. |
| Controladores | Traducir la petición HTTP a una operación y devolver su respuesta. |
| Servicios | Idempotencia, revisiones, reglas de asociación y transacciones. |
| Acceso a datos | Consultas parametrizadas y lectura de resultados. |
| Trabajador de eventos | Reintentar dependencias y aplicar eventos conservados. |

Usá un **pool compartido por proceso**. Para cada transacción, obtené una conexión del pool y ejecutá en esa misma conexión todas las sentencias hasta `COMMIT` o `ROLLBACK`; liberala al terminar.

La recepción durable de un evento se confirma antes de considerarlo aceptado. La proyección de ese evento sobre las entidades, intervalos y su estado de procesamiento se realiza atómicamente. Una falla de proyección no elimina el evento ya conservado.

La validación previa evita enviar `req.body` directamente como conjunto libre de columnas. Los nombres de tabla y orden permitidos se seleccionan desde listas controladas; los valores se envían como parámetros.

Configurá UTC en las conexiones. Convertí explícitamente entre las fechas ISO de la API y `DATETIME(3)`, conservando precisión de milisegundos.

## 13. Importar en phpMyAdmin o MySQL Workbench

### Comprobar el servidor

Ejecutá:

```sql
SELECT VERSION() AS version, @@version_comment AS motor;
```

El esquema apunta a **MySQL 8.0.16 o posterior y MySQL 8.4**. phpMyAdmin y Workbench son las herramientas de administración; la compatibilidad la determina el servidor conectado. Una instalación de phpMyAdmin puede estar conectada a MariaDB, que requiere una comprobación específica de compatibilidad.

### phpMyAdmin

1. Abrí la conexión al servidor de MySQL.
2. Entrá en **Importar** y seleccioná `01_schema.sql`.
3. Ejecutá la importación. El script crea y selecciona `bitacora_ia`.
4. Revisá que se hayan creado las once tablas.
5. Si querés los proyectos de ejemplo, importá después `02_seed_projects.sql`.

Si tu usuario de base de datos solo tiene acceso a una base ya creada, adaptá el nombre y las primeras sentencias `CREATE DATABASE` / `USE` al nombre que te haya asignado el hosting.

### MySQL Workbench

1. Abrí la conexión a MySQL.
2. Abrí `01_schema.sql` en una pestaña de consultas.
3. Ejecutá el script completo.
4. Actualizá el panel de esquemas y abrí `bitacora_ia`.
5. Ejecutá opcionalmente `02_seed_projects.sql`.

Para obtener un diagrama del modelo, podés usar la ingeniería inversa de Workbench sobre la base creada.

### Ejecuciones posteriores

El archivo de esquema está pensado como migración inicial sobre una base sin esas tablas. La creación de la base tolera que ya exista; las tablas no usan `IF NOT EXISTS`, para que una estructura incompatible no pase inadvertida.

Las siguientes modificaciones del modelo deben realizarse mediante nuevas migraciones. Las claves foráneas y restricciones del esquema protegen relaciones básicas; las reglas de ciclo de vida, deduplicación y reasignación también necesitan su implementación en la API.

## 14. Secuencia de implementación y aceptación

### Primera entrega: captura y lectura

1. Conexión compartida, autenticación, errores y validación de entrada.
2. Proyectos y tareas provisionales.
3. Recepción durable de eventos y deduplicación.
4. Sesión, mensaje, inicio y final de una ejecución.
5. Consulta por tarea, sesión y mensaje.

### Segunda entrega: historial completo

1. Pausas y reanudaciones.
2. Actividades, evidencias y resúmenes.
3. Asignación Jira y fusión de provisionales.
4. Reasignaciones explícitas y cambios de tarea futura.
5. Reportes por rango con concurrencia y subagentes.

### Casos mínimos de aceptación

- Reenviar el mismo evento conserva un solo mensaje o ejecución.
- Reenviar un `event_id` con otro cuerpo produce conflicto.
- Recibir un cierre antes del inicio conserva el evento y termina aplicándolo al llegar la dependencia.
- Recibir una secuencia con un hueco no inventa el intervalo intermedio.
- Una aclaración durante el trabajo agrega un mensaje sin duplicar duración.
- Una tarea provisional vinculada después conserva chats, horarios e IDs.
- Dos provisionales vinculados al mismo ticket aparecen bajo una cabecera canónica.
- Cambiar la tarea futura de una sesión no mueve mensajes anteriores.
- Un resumen atrasado no revierte una versión posterior ni toca los tiempos.
- Dos sesiones simultáneas generan el acumulado y la unión temporal correctos.
- Una ejecución sin cierre queda identificada como abierta o incompleta y no aporta un cierre inventado al consolidado.
- Un hijo de una ejecución no duplica el tiempo registrado por su ejecución raíz.
- Una falla durante una asignación múltiple deja todos los registros en su estado anterior.

## 15. Referencias y alcance de verificación

La referencia tecnológica es el repositorio [Clase 3 — API REST con base de datos](https://github.com/Gonzalez-Joaquin/Clase-3---Api-Rest-pero-con-datos-en-base-de-datos), revisado en el commit `910d6d95c5521afc50d17bb124e07f1b4748c4fe`. Su [package.json](https://github.com/Gonzalez-Joaquin/Clase-3---Api-Rest-pero-con-datos-en-base-de-datos/blob/910d6d95c5521afc50d17bb124e07f1b4748c4fe/package.json) declara TypeScript, Express y mysql2. El contrato de esta bitácora parte de cero y usa ese stack como referencia.

Documentación de apoyo:

- [Tipos DATE, DATETIME y TIMESTAMP en MySQL](https://dev.mysql.com/doc/refman/8.4/en/datetime.html).
- [Restricciones CHECK en MySQL](https://dev.mysql.com/doc/refman/8.4/en/create-table-check-constraints.html).
- [Importación en phpMyAdmin](https://docs.phpmyadmin.net/en/latest/import_export.html).

Verificaciones realizadas sobre este paquete:

- Consistencia de las 22 operaciones, 75 esquemas y todas sus referencias locales de OpenAPI.
- Validación de 15 ejemplos de DTO de entrada, cuatro de salida y 15 eventos que cubren los 13 tipos admitidos.
- Comprobación de siete entradas inválidas: UUID, fecha, lote vacío, revisión fuera de rango y solicitudes sin los datos mínimos.
- Parseo del archivo TypeScript y carga de su catálogo de endpoints mediante Node; no equivale a una compilación con `tsc`.
- Revisión estática de las once tablas, veinte claves foráneas, claves únicas y coincidencia de eventos entre SQL y OpenAPI.
- Cálculo del recorrido de ejemplo: 540.000 ms activos + 60.000 ms de espera = 600.000 ms transcurridos.

No había un servidor MySQL disponible en el entorno de preparación. La importación real, las transacciones y el comportamiento HTTP se prueban contra tu servidor al implementar la API; este paquete no acredita una importación ejecutada ni una API ya desplegada.
