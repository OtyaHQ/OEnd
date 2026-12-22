import { getGoogleAccessToken } from './google_oauth'
import { distributeFirebaseTestBuild } from './firebase-distribution-result.mjs'

const CLOUD_PLATFORM_SCOPE = 'https://www.googleapis.com/auth/cloud-platform'

export type AppDistributionEnv = {
  FCM_SERVICE_ACCOUNT_JSON?: string
  FIREBASE_PROJECT_NUMBER?: string
  FIREBASE_ANDROID_APP_ID?: string
  FIREBASE_APP_DISTRIBUTION_TESTERS?: string
}

function configured(env: AppDistributionEnv): boolean {
  return Boolean(
    env.FCM_SERVICE_ACCOUNT_JSON?.trim()
    && env.FIREBASE_PROJECT_NUMBER?.trim()
    && env.FIREBASE_ANDROID_APP_ID?.trim(),
  )
}

function testerEmails(value?: string): string[] {
  if (!value) return []
  return [...new Set(
    value.split(',').map((email) => email.trim().toLowerCase()).filter(Boolean),
  )].slice(0, 999)
}

async function token(env: AppDistributionEnv): Promise<string> {
  return getGoogleAccessToken(env.FCM_SERVICE_ACCOUNT_JSON!, [CLOUD_PLATFORM_SCOPE])
}

export async function mirrorApkToFirebaseAppDistribution(
  env: AppDistributionEnv,
  apkBody: ReadableStream,
  fileName: string,
  releaseNotes: string,
): Promise<Record<string, unknown>> {
  if (!configured(env)) return { configured: false, mirrored: false, status: 'not-configured' }

  const parent = `projects/${env.FIREBASE_PROJECT_NUMBER!.trim()}/apps/${env.FIREBASE_ANDROID_APP_ID!.trim()}`
  return distributeFirebaseTestBuild({
    parent, accessToken: await token(env), apkBody, fileName, releaseNotes,
    testers: testerEmails(env.FIREBASE_APP_DISTRIBUTION_TESTERS),
  })
}
