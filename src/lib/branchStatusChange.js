/**
 * B-017: the words for the confirm that now stands in front of a branch status change.
 * Turning a branch off or to "coming soon" closes customer booking, so those are firm confirms;
 * activating is a normal one.
 * @param {{name?: string}} branch
 * @param {'active'|'coming_soon'|'inactive'} status
 */
export function branchStatusChange(branch, status) {
  const name = String(branch?.name || 'this branch').trim()
  if (status === 'active') {
    return {
      title: `Activate ${name}?`,
      description: `Customers can book ${name} and see its live queue. The shop TV starts showing its board. No records change.`,
      confirmLabel: 'Activate',
      destructive: false,
    }
  }
  if (status === 'coming_soon') {
    return {
      title: `Set ${name} to coming soon?`,
      description: `Customers can no longer make a booking at ${name}; it is announced only. Nothing is deleted, and you can activate it again.`,
      confirmLabel: 'Set coming soon',
      destructive: true,
    }
  }
  return {
    title: `Deactivate ${name}?`,
    description: `Customers stop seeing ${name} and can no longer make a booking there. Nothing is deleted, and you can activate it again.`,
    confirmLabel: 'Deactivate',
    destructive: true,
  }
}
