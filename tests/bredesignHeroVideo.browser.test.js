import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { launchPuppeteer, newPreparedPage } from './puppeteerLaunch.js'

const PREVIEW_ORIGIN = process.env.PUBLIC_TEST_URL || 'http://127.0.0.1:4173'
const PREVIEW_URL = process.env.PREVIEW_URL || new URL('/home', PREVIEW_ORIGIN).href

describe('BreDESIGN hero video fallback', () => {
  let browser
  let page

  before(async () => {
    browser = await launchPuppeteer()
    page = await newPreparedPage(browser)
    await page.evaluateOnNewDocument(() => {
      Object.defineProperty(HTMLMediaElement.prototype, 'play', {
        configurable: true,
        value() {
          this.pause()
          return Promise.reject(new DOMException('Autoplay blocked', 'NotAllowedError'))
        },
      })
    })
    await page.goto(PREVIEW_URL, { waitUntil: 'networkidle0' })
  })

  after(async () => {
    await browser?.close()
  })

  it('covers a browser-blocked video with the clean hero poster', async () => {
    // Network idle can precede the reveal animation's final frame.
    await page.waitForFunction(() => {
      const hero = document.querySelector('#top')
      const headline = hero?.querySelector('h1')
      const paragraph = hero?.querySelector('.bd-hero-lede')
      return headline && paragraph && Number(getComputedStyle(headline).opacity) === 1
        && Number(getComputedStyle(paragraph).opacity) === 1
    }, { timeout: 5000, polling: 'raf' })
    const state = await page.$eval('#top', (hero) => {
      const video = hero.querySelector('video')
      const poster = hero.querySelector('.bd-hero-poster')
      return {
        paused: video?.paused,
        headlineOpacity: Number(getComputedStyle(hero.querySelector('h1')).opacity),
        paragraphOpacity: Number(getComputedStyle(hero.querySelector('.bd-hero-lede')).opacity),
        controls: video?.controls,
        posterVisible: poster ? Number.parseFloat(getComputedStyle(poster).opacity) === 1 : false,
        posterAboveVideo: poster && video ? poster.compareDocumentPosition(video) === Node.DOCUMENT_POSITION_PRECEDING : false,
      }
    })

    assert.equal(state.paused, true)
    assert.equal(state.headlineOpacity, 1)
    assert.equal(state.paragraphOpacity, 1)
    assert.equal(state.controls, false)
    assert.equal(state.posterVisible, true)
    assert.equal(state.posterAboveVideo, true)
  })
})
