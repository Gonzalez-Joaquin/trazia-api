import { randomUUID, createHash, timingSafeEqual } from 'crypto'
import { ErrorRequestHandler, RequestHandler } from 'express'
import { properties } from '../config'

export class ApiError extends Error {
    constructor(
        public status: number,
        public code: string,
        message: string,
        public details?: { field: string; message: string }[]
    ) {
        super(message)
    }
}

export const invalid = (field: string, message = 'Invalid value'): never => {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid request', [{ field, message }])
}

export const authenticate: RequestHandler = (req, res, next) => {
    const match = /^Bearer ([^\s]+)$/i.exec(req.get('authorization') ?? '')
    const digest = (value: string) => createHash('sha256')
        .update(value)
        .digest()
    if (!match || !timingSafeEqual(digest(match[1]), digest(properties.apiToken))) {
        res.setHeader('WWW-Authenticate', 'Bearer')
        return next(new ApiError(401, 'UNAUTHORIZED', 'Missing or invalid Bearer credential'))
    }
    next()
}

export const asyncRoute =
    (handler: RequestHandler): RequestHandler =>
        (req, res, next) => {
            Promise.resolve(handler(req, res, next))
                .catch(next)
        }

export const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
    if (res.headersSent) return next(error)
    const code = error?.code as string | undefined
    let failure: ApiError
    if (error instanceof ApiError) failure = error
    else if (error?.type === 'entity.too.large') failure = new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Body exceeds 2 MiB')
    else if (error?.status === 400) failure = new ApiError(400, 'VALIDATION_ERROR', 'Invalid JSON or request path')
    else if (code === 'ER_DUP_ENTRY')
        failure = new ApiError(409, 'IDENTITY_CONFLICT', 'ID or project code already exists')
    else if (code === 'ER_NO_REFERENCED_ROW_2')
        failure = new ApiError(422, 'INVALID_RELATION', 'Related resource not found')
    else if (code === 'ER_CHECK_CONSTRAINT_VIOLATED')
        failure = new ApiError(422, 'BUSINESS_RULE', 'Invalid business data')
    else if (
        code &&
        /^(ECONN|ETIMEDOUT|ENOTFOUND|EHOST|EAI_|PROTOCOL_|ER_ACCESS_DENIED|ER_BAD_DB|ER_NO_SUCH_TABLE|ER_CON_COUNT|ER_LOCK_)/.test(
            code
        )
    ) {
        failure = new ApiError(503, 'SERVICE_UNAVAILABLE', 'Database unavailable; retry later')
    } else failure = new ApiError(500, 'INTERNAL_ERROR', 'Unexpected server error')
    res.status(failure.status)
        .json({
            error: {
                code: failure.code,
                message: failure.message,
                request_id: randomUUID(),
                ...(failure.details ? { details: failure.details } : {}),
            },
        })
}
