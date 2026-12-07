import { Request } from 'express'
import { invalid } from './errors'
import { ListQuery } from '../models/api'

export const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const jiraPattern = /^[A-Z][A-Z0-9]{1,15}-[1-9][0-9]*$/
const taskStatuses = ['open', 'in_progress', 'blocked', 'resolved', 'archived']
const sources = ['provisional', 'user', 'branch', 'context', 'inferred']

type Rule = { max?: number; min?: number; nullable?: boolean; pattern?: RegExp; values?: string[]; kind?: string }
const uuid = { pattern: uuidPattern }
const revision = { kind: 'revision' }
const projectFields: Record<string, Rule> = {
    name: { min: 1, max: 150 },
    repository_url: { max: 2048, nullable: true },
    default_branch: { max: 255, nullable: true },
}
const taskFields: Record<string, Rule> = {
    title: { min: 1, max: 255 },
    description: { max: 10000, nullable: true },
}

const check = (value: unknown, rule: Rule, field: string): void => {
    if (value === null && rule.nullable) return
    if (rule.kind === 'boolean') {
        if (typeof value !== 'boolean') invalid(field, 'Expected boolean')
    } else if (rule.kind === 'revision') {
        if (!Number.isInteger(value) || Number(value) < 1 || Number(value) > 4294967295)
            invalid(field, 'Invalid revision')
    } else {
        if (typeof value !== 'string') invalid(field, 'Expected string')
        const text = value as string
        const length = Array.from(text).length
        if (length < (rule.min ?? 0) || length > (rule.max ?? Infinity)) invalid(field, 'Invalid string length')
        if (rule.min && !text.trim()) invalid(field, 'Must not be blank')
        if (rule.pattern && !rule.pattern.test(text)) invalid(field, 'Invalid format')
        if (rule.values && !rule.values.includes(text)) invalid(field, 'Unsupported value')
    }
}

export const validateId = (value: unknown, field: string): string => {
    check(value, uuid, field)
    return value as string
}

export const validateBody = <T>(req: Request, resource: 'projects' | 'tasks', patch = false): T => {
    const body = req.body
    if (!body || typeof body !== 'object' || Array.isArray(body)) invalid('body', 'Expected JSON object')
    const fields: Record<string, Rule> = resource === 'projects' ? { ...projectFields } : { ...taskFields }
    if (patch) {
        fields.expected_revision = revision
        if (resource === 'projects') fields.active = { kind: 'boolean' }
        else fields.status = { values: taskStatuses }
    } else {
        fields.id = uuid
        if (resource === 'projects') fields.code = { pattern: /^[A-Z][A-Z0-9]{1,15}$/ }
        else {
            fields.project_id = uuid
            fields.assignment_source = { values: sources }
        }
    }
    for (const key of Object.keys(body)) {
        if (!Object.prototype.hasOwnProperty.call(fields, key)) invalid(key, 'Unknown or immutable field')
        check(body[key], fields[key], key)
    }
    const required = patch
        ? ['expected_revision']
        : resource === 'projects'
            ? ['id', 'code', 'name']
            : ['id', 'project_id', 'title']
    for (const key of required) if (body[key] === undefined) invalid(key, 'Required field')
    if (patch && Object.keys(body).length < 2) invalid('body', 'Provide at least one mutable field')
    return body as T
}

export const validateList = (req: Request, resource: 'projects' | 'tasks'): ListQuery => {
    const fields: Record<string, Rule> = {
        limit: { kind: 'limit' },
        cursor: { max: 4096, min: 1 },
        q: { max: 200 },
        ...(resource === 'projects'
            ? { active: { kind: 'boolean' } }
            : {
                project_id: uuid,
                jira_key: { pattern: jiraPattern, max: 64 },
                status: { values: taskStatuses },
                include_merged: { kind: 'boolean' },
            }),
    }
    const result: Record<string, unknown> = { limit: 50, ...(resource === 'tasks' ? { include_merged: false } : {}) }
    for (const [key, value] of Object.entries(req.query)) {
        if (!Object.prototype.hasOwnProperty.call(fields, key)) invalid(key, 'Unknown query parameter')
        if (typeof value !== 'string') invalid(key, 'Expected a single query value')
        const text = value as string
        if (fields[key].kind === 'limit') {
            if (!/^\d+$/.test(text) || Number(text) < 1 || Number(text) > 100) invalid(key)
            result[key] = Number(text)
        } else if (fields[key].kind === 'boolean') {
            if (text !== 'true' && text !== 'false') invalid(key)
            result[key] = text === 'true'
        } else {
            check(text, fields[key], key)
            result[key] = text
        }
    }
    return result as unknown as ListQuery
}
