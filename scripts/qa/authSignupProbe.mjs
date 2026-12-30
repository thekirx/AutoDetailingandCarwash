/** Pure verdict for the open sign-up check (tests/authSignupProbe.test.js). */
export function signupVerdict(config, attempt) {
  if (config?.disable_signup !== true) return { closed: false, reason: 'config: disable_signup is not true' }
  if (attempt && attempt.status >= 200 && attempt.status < 300) return { closed: false, reason: 'config says closed but an anonymous sign-up was accepted' }
  return { closed: true, reason: 'config disable_signup=true' + (attempt ? `; anonymous attempt refused (${attempt.status})` : '') }
}
