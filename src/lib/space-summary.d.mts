export type SpaceUser = {
  id: string
  otya_id?: string | null
  email?: string | null
  name?: string | null
  is_verified?: boolean | number
}

export type SpaceSummary = {
  user: SpaceUser
  identities: { provider: string; provider_username?: string | null }[] | null
  products: { product_id: string; status?: string }[] | null
  sessions: { id: string; last_used_at?: string }[] | null
  twoFactorEnabled: boolean | null
}

export function loadSpaceSummary(fetchAccount: (path: string) => Promise<Response>): Promise<SpaceSummary>
