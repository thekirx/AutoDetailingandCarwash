// The fixture every matrix spec imports. E2E_TARGET=mock gives the scripted backend (nothing leaves the
// machine); any live target gives real sessions against the real backend (e2e/fixtures/live.js).
import process from 'node:process'

const MOCK = (process.env.E2E_TARGET || 'mock') === 'mock'
const mod = MOCK ? await import('./mockBackend.js') : await import('./live.js')

export const test = mod.test
export const expect = mod.expect
