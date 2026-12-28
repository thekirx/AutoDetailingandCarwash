/** Database calls for Void sale (D-036). Rules live in saleVoid.js. */
import { supabase } from '@/lib/supabase'
import { notifyOpsEvent } from '@/lib/opsEventNotify'

/** Branch Admin asks (or Owner / assistant owner voids at once). Returns { request_id, status }. */
export async function requestSaleVoid(saleId, reason) {
  const { data, error } = await supabase.rpc('request_sale_void', { p_sale_id: saleId, p_reason: String(reason || '').trim() })
  if (error) throw error
  // The approvers' bell is written by the database; this also buzzes their phones (D-109).
  if (data?.status === 'pending') notifyOpsEvent('sale_void_requested', data.request_id)
  return data
}

export async function decideSaleVoid(requestId, approve, note = '') {
  const { data, error } = await supabase.rpc('decide_sale_void', {
    p_request_id: requestId,
    p_approve: Boolean(approve),
    p_note: String(note || '').trim() || null,
  })
  if (error) throw error
  notifyOpsEvent('sale_void_decided', requestId)
  return data
}

export async function listPendingSaleVoids() {
  const { data, error } = await supabase
    .from('sale_void_requests')
    .select('id, sale_id, branch, reason, status, requested_at, requested_by, sales(total_minor, payment_method, occurred_at, customers(full_name))')
    .eq('status', 'pending')
    .order('requested_at', { ascending: true })
  if (error) throw error
  return data || []
}

/** Requests for a branch on one day, so the Today list can show "Void asked" next to a sale. */
export async function listSaleVoidsForSales(saleIds) {
  const ids = (saleIds || []).filter(Boolean)
  if (!ids.length) return []
  const { data, error } = await supabase
    .from('sale_void_requests')
    .select('id, sale_id, status, reason, decision_note')
    .in('sale_id', ids)
  if (error) throw error
  return data || []
}
