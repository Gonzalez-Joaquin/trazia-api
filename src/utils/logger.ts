import { randomUUID } from 'crypto'
import { performance } from 'perf_hooks'
import { RequestHandler, Response } from 'express'
import { properties } from '../config'

const sensitive = /authorization|cookie|password|passwd|secret|token|api[-_]?key|credential|dsn|^pass$/i

const redactString = (value: string): string => {
    let result = value
    for (const secret of [properties.cursorKey, properties.database.password]) {
        if (secret) result = result.split(secret)
            .join('[REDACTED]')
    }
    return result
        .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9+/_=.-]+/gi, '$1 [REDACTED]')
        .replace(/([a-z][a-z0-9+.-]*:\/\/)[^/\s@]+@/gi, '$1[REDACTED]@')
        .slice(0, 512)
}

const sanitize = (value: unknown, depth = 0): unknown => {
    if (typeof value === 'string') return redactString(value)
    if (typeof value === 'bigint') return value.toString()
    if (!value || typeof value !== 'object') return value
    if (Buffer.isBuffer(value)) return { type: 'binary', bytes: value.length }
    if (depth >= 4) return '[TRUNCATED]'
    if (Array.isArray(value)) return value.slice(0, 20)
        .map(item => sanitize(item, depth + 1))
    return Object.fromEntries(
        Object.entries(value)
            .slice(0, 20)
            .map(([key, item]) => [redactString(key), sensitive.test(key) ? '[REDACTED]' : sanitize(item, depth + 1)])
    )
}

const safePayload = (value: unknown): unknown => {
    try {
        if (typeof value === 'string' && /^\s*[\[{]/.test(value)) {
            try {
                value = JSON.parse(value)
            } catch {
                return '[UNPARSED JSON]'
            }
        }
        const safe = sanitize(value)
        const encoded = JSON.stringify(safe) ?? ''
        return encoded.length > 4096 ? { truncated: true, preview: encoded.slice(0, 4096) } : safe
    } catch {
        return '[UNAVAILABLE]'
    }
}

const writeLog = (event: string, fields: Record<string, unknown>): void => {
    try {
        console.info(JSON.stringify({ time: new Date()
            .toISOString(), event, ...fields }))
    } catch {
        // Logging must never prevent the API from processing a request.
    }
}

const originOf = (origin: string | undefined): string | undefined => {
    if (!origin) return undefined
    try {
        return redactString(new URL(origin).origin)
    } catch {
        return '[INVALID]'
    }
}

export const requestLogger: RequestHandler = (req, res, next) => {
    const requestId = randomUUID()
    const started = performance.now()
    let responseBody: unknown
    let completed = false
    res.locals.requestId = requestId
    res.setHeader('X-Request-Id', requestId)

    writeLog('request.in', {
        request_id: requestId,
        method: req.method,
        path: redactString(req.path),
        query: safePayload(req.query),
        source: { ip: req.socket.remoteAddress, origin: originOf(req.get('origin')) },
    })

    const json = res.json
    const send = res.send
    res.json = function (this: Response, body: unknown) {
        responseBody = safePayload(body)
        return json.call(this, body)
    }
    res.send = function (this: Response, body: unknown) {
        if (responseBody === undefined) responseBody = safePayload(body)
        return send.call(this, body)
    }

    const complete = () => {
        if (completed) return
        completed = true
        writeLog('request.out', {
            request_id: requestId,
            status: res.statusCode,
            duration_ms: Number((performance.now() - started).toFixed(2)),
            aborted: !res.writableFinished,
            response: responseBody,
        })
    }
    res.once('finish', complete)
    res.once('close', complete)
    next()
}

export const requestBodyLogger: RequestHandler = (req, res, next) => {
    if (req.body !== undefined && req.get('content-type')
        ?.split(';')[0].trim()
        .toLowerCase() === 'application/json') {
        writeLog('request.body', { request_id: res.locals.requestId, body: safePayload(req.body) })
    }
    next()
}
