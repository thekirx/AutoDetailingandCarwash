/**
 * Spoken names that must contain the text people see (WCAG 2.5.3 Label in Name).
 * Found on the live link (25 Dec): the alerts bell was named "Notifications" while its badge showed "9+".
 */
export function notificationBellLabel(unread) {
  const n = Number(unread) || 0
  if (n <= 0) return 'Notifications'
  return `Notifications, ${n > 9 ? '9+' : n} unread`
}
