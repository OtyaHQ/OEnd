import { getGoogleAccessToken } from './google_oauth'
import { distributeFirebaseTestBuild } from './firebase-distribution-result.mjs'
import { resolveDistributionCredential } from './firebase-distribution-credential.mjs'

const CLOUD_PLATFORM_SCOPE = 'https://www.googleapis.com/auth/cloud-platform'

type SecretBinding = string | { get(): Promise<string> }
export type AppDistributionEnv = {
  FIREBASE_APP_DISTRIBUTION_SERVICE_ACCOUNT_JSON?: SecretBinding
  /** Legacy fallback for existing installations; provision a dedicated account instead. */
  FCM_SERVICE_ACCOUNT_JSON?: SecretBinding
  FIREBASE_PROJECT_NUMBER?: string
  FIREBASE_ANDROID_APP_ID?: string
  FIREBASE_APP_DISTRIBUTION_TESTERS?: string
}

function testerEmails(value?: string): string[] {
  if (!value) return []
  return [...new Set(
    value.split(',').map((email) => email.trim().toLowerCase()).filter(Boolean),
  )].slice(0, 999)
}

export async function mirrorApkToFirebaseAppDistribution(
  env: AppDistributionEnv,
  apkBody: ReadableStream,
  fileName: string,
  releaseNotes: string,
): Promise<Record<string, unknown>> {
  const projectNumber = env.FIREBASE_PROJECT_NUMBER?.trim()
  const appId = env.FIREBASE_ANDROID_APP_ID?.trim()
  if (!projectNumber || !appId) return { configured: false, mirrored: false, status: 'app-not-configured' }
  const credential = await resolveDistributionCredential(env)
  if (!credential) return { configured: false, mirrored: false, status: 'credential-not-configured' }
  const accessToken = await getGoogleAccessToken(credential, [CLOUD_PLATFORM_SCOPE])
  return distributeFirebaseTestBuild({
    parent: `projects/${projectNumber}/apps/${appId}`,
    accessToken, apkBody, fileName, releaseNotes,
    testers: testerEmails(env.FIREBASE_APP_DISTRIBUTION_TESTERS),
  })
}
