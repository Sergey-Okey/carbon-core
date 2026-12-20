export const TERMS_VERSION = '2026-12-20'

export function oauthTermsQuery(isRegistration: boolean, accepted: boolean) {
  if (!isRegistration || !accepted) return ''
  return `?${new URLSearchParams({ acceptedTerms: 'true', termsVersion: TERMS_VERSION })}`
}
