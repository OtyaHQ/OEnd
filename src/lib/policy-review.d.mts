export type PolicyReview = { termsVersion: string; privacyVersion: string; needsTerms: boolean; needsPrivacy: boolean }
export function readPolicyReview(payload: unknown): PolicyReview | null
export function policyAcknowledgementPayload(review: PolicyReview): { terms_accepted?: true; terms_version?: string; privacy_accepted?: true; privacy_version?: string }
