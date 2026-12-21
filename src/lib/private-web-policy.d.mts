export const PRIVATE_WEB_PATHS: readonly string[]
export function isPrivateWebPath(pathname: string): boolean
export function applyPrivateWebPolicy(headers: Headers, url: URL, spaceHost: string): void
export function privateSpaceRobotsResponse(method: string): Response
