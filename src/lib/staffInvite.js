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
