import { randomUUID } from 'crypto'
import { ErrorRequestHandler, RequestHandler } from 'express'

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

export const asyncRoute =
    (handler: RequestHandler): RequestHandler =>
        (req, res, next) => {
            Promise.resolve(handler(req, res, next))
                .catch(next)
        }

const mysqlErrors = new Map<string, [status: number, code: string, message: string]>([
    ['ER_DUP_ENTRY', [409, 'IDENTITY_CONFLICT', 'ID or project code already exists']],
    ['ER_NO_REFERENCED_ROW_2', [422, 'INVALID_RELATION', 'Related resource not found']],
    ['ER_CHECK_CONSTRAINT_VIOLATED', [422, 'BUSINESS_RULE', 'Invalid business data']],
])

const connectionErrorPattern =
    /^(ECONN|ETIMEDOUT|ENOTFOUND|EHOST|EAI_|PROTOCOL_|ER_ACCESS_DENIED|ER_BAD_DB|ER_NO_SUCH_TABLE|ER_CON_COUNT|ER_LOCK_)/

const resolveError = (error: unknown): ApiError => {
    if (error instanceof ApiError) return error

    const source = error as { type?: string; status?: number; code?: string } | null | undefined
    if (source?.type === 'entity.too.large') return new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Body exceeds 2 MiB')
    if (source?.status === 400) return new ApiError(400, 'VALIDATION_ERROR', 'Invalid JSON or request path')

    const definition = mysqlErrors.get(source?.code ?? '')
    if (definition) return new ApiError(...definition)
    if (source?.code && connectionErrorPattern.test(source.code)) {
        return new ApiError(503, 'SERVICE_UNAVAILABLE', 'Database unavailable; retry later')
    }
    return new ApiError(500, 'INTERNAL_ERROR', 'Unexpected server error')
}

export const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
    if (res.headersSent) return next(error)
    const failure = resolveError(error)
    res.locals.errorCode = failure.code
    res.status(failure.status)
        .json({
            error: {
                code: failure.code,
                message: failure.message,
                request_id: res.locals.requestId ?? randomUUID(),
                ...(failure.details ? { details: failure.details } : {}),
            },
        })
}
