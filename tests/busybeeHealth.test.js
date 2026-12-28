import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { busybeeProviderStatusLabel, formatBusybeeBalance } from '../src/lib/busybeeHealth.js'

describe('busybeeProviderStatusLabel', () => {
  it('returns null when health missing', () => {
    assert.equal(busybeeProviderStatusLabel(null), null)
    assert.equal(formatBusybeeBalance(null), null)
  })

  it('shows credits and formatted PHP peso balance when connected', () => {
    const label = busybeeProviderStatusLabel({
      ok: true,
      json: { ErrorCode: 0, Data: [{ Credits: 42 }] },
    })
    assert.equal(label.tone, 'ok')
    assert.match(label.text, /42/)

    const phpHealth = {
      ok: true,
      json: { ErrorCode: 0, Data: [{ Credits: 'PHP6080.250000' }] },
    }
    assert.equal(formatBusybeeBalance(phpHealth), '₱6,080.25')
    assert.equal(busybeeProviderStatusLabel(phpHealth).text, 'Connected · ₱6,080.25')
  })

  it('maps ErrorCode 11 to IP whitelist copy', () => {
    const label = busybeeProviderStatusLabel({
      ok: false,
      status: 200,
      json: { ErrorCode: 11, ErrorDescription: 'Unauthorized IP address' },
    })
    assert.equal(label.tone, 'warn')
    assert.match(label.text, /IP not whitelisted/i)
  })

  it('maps rate limit', () => {
    const label = busybeeProviderStatusLabel({ ok: false, http: 429 })
    assert.equal(label.tone, 'warn')
    assert.match(label.text, /rate-limited/i)
  })
})

describe('a reply without a balance is not "unreachable"', () => {
  // Seen on the Notifications page 25 Dec: "BusyBee unreachable — HTTP 200". A 2xx reply means the server answered.
  it('says the provider answered without a balance when the reply was 2xx', () => {
    const label = busybeeProviderStatusLabel({ ok: false, http: 200 })
    assert.equal(label.tone, 'warn')
    assert.doesNotMatch(label.text, /unreachable/i)
    assert.match(label.text, /no balance/i)
  })

  it('still says unreachable for a 5xx or a network failure', () => {
    assert.match(busybeeProviderStatusLabel({ ok: false, http: 502 }).text, /unreachable — HTTP 502/)
    assert.match(busybeeProviderStatusLabel({ ok: false, error: 'Failed to fetch' }).text, /unreachable — Failed to fetch/)
  })
})
