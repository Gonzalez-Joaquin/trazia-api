import { randomUUID } from 'crypto'
import { performance } from 'perf_hooks'
import { RequestHandler } from 'express'
import '../models/workspace'

const writeLog = (event: string, fields: Record<string, unknown>): void => {
    try {
        console.info(JSON.stringify({ time: new Date()
            .toISOString(), event, ...fields }))
    } catch {
        // Logging must never prevent the API from processing a request.
    }
}

export const requestLogger: RequestHandler = (req, res, next) => {
    const requestId = randomUUID()
    const started = performance.now()
    let completed = false
    res.locals.requestId = requestId
    res.setHeader('X-Request-Id', requestId)
    // Never record free-form paths, headers, queries, request bodies or response bodies.
    const resource = /^\/(projects|tasks)(\/|$)/.exec(req.path)?.[1] ?? 'public-or-unmatched'
    writeLog('request.in', { request_id: requestId, method: req.method, resource })
    const complete = () => {
        if (completed) return
        completed = true
        writeLog('request.out', {
            request_id: requestId,
            method: req.method,
            resource,
            workspace_id: res.locals.workspace?.id,
            credential_id: res.locals.credential?.id,
            status: res.statusCode,
            duration_ms: Number((performance.now() - started).toFixed(2)),
            aborted: !res.writableFinished,
        })
    }
    res.once('finish', complete)
    res.once('close', complete)
    next()
}
