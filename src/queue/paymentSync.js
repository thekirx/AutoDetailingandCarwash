/**
 * Synchronizes a ticket's POS payment handoff & transaction whenever an already
 * `for_payment` booking line has its service, price, or car size modified.
 */
export async function syncPaymentHandoffIfNeeded({ bookingId, status, rpc }) {
  if (!bookingId || status !== 'for_payment') return null
  if (typeof rpc !== 'function') {
    throw new Error('Payment sync adapter requires an rpc function.')
  }
  const { data, error } = await rpc('send_queue_ticket_to_payment', {
    input_booking_id: bookingId,
  })
  if (error) throw error
  return data ?? null
}
