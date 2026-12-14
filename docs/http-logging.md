# HTTP tracing with Morgan

Morgan is the only HTTP-log emitter. It writes one readable line when a request finishes or disconnects, not a request-start/response pair. The request-ID wrapper and Morgan run before workspace authentication and JSON parsing. A separate middleware captures a sanitized body copy after the parser and before controllers; it never changes `req.body`.

## Enable body previews locally

Add this to your local, ignored `.env`, then restart the API:

```dotenv
LOG_REQUEST_BODY=true
```

| Setting          | Behavior                                                                                       |
| ---------------- | ---------------------------------------------------------------------------------------------- |
| Unset or `false` | No parsed body values are logged; request metadata and sanitized params/query remain available |
| `true`           | Parsed JSON is copied, sanitized and previewed                                                 |
| Any other value  | Startup rejects the invalid configuration                                                      |

Body logging is opt-in. Allowed fields may contain conversation text or other personal information; enable it only where that output is appropriate. Do not commit `.env` or captured development logs.

## Reading a line

Illustrative format:

```text
2026-12-14T16:00:00.000Z POST /projects 400 2.345 ms request_id=<uuid> workspace_id=<uuid> credential_id=<uuid> error_code=VALIDATION_ERROR aborted=false body={"name":"Example","password":"[REDACTED]"}
```

- Date/time, HTTP method, normalized route template, HTTP status and **total** request duration appear first. The main route never includes an unfiltered URL/query. Unknown paths use `[unmatched]` rather than printing arbitrary path contents.
- `request_id` is server-generated, sent as `X-Request-Id` and reused in error responses. Workspace and credential IDs appear when authentication resolved them.
- Params/query appear when present, after recursive sanitation. The mapped API `error_code` appears for errors; raw exception/SQL messages and response bodies are not logged.
- A completed parser/body-capture pass prints a preview, `[empty]` or `[disabled]`. An early authentication rejection, invalid JSON or unsupported raw body prints `[not processed]`. Raw request bytes are never logged.
- `aborted=true` identifies disconnections. If headers were never sent, status is `-`, not an invented HTTP code. A monotonic duration fallback covers that case because Morgan's `total-time` token is unavailable before headers.

## Privacy and limits

Sensitive field names are normalized and masked recursively, including inside arrays: password/passphrase, API-key variants, access/refresh tokens, secrets, credentials and private keys. `X-Trazia-Key`, Authorization and cookie fields are excluded. Actual headers are never included. Known credential strings and configured secrets are also redacted when copied into ordinary values or object keys.

Each displayed preview is capped at **4 KiB of UTF-8**, with `...[TRUNCATED]` when clipped. Sanitation runs before clipping. Structural depth, entry and node limits also mark omitted content. Ordinary fields remain visible within these limits. The body snapshot is independent of later controller mutations.

## Focused checks

```bash
npm run typecheck
npm run lint
npm run test:logger
npm run test:workspaces
```

Logger tests exercise real local HTTP requests with a database double: single emissions, allowed/hidden fields, IDs, 401/parser errors, disabled/default configuration, UTF-8 limits, streaming duration, body-copy invariants and aborts. They do not prove MySQL persistence. The opt-in MySQL suite uses the same Morgan stdout capture instead of the former `console.info`/JSON event format.
