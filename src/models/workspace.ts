export interface WorkspaceContext {
    id: string
    name: string
}

export interface CredentialContext {
    id: string
    source_id: string
}

export interface IssuedCredential extends CredentialContext {
    key: string
}

declare global {
    namespace Express {
        interface Locals {
            workspace: WorkspaceContext
            credential: CredentialContext
        }
    }
}
