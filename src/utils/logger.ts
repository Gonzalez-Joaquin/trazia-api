import { randomUUID } from 'crypto'
import { performance } from 'perf_hooks'
import { Request, RequestHandler, Response } from 'express'
import morgan from 'morgan'
import { properties } from '../config'
import '../models/workspace'

const excluded = /^(xtraziakey|authorization|proxyauthorization|cookies?|setcookie)$/
const sensitive = /password|passwd|passphrase|apikey|token|secret|credential|privatekey|^pass$|^dsn$/
const truncated = '...[TRUNCATED]'

const sanitize = (value: unknown, secrets: string[], depth = 0, budget = { remaining: 2000 }): unknown => {
    if (--budget.remaining < 0 || depth >= 8) return '[TRUNCATED]'
    if (typeof value === 'string') {
        let text = value
        for (const secret of secrets) if (secret) text = text.split(secret)
            .join('[REDACTED]')
        return text
            .replace(/trazia_[A-Za-z0-9_-]{43}/g, '[REDACTED]')
            .replace(/\b(Bearer|Basic)\s+[^\s"'<>]+/gi, '$1 [REDACTED]')
            .replace(/([a-z][a-z0-9+.-]*:\/\/)[^/\s@]+@/gi, '$1[REDACTED]@')
    }
    if (typeof value === 'bigint') return value.toString()
    if (!value || typeof value !== 'object') return value
    if (Array.isArray(value)) {
        const items = value.slice(0, 100)
            .map(item => sanitize(item, secrets, depth + 1, budget))
        if (value.length > 100) items.push('[TRUNCATED]')
        return items
    }
    const entries = Object.entries(value)
    const result = Object.fromEntries(
        entries.slice(0, 100)
            .flatMap(([key, item]) => {
                const normalized = key.replace(/[^a-z0-9]/gi, '')
                    .toLowerCase()
                if (excluded.test(normalized)) return []
                return [
                    [
                        sanitize(key, secrets, depth + 1, budget),
                        sensitive.test(normalized) ? '[REDACTED]' : sanitize(item, secrets, depth + 1, budget),
                    ],
                ]
            })
    )
    if (entries.length > 100) result.$truncated = true
    return result
}

const preview = (value: unknown, req: Request, maxBytes = 4096): string => {
    try {
        const secrets = [
            properties.database.password,
            properties.cursorKey,
            req.get('X-Trazia-Key'),
            req.get('Authorization'),
            req.get('Cookie'),
        ].filter((item): item is string => !!item)
        const text = JSON.stringify(sanitize(value, secrets)) ?? 'null'
        if (Buffer.byteLength(text) <= maxBytes) return text
        let result = ''
        let bytes = 0
        for (const character of text) {
            const size = Buffer.byteLength(character)
            if (bytes + size > maxBytes - Buffer.byteLength(truncated)) break
            result += character
            bytes += size
        }
        return result + truncated
    } catch {
        return '[unavailable]'
    }
}

const normalizedRoute = (req: Request, res: Response): string => {
    const route: unknown = req.route?.path
    if (typeof route === 'string') {
        const prefix: string = res.locals.httpResource ?? ''
        return prefix && !route.startsWith(prefix) ? prefix + (route === '/' ? '' : route) : route
    }
    return res.locals.httpFallbackRoute
}

const developmentFormat: morgan.FormatFn<Request, Response> = (tokens, req, res) => {
    // Morgan's total-time is absent when a client disconnects before response headers.
    const duration = tokens['total-time'](req, res, 3) ?? (performance.now() - res.locals.httpStartedAt).toFixed(3)
    const fields = [
        tokens.date(req, res, 'iso'),
        req.method,
        normalizedRoute(req, res),
        tokens.status(req, res) ?? '-',
        `${duration} ms`,
        `request_id=${res.locals.requestId}`,
    ]
    if (res.locals.workspace) fields.push(`workspace_id=${res.locals.workspace.id}`)
    if (res.locals.credential) fields.push(`credential_id=${res.locals.credential.id}`)
    if (res.locals.errorCode) fields.push(`error_code=${res.locals.errorCode}`)
    fields.push(`aborted=${!res.writableFinished}`)
    const params = Object.keys(req.params ?? {}).length ? req.params : res.locals.httpFallbackParams
    if (Object.keys(params).length) fields.push(`params=${preview(params, req)}`)
    if (Object.keys(req.query).length) fields.push(`query=${preview(req.query, req)}`)
    fields.push(`body=${res.locals.httpBody}`)
    return fields.join(' ')
}

// Morgan owns completion/close handling and is the only HTTP-log emitter.
const httpLogger = morgan<Request, Response>(developmentFormat, { immediate: false })

export const requestLogger: RequestHandler = (req, res, next) => {
    res.locals.requestId = randomUUID()
    res.locals.httpStartedAt = performance.now()
    res.locals.httpBody = '[not processed]'
    res.locals.httpFallbackParams = {}
    res.setHeader('X-Request-Id', res.locals.requestId)
    const match = /^\/(projects|tasks)(?:\/([^/]+))?\/?$/i.exec(req.path)
    res.locals.httpResource = /^\/(projects|tasks)(\/|$)/i.exec(req.path)?.[1].toLowerCase()
    if (res.locals.httpResource) res.locals.httpResource = `/${res.locals.httpResource}`
    res.locals.httpFallbackRoute = ['/', '/health'].includes(req.path) ? req.path : '[unmatched]'
    if (match) {
        const resource = match[1].toLowerCase()
        const parameter = resource === 'projects' ? 'project_id' : 'task_id'
        res.locals.httpFallbackRoute = `/${resource}${match[2] ? `/:${parameter}` : ''}`
        if (match[2]) {
            try {
                res.locals.httpFallbackParams[parameter] = decodeURIComponent(match[2])
            } catch {
                res.locals.httpFallbackParams[parameter] = '[invalid]'
            }
        }
    }
    httpLogger(req, res, next)
}

export const captureRequestBody: RequestHandler = (req, res, next) => {
    const hasBody = Number(req.get('Content-Length')) > 0 || !!req.get('Transfer-Encoding')
    const json = req.get('Content-Type')
        ?.split(';')[0].trim()
        .toLowerCase() === 'application/json'
    res.locals.httpBody = !properties.logRequestBody
        ? '[disabled]'
        : !hasBody
            ? '[empty]'
            : json && req.body !== undefined
                ? preview(req.body, req)
                : '[not processed]'
    next()
}
