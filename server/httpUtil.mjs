/**
 * Shared CORS + JSON helpers for Vercel / Vite API routes.
 * Browsers need these headers so PWA subscribe/send works cross-origin.
 */

/** ponytail: per-instance Map — upgrade to Redis/Upstash when multi-region abuse matters. */
const rateBuckets = new Map()
const DEFAULT_MAX_BODY_BYTES = 5 * 1024 * 1024

export function isTrustedCorsOrigin(origin) {
  if (!origin || typeof origin !== 'string') return false
  try {
    const host = new URL(origin).hostname.toLowerCase()
    return (
      host === 'hakumautocare.com' ||
      host.endsWith('.hakumautocare.com') ||
      host.endsWith('.vercel.app') ||
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1'
    )
  } catch {
    return false
  }
}

export function setCors(res, methods = 'GET, POST, OPTIONS', req) {
  const origin = req?.headers?.origin || req?.headers?.Origin
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin)
    if (isTrustedCorsOrigin(origin)) {
      res.setHeader('Access-Control-Allow-Credentials', 'true')
    }
    res.setHeader('Vary', 'Origin')
  } else {
    res.setHeader('Access-Control-Allow-Origin', '*')
  }
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Authorization, Content-Type, authorization, content-type, apikey, x-client-info, x-requested-with',
  )
  res.setHeader('Access-Control-Allow-Methods', methods)
  res.setHeader('Access-Control-Max-Age', '86400')
}

export function readJsonBody(req, { maxBytes = DEFAULT_MAX_BODY_BYTES } = {}) {
  // A body that is not JSON is the caller's mistake: 400, not 500 (D-006). Every handler answers err.status.
  const notJson = () => Object.assign(new Error('Request body is not valid JSON.'), { status: 400 })
  return new Promise((resolve, reject) => {
    let preParsed
    try {
      preParsed = req.body // on Vercel a getter that parses the body and throws on bad JSON
    } catch {
      reject(notJson())
      return
    }
    if (preParsed && typeof preParsed === 'object') {
      resolve(preParsed)
      return
    }
    const chunks = []
    let totalBytes = 0
    let rejected = false
    req.on('data', (c) => {
      if (rejected) return
      const buf = Buffer.isBuffer(c) ? c : Buffer.from(c)
      totalBytes += buf.length
      if (totalBytes > maxBytes) {
        rejected = true
        req.destroy?.()
        reject(Object.assign(new Error('Request payload too large.'), { status: 413 }))
        return
      }
      chunks.push(buf)
    })
    req.on('end', () => {
      if (rejected) return
      try {
        const raw = Buffer.concat(chunks).toString('utf8')
        resolve(raw ? JSON.parse(raw) : {})
      } catch {
        reject(notJson())
      }
    })
    req.on('error', (err) => {
      if (!rejected) reject(err)
    })
  })
}

export function bearer(req) {
  const header = req.headers?.authorization || req.headers?.Authorization || ''
  if (typeof header !== 'string') return null
  return header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : null
}

export function rateLimit({ key, limit = 10, windowMs = 60_000 }) {
  const now = Date.now()
  if (rateBuckets.size > 500) {
    for (const [k, v] of rateBuckets) {
      if (now > v.resetAt) rateBuckets.delete(k)
    }
  }
  let bucket = rateBuckets.get(key)
  if (!bucket || now > bucket.resetAt) {
    bucket = { count: 0, resetAt: now + windowMs }
  }
  bucket.count += 1
  rateBuckets.set(key, bucket)
  if (bucket.count > limit) {
    throw Object.assign(new Error('Too many requests. Try again shortly.'), { status: 429 })
  }
}

export function clientIp(req) {
  const xf = req.headers?.['x-forwarded-for'] || req.headers?.['X-Forwarded-For']
  if (typeof xf === 'string' && xf.trim()) return xf.split(',')[0].trim()
  return req.socket?.remoteAddress || req.headers?.['x-real-ip'] || 'unknown'
}

export function json(res, status, payload, req) {
  setCors(res, 'GET, POST, PUT, PATCH, DELETE, OPTIONS', req)
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify(payload))
}
