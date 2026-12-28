export type OpointProxyPolicyInput = {
  method: string
  origin: string | null
  requestOrigin: string
  secFetchSite: string | null
}
export function isAllowedOpointProxyRequest(input: OpointProxyPolicyInput): boolean
export function opointUpstreamPath(parts: string[]): string | null

export function requestOpointSessionRefresh(auth: { fetch(request: Request): Promise<Response> }, refreshToken: string): Promise<{ accessToken: string; refreshToken?: string } | null>
export function readBoundedOpointBody(request: Request, maxBytes: number): Promise<ArrayBuffer | null>

