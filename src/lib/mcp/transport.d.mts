/** Shared Web API transport helpers used by the OEnd and OID Workers. */
export class McpBodyTooLargeError extends Error {}
export function readBoundedUtf8(message: Request | Response, maxBytes: number, options?: { preserveBom?: boolean }): Promise<string>
export function isRecord(value: unknown): value is Record<string, unknown>
export function validRpcId(id: unknown): id is string | number
export function validRpcRequest(message: unknown): boolean
export function validClientMeta(params: unknown): boolean
export function correlationId(request: Request): string
