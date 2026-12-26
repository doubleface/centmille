// Intent: a player can tell which version is on screen, on a phone as on a computer, including
// when a phone still runs an older cached version while an update waits.
import path from 'node:path'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { createScratchRepository } from '../src/pwa/scratchRepository.js'

const PHONE = { width: 390, height: 844 }

let repository
let server
let browser

beforeAll(async () => {
  repository = createScratchRepository()
  browser = await chromium.launch({ channel: 'chrome' })
})
afterAll(async () => {
  await browser?.close()
  await server?.close()
  repository?.remove()
})

it('names the version the phone runs while the next one waits, then the next one', async () => {
  const older = repository.commit({ date: '2026-12-24T12:00:00+01:00' }).slice(0, 7)
  repository.build()
  server = await preview({
    root: repository.root,
    configFile: path.resolve('vite.config.js'),
    logLevel: 'silent',
    preview: { port: 0 },
  })

  const context = await browser.newContext({ viewport: PHONE, isMobile: true, hasTouch: true })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  const banner = page.getByTestId('pwa-update-banner')
  const line = page.getByTestId('rules-version')
  const openRules = () => page.getByTestId('setup-open-rules').click()

  await page.goto(server.resolvedUrls.local[0])
  await page.evaluate(() => navigator.serviceWorker.ready)
  await openRules()
  expect(await line.textContent()).toBe(`Version du 24 décembre 2026 · ${older}`)

  // On screen and whole without scrolling the rules.
  await page.evaluate(() => document.fonts.ready)
  const box = await line.boundingBox()
  expect(box.y + box.height).toBeLessThanOrEqual(PHONE.height)
  expect(await line.evaluate((p) => p.scrollWidth <= p.clientWidth)).toBe(true)

  const newer = repository
    .commit({
      date: '2026-12-26T12:00:00+01:00',
      file: 'src/components/SetupScreen.jsx',
      rewrite: (code) => code.replace('Nouvelle partie', 'Nouvelle partie de dés'),
    })
    .slice(0, 7)
  repository.build()

  await page.reload()
  await banner.waitFor()
  await openRules()
  expect(await line.textContent()).toBe(`Version du 24 décembre 2026 · ${older}`)
  await page.getByTestId('rules-close').click()

  await banner.getByRole('button', { name: 'Recharger' }).click()
  await page.getByText('Nouvelle partie de dés').waitFor()
  await openRules()
  expect(await line.textContent()).toBe(`Version du 26 décembre 2026 · ${newer}`)
  await context.close()
})
