import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import {
  formatPhPlaceSummary,
  mergePhSearchResults,
  readBrowserLocation,
  suggestPhilippinesPlaces,
} from '../src/lib/phPlaces.js'
import {
  BRANCH_GEO,
  branchShortName,
  nearestBranchSlug,
  nearestComingSoonBranch,
  shouldHighlightComingSoon,
} from '../src/lib/branchGeo.js'
import { QUICK_CITY_ORIGINS } from '../src/lib/localBranchPages.js'
import {
  CUSTOMER_PIN_KEY,
  formatCustomerLocationLabel,
  loadCustomerPin,
  saveCustomerPin,
} from '../src/lib/customerLocation.js'

describe('Philippines smart place search & summary', () => {
  it('condenses verbose Nominatim PH addresses into concise primary + secondary text', () => {
    const summary = formatPhPlaceSummary({
      display_name:
        'SM City Bacoor, Aguinaldo Highway, Habay I, Bacoor, Cavite, Calabarzon, 4102, Philippines',
      address: {
        amenity: 'SM City Bacoor',
        suburb: 'Habay I',
        city: 'Bacoor',
        province: 'Cavite',
        country: 'Philippines',
      },
    })
    assert.equal(summary.primary, 'SM City Bacoor, Bacoor')
    assert.match(summary.secondary, /Cavite/)
    assert.doesNotMatch(summary.primary, /Philippines|Calabarzon|4102/)
  })

  it('suggests instant Philippines corridors & major cities across Luzon, Visayas, Mindanao', () => {
    const bgc = suggestPhilippinesPlaces('BGC')
    assert.ok(bgc.some((p) => /Taguig|Bonifacio/i.test(p.label)))
    const cebu = suggestPhilippinesPlaces('Cebu')
    assert.ok(cebu.some((p) => /Cebu City/i.test(p.label)))
    const davao = suggestPhilippinesPlaces('Davao')
    assert.ok(davao.some((p) => /Davao/i.test(p.label)))
    const dasma = suggestPhilippinesPlaces('Dasma')
    assert.ok(dasma.some((p) => /Dasmariñas/i.test(p.label)))
  })

  it('merges live Nominatim results with instant PH suggestions without near-duplicate entries', () => {
    const instant = suggestPhilippinesPlaces('Bacoor')
    const remote = [
      {
        id: 'nom-1',
        label: 'Molino II, Bacoor, Cavite',
        address: 'Molino II, Bacoor, Cavite, Calabarzon, Philippines',
        lat: 14.397,
        lng: 120.975,
      },
    ]
    const merged = mergePhSearchResults(instant, remote)
    assert.ok(merged.some((r) => r.id === 'nom-1'))
    assert.ok(merged.length >= 2)
  })
})

describe('customer pin human-readable location text persistence', () => {
  it('preserves bare { lat, lng } contract and round-trips optional label + address', () => {
    const store = new Map()
    globalThis.localStorage = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    }

    assert.deepEqual(saveCustomerPin({ lat: 14.45, lng: 120.98 }), { lat: 14.45, lng: 120.98 })
    assert.deepEqual(loadCustomerPin(), { lat: 14.45, lng: 120.98 })

    const rich = saveCustomerPin({
      lat: 14.5547,
      lng: 121.0244,
      label: 'Makati CBD, Makati',
      address: 'Ayala Avenue, Makati, Metro Manila',
      source: 'manual',
    })
    assert.deepEqual(rich, {
      lat: 14.5547,
      lng: 121.0244,
      label: 'Makati CBD, Makati',
      address: 'Ayala Avenue, Makati, Metro Manila',
      source: 'manual',
    })
    assert.equal(formatCustomerLocationLabel(loadCustomerPin()), 'Makati CBD, Makati')
    assert.equal(loadCustomerPin()?.source, 'manual')
    store.delete(CUSTOMER_PIN_KEY)
    assert.equal(formatCustomerLocationLabel(null), '')
  })

  it('persists source: ip and approximate flag cleanly for network fallback pins', () => {
    const store = new Map()
    globalThis.localStorage = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    }
    const saved = saveCustomerPin({
      lat: 14.4076,
      lng: 120.9771,
      label: 'Bacoor, Cavite',
      source: 'ip',
      approximate: true,
    })
    assert.equal(saved.source, 'ip')
    assert.equal(saved.approximate, true)
    assert.equal(loadCustomerPin()?.approximate, true)
  })
})

describe('resilient multi-stage readBrowserLocation & /api/ip-location', () => {
  it('retries low-accuracy geolocation when high-accuracy GPS times out', async () => {
    const calls = []
    const mockGeo = {
      getCurrentPosition: (ok, err, opts) => {
        calls.push(opts)
        if (opts.enableHighAccuracy) {
          err({ code: 3, message: 'Timeout expired' })
        } else {
          ok({ coords: { latitude: 14.4076, longitude: 120.9771, accuracy: 120 } })
        }
      },
    }
    const pos = await readBrowserLocation({
      geolocation: mockGeo,
      fetchImpl: async () => {
        throw new Error('should not hit ip fallback when wifi geolocation succeeds')
      },
    })
    assert.equal(calls.length, 2)
    assert.equal(calls[0].enableHighAccuracy, true)
    assert.equal(calls[1].enableHighAccuracy, false)
    assert.deepEqual({ lat: pos.lat, lng: pos.lng, source: pos.source, approximate: pos.approximate }, {
      lat: 14.4076,
      lng: 120.9771,
      source: 'gps',
      approximate: false,
    })
  })

  it('falls back to /api/ip-location when both high- and low-accuracy GPS time out', async () => {
    const mockGeo = {
      getCurrentPosition: (_ok, err) => err({ code: 3, message: 'Timeout expired' }),
    }
    const pos = await readBrowserLocation({
      geolocation: mockGeo,
      fetchImpl: async () => ({
        ok: true,
        json: async () => ({
          ok: true,
          lat: 14.4075,
          lng: 120.9771,
          label: 'Bacoor, Cavite',
          address: 'Bacoor, Cavite, Philippines',
          source: 'ip',
          approximate: true,
        }),
      }),
    })
    assert.equal(pos.source, 'ip')
    assert.equal(pos.approximate, true)
    assert.equal(pos.label, 'Bacoor, Cavite')
    assert.equal(pos.lat, 14.4075)
  })

  it('does not bypass explicit browser permission denial (code 1) with IP fallback', async () => {
    let ipCalled = false
    const mockGeo = {
      getCurrentPosition: (_ok, err) => err({ code: 1, message: 'User denied Geolocation' }),
    }
    await assert.rejects(
      () =>
        readBrowserLocation({
          geolocation: mockGeo,
          fetchImpl: async () => {
            ipCalled = true
            return { ok: true, json: async () => ({ ok: true, lat: 14.4, lng: 120.9 }) }
          },
        }),
      /permission|denied|blocked/i,
    )
    assert.equal(ipCalled, false)
  })

  it('resolves Vercel IP geo headers cleanly inside handleIpLocationRequest', async () => {
    const { handleIpLocationRequest } = await import('../server/ipLocationApi.mjs')
    let statusCode = 0
    let body = ''
    const res = {
      statusCode: 0,
      setHeader: () => {},
      end: (chunk) => {
        statusCode = res.statusCode
        body = String(chunk || '')
      },
    }
    const req = {
      method: 'GET',
      url: '/api/ip-location',
      headers: {
        'x-vercel-ip-latitude': '14.4076',
        'x-vercel-ip-longitude': '120.9771',
        'x-vercel-ip-city': 'Bacoor',
        'x-vercel-ip-country-region': 'CAV',
        'x-vercel-ip-country': 'PH',
      },
    }
    await handleIpLocationRequest(req, res)
    assert.equal(statusCode, 200)
    const json = JSON.parse(body)
    assert.equal(json.ok, true)
    assert.equal(json.source, 'ip')
    assert.equal(json.approximate, true)
    assert.equal(json.label, 'Bacoor')
  })
})

describe('real Hakum branch suggestions & accurate nearest/coming-soon distances', () => {
  it('exposes ONLY the 4 real Hakum branches in quick pills (no fake/extra cities)', () => {
    const quickOriginIds = QUICK_CITY_ORIGINS.map((c) => c.id)
    assert.deepEqual(quickOriginIds, ['bacoor', 'imus', 'dasmarinas', 'batangas'])

    const smartPinSource = readFileSync(
      new URL('../src/components/PhilippinesSmartPinField.jsx', import.meta.url),
      'utf8',
    )
    const pillsBlock = smartPinSource.match(/const QUICK_PH_PILLS = \[([\s\S]*?)\]/)?.[1] || ''
    assert.ok(pillsBlock.includes('Bacoor'))
    assert.ok(pillsBlock.includes('Imus'))
    assert.ok(pillsBlock.includes('Dasmariñas'))
    assert.ok(pillsBlock.includes('Batangas City'))
    for (const fake of ['Alabang', 'Makati', 'BGC', 'Lipa', 'Cebu', 'Davao']) {
      assert.equal(pillsBlock.includes(fake), false, `Quick pills must not include non-branch city ${fake}`)
    }
  })

  it('uses verified real Hakum studio coordinates and highlights coming-soon Imus/Dasmariñas', () => {
    assert.equal(BRANCH_GEO.bacoor.lat, 14.4075665)
    assert.equal(BRANCH_GEO.bacoor.lng, 120.977126)
    assert.equal(BRANCH_GEO.batangas.lat, 13.7762991)
    assert.equal(BRANCH_GEO.batangas.lng, 121.0664943)

    const branches = [
      { slug: 'bacoor', name: 'Hakum Auto Care Bacoor', latitude: 14.4075665, longitude: 120.977126, is_active: true, coming_soon: false },
      { slug: 'batangas', name: 'Hakum Auto Care Batangas', latitude: 13.7762991, longitude: 121.0664943, is_active: true, coming_soon: false },
      { slug: 'imus', name: 'Hakum Auto Care Imus', latitude: null, longitude: null, is_active: false, coming_soon: true },
      { slug: 'dasmarinas', name: 'Hakum Auto Care Dasmariñas', latitude: null, longitude: null, is_active: false, coming_soon: true },
    ]
    const imusPin = { lat: 14.4297, lng: 120.9367 }
    const open = nearestBranchSlug(imusPin, branches)
    const soon = nearestComingSoonBranch(imusPin, branches)
    assert.equal(open.slug, 'bacoor')
    assert.equal(soon.slug, 'imus')
    assert.ok(soon.distanceKm < 1)

    assert.equal(branchShortName('Hakum Auto Care Bacoor'), 'Bacoor')
    assert.equal(branchShortName({ slug: 'dasmarinas', name: 'Dasmarinas' }), 'Dasmariñas')
    assert.equal(shouldHighlightComingSoon(open, soon), true)
    assert.equal(shouldHighlightComingSoon({ slug: 'batangas', distanceKm: 1.5 }, { slug: 'imus', distanceKm: 55 }), false)

    const finderSource = readFileSync(
      new URL('../src/components/public/NearestBranchFinder.jsx', import.meta.url),
      'utf8',
    )
    const pickCityMatch = finderSource.match(/function pickCity\(city\) \{([\s\S]*?)\n {2}\}/)?.[1] || ''
    assert.match(pickCityMatch, /source:\s*'manual'/)
  })
})
