async function resolveSecret(value) {
  if (typeof value === 'string') return value
  if (!value || typeof value.get !== 'function') return ''
  try {
    const secret = await value.get()
    return typeof secret === 'string' ? secret : ''
  } catch {
    return ''
  }
}

export async function queueOmyReleaseEmail(env, release) {
  const serviceToken = await resolveSecret(env.PRODUCT_UPDATE_SERVICE_TOKEN)
  if (!env.AUTH?.fetch || serviceToken.length < 32 || serviceToken.length > 512) {
    return { status: 'not-configured' }
  }
  try {
    const response = await env.AUTH.fetch(new Request(
      'https://oid/internal/notifications/omy/release',
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-otya-service': 'oend',
          'x-otya-service-token': serviceToken,
        },
        body: JSON.stringify({
          tag: release.tag,
          version: release.version,
          changelog: release.changelog || '',
        }),
        signal: AbortSignal.timeout(8000),
      },
    ))
    const body = await response.json().catch(() => ({}))
    if (!response.ok || body?.accepted !== true) {
      return { status: 'failed', httpStatus: response.status }
    }
    return {
      status: body.duplicate === true ? 'duplicate' : 'queued',
      campaignId: typeof body.campaignId === 'string' ? body.campaignId : undefined,
    }
  } catch (error) {
    return {
      status: 'failed',
      errorType: error instanceof Error ? error.name : 'UnknownError',
    }
  }
}
