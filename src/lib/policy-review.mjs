// Use the server's current legal versions, never a browser-side guessed version.
function version(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null
}

function accepted(value) {
  return value === true || value === 1 || value === '1'
}

export function readPolicyReview(payload) {
  if (!payload || typeof payload !== 'object' || payload.ok !== true) return null
  const termsVersion = version(payload.terms_version)
  const privacyVersion = version(payload.privacy_version)
  const consent = payload.consent
  if (!termsVersion || !privacyVersion || !consent || typeof consent !== 'object' || Array.isArray(consent)) return null
  return {
    termsVersion,
    privacyVersion,
    needsTerms: !accepted(consent.terms_accepted) || consent.terms_version !== termsVersion,
    needsPrivacy: !accepted(consent.privacy_accepted) || consent.privacy_version !== privacyVersion,
  }
}

export function policyAcknowledgementPayload(review) {
  return {
    ...(review.needsTerms ? { terms_accepted: true, terms_version: review.termsVersion } : {}),
    ...(review.needsPrivacy ? { privacy_accepted: true, privacy_version: review.privacyVersion } : {}),
  }
}
