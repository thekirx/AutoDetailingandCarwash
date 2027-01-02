/**
 * D-155: how a newly created employee signs in, in words the Owner can act on. The app does not
 * text staff (SMS is for customer reminders only), so the Owner hands over either the email and
 * the temporary password they just set, or a one-time set-password link.
 * @returns {{mode: 'password'|'link'|'none', headline: string, detail: string, link: string}}
 */
export function newHireSignIn({ email = '', usedTemporaryPassword = false, setPasswordLink = null } = {}) {
  const who = String(email || '').trim() || 'the new employee'
  if (usedTemporaryPassword) {
    return {
      mode: 'password',
      headline: 'Account created',
      detail: `Tell ${who} to sign in with that email and the temporary password you just set, then change it.`,
      link: '',
    }
  }
  if (setPasswordLink) {
    return {
      mode: 'link',
      headline: 'Account created',
      detail: `No text or email is sent from here. Give ${who} this one-time link so they can choose a password.`,
      link: String(setPasswordLink),
    }
  }
  return {
    mode: 'none',
    headline: 'Account created, but no sign-in link could be made',
    detail: `Open ${who} in the Employee list and set a temporary password, then tell them to sign in with it.`,
    link: '',
  }
}

/**
 * B-017: the same hand-over box for someone who already has an account and is locked out.
 * A reset link changes nothing by itself; the password stays as it is until they use the link.
 * @returns {{mode: 'link'|'none', headline: string, detail: string, link: string}}
 */
export function resetSignIn({ email = '', setPasswordLink = null } = {}) {
  const who = String(email || '').trim() || 'this employee'
  if (setPasswordLink) {
    return {
      mode: 'link',
      headline: 'Sign-in reset link ready',
      detail: `No text or email is sent from here. Give ${who} this one-time link so they can choose a new password.`,
      link: String(setPasswordLink),
    }
  }
  return {
    mode: 'none',
    headline: 'No reset link could be made',
    detail: `Set a temporary password for ${who} in the employee form instead, and tell them to sign in with it.`,
    link: '',
  }
}
