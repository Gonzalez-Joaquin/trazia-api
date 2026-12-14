import { createHmac, timingSafeEqual } from 'crypto'
import { properties } from '../config'
import { ListQuery, PageDTO } from '../models/api'
import { invalid } from './errors'
import { normalizedJSON } from './mutation'
import { uuidPattern } from './validation'

// Cursor integrity is not access control; public pagination does not require a secret.
const signature = (payload: string): Buffer => createHmac('sha256', properties.cursorKey)
    .update(payload)
    .digest()
const filterKey = (resource: string, query: ListQuery): string => {
    const { limit: _limit, cursor: _cursor, ...filters } = query
    return normalizedJSON({ resource, ...filters })
}

export const cursorWhere = (resource: string, query: ListQuery, alias: string): { sql: string; values: unknown[] } => {
    if (query.cursor === undefined) return { sql: '', values: [] }
    try {
        const [payload, mac, extra] = query.cursor.split('.')
        const expected = signature(payload)
        const actual = Buffer.from(mac, 'base64url')
        if (extra !== undefined || actual.length !== expected.length || !timingSafeEqual(actual, expected))
            throw new Error()
        const cursor = JSON.parse(Buffer.from(payload, 'base64url')
            .toString('utf8'))
        const date = new Date(cursor.created_at)
        if (
            cursor.filters !== filterKey(resource, query) ||
            typeof cursor.id !== 'string' ||
            !uuidPattern.test(cursor.id) ||
            date.toISOString() !== cursor.created_at
        )
            throw new Error()
        return {
            sql: ` AND (${alias}.created_at < ? OR (${alias}.created_at = ? AND ${alias}.id < ?))`,
            values: [date, date, cursor.id],
        }
    } catch {
        return invalid('cursor', 'Invalid cursor or changed filters')
    }
}

export const page = <T extends { id: string; created_at: string }>(
    rows: T[],
    resource: string,
    query: ListQuery
): PageDTO<T> => {
    const hasMore = rows.length > query.limit
    const data = rows.slice(0, query.limit)
    const last = data[data.length - 1]
    let next: string | null = null
    if (hasMore && last) {
        const payload = Buffer.from(
            JSON.stringify({
                filters: filterKey(resource, query),
                id: last.id,
                created_at: last.created_at,
            })
        )
            .toString('base64url')
        next = `${payload}.${signature(payload)
            .toString('base64url')}`
    }
    return { data, page: { limit: query.limit, next_cursor: next, has_more: hasMore } }
}

export const contains = (text: string): string => `%${text.replace(/[!%_]/g, char => `!${char}`)}%`
