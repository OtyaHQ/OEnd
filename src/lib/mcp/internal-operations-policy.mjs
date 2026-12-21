// OEnd and O share this fixed policy; neither accepts caller-selected
// repositories or provider credentials. It does not grant authentication.
import { isRecord } from './transport.mjs'

export const INTERNAL_GITHUB_REPOSITORIES = Object.freeze([
  'OtyaHQ/OEnd',
  'OtyaHQ/O',
  'OtyaHQ/Omy',
  'OtyaHQ/OPoint',
  'OtyaHQ/OHub',
  'OtyaHQ/OWeb',
  'OtyaHQ/.github',
])

export const INTERNAL_MCP_TOOL_NAMES = Object.freeze([
  'otya_firebase_remote_config_summary',
  'otya_google_cloud_project_summary',
  'otya_cloudflare_workers_summary',
  'otya_github_repository_summary',
  'otya_egosms_readiness',
])

export function internalMcpArguments(name, args) {
  if (!INTERNAL_MCP_TOOL_NAMES.includes(name) || !isRecord(args)) return null
  if (name === 'otya_github_repository_summary') {
    return Object.keys(args).length === 1
      && typeof args.repository === 'string'
      && INTERNAL_GITHUB_REPOSITORIES.includes(args.repository)
      ? { repository: args.repository }
      : null
  }
  return Object.keys(args).length === 0 ? {} : null
}
