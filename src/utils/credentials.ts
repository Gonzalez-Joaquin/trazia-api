import { createHash, randomBytes } from 'crypto'

export const credentialPattern = /^trazia_[A-Za-z0-9_-]{43}$/
export const credentialHash = (key: string): string => createHash('sha256')
    .update(key)
    .digest('hex')
export const generateCredential = (): string => `trazia_${randomBytes(32)
    .toString('base64url')}`
