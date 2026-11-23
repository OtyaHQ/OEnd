import worker from './production-entrypoint'
import { createRefreshSafeKv } from './refresh-token-store'

export default {
  ...worker,
  async fetch(request: Request, env: Parameters<typeof worker.fetch>[1]): Promise<Response> {
    const authEnv = {
      ...env,
      AUTH_KV: createRefreshSafeKv(env.AUTH_KV),
    } as Parameters<typeof worker.fetch>[1]
    return worker.fetch(request, authEnv)
  },
}
