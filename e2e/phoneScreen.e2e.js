// Intent (improvement "turn on screen"): on a 390 × 844 phone, the roll and stop buttons, the
// winner banner and the corner menu stay visible during the whole game.
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { Game } from '../src/game/Game.js'
import { makeManualSavePayload, STORAGE_KEY } from '../src/storage/storage.js'
import { playLateGame } from './lateGame.js'

const VIEWPORT = { width: 390, height: 844 }

let server
let browser
let context
let page

beforeAll(async () => {
  server = await createServer({ server: { port: 0 }, logLevel: 'silent' })
  await server.listen()
  browser = await chromium.launch({ channel: 'chrome' })
})
afterAll(async () => {
  await browser?.close()
  await server?.close()
})
afterEach(async () => {
  await context?.close()
})

/** Cinq 1 à chaque lancer par défaut : la partie virtuelle se termine en un tour. */
const open = async (payload, faces = [1, 1, 1, 1, 1]) => {
  context = await browser.newContext({ viewport: VIEWPORT, isMobile: true, hasTouch: true })
  page = await context.newPage()
  page.setDefaultTimeout(10000)
  await page.addInitScript(
    ([key, saved, dice]) => {
      localStorage.setItem(key, saved)
      let drawn = 0
      Math.random = () => (dice[drawn++ % dice.length] - 0.5) / 6
    },
    [STORAGE_KEY, JSON.stringify(payload), faces]
  )
  await page.goto(server.resolvedUrls.local[0])
  await page.getByText('Partie en cours').waitFor()
  await page.evaluate(() => document.fonts.ready)
}

const button = (name) => page.getByRole('button', { name })

const expectOnScreen = async (locator) => {
  const box = await locator.boundingBox()
  expect(box, `${locator} is rendered`).not.toBeNull()
  expect(box.y, `${locator} top`).toBeGreaterThanOrEqual(0)
  expect(box.x, `${locator} left`).toBeGreaterThanOrEqual(0)
  expect(box.y + box.height, `${locator} bottom`).toBeLessThanOrEqual(VIEWPORT.height)
  expect(box.x + box.width, `${locator} right`).toBeLessThanOrEqual(VIEWPORT.width)
}

/** Columns whose newest line is not inside the visible part of its own scroll area. */
const columnsHidingLastLine = () =>
  page.locator('.player-column__rows').evaluateAll((areas) =>
    areas.flatMap((area, index) => {
      const view = area.getBoundingClientRect()
      const last = area.querySelector('.score-row:last-child').getBoundingClientRect()
      return last.top >= view.top - 1 && last.bottom <= view.bottom + 1 ? [] : [index]
    })
  )

const dismissDialogs = async () => {
  while (await page.locator('.modal-overlay').count()) {
    await page.locator('.modal-overlay button').last().click()
  }
}

describe('late four-player Cent Mille game on a 390 × 844 phone', () => {
  it.each([
    ['physical', ['Valider', 'Échec']],
    ['virtual', [/^Lancer/, 'Arrêter et marquer']],
  ])('keeps the %s dice turn buttons, the corner menu and the last lines on screen', async (diceMode, names) => {
    await open(playLateGame({ diceMode }))

    for (const name of names) await expectOnScreen(button(name))
    await expectOnScreen(button('Menu de la partie'))
    expect(await columnsHidingLastLine()).toEqual([])

    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    await expectOnScreen(button('Menu de la partie'))
  })

  it('shows three whole columns whose Cent Mille label is not cut', async () => {
    await open(playLateGame())

    const columns = await page.locator('.player-column').evaluateAll((elements) => {
      const board = elements[0].parentElement.getBoundingClientRect()
      return elements.filter((element) => {
        const box = element.getBoundingClientRect()
        return box.left >= board.left - 1 && box.right <= board.right + 1
      }).length
    })
    expect(columns).toBe(3)
    const cut = await page
      .locator('.player-column__progress-text')
      .evaluateAll((labels) =>
        labels.filter((label) => label.scrollWidth > label.clientWidth).map((l) => l.textContent)
      )
    expect(cut).toEqual([])
  })

  it('keeps the buttons on screen under the reason for a refused score', async () => {
    await open(playLateGame())
    await page.locator('#turn-score').fill('550')

    await expectOnScreen(page.getByText('Score refusé', { exact: false }))
    for (const name of ['Valider', 'Échec']) await expectOnScreen(button(name))
  })

  it('returns to the last line after a turn, even if the sheet was scrolled up', async () => {
    await open(playLateGame())
    await page
      .locator('.player-column__rows')
      .evaluateAll((areas) => areas.forEach((area) => area.scrollTo(0, -500)))
    expect((await columnsHidingLastLine()).length).toBeGreaterThan(0)

    await button('Échec').click()
    await dismissDialogs()

    expect(await columnsHidingLastLine()).toEqual([])
    for (const name of ['Valider', 'Échec']) await expectOnScreen(button(name))
  })

  it('keeps the buttons on screen with the take-over offer of the next virtual turn', async () => {
    // Un seul 1 : 100 points, trop peu pour gagner.
    await open(playLateGame({ diceMode: 'virtual' }), [1, 2, 2, 3, 4])
    await button(/^Lancer/).click()
    await button('Arrêter et marquer').click()
    await dismissDialogs()

    for (const name of [/^Reprendre/, /^Lancer/, 'Arrêter et marquer', 'Menu de la partie']) {
      await expectOnScreen(button(name))
    }
  })

  it('shows the winner banner and the corner menu when the game ends', async () => {
    await open(playLateGame())
    await page.locator('#turn-score').fill('20000')
    await button('Valider').click()
    await dismissDialogs()

    await expectOnScreen(page.locator('.winner-banner'))
    await expectOnScreen(button('Menu de la partie'))
  })
})

describe('collision', () => {
  it('asks for the confirmation on screen, next to the turn buttons', async () => {
    const game = new Game(['Alice', 'Bob'])
    for (let round = 0; round < 12; round += 1) {
      game.recordTurn(round === 0 ? 500 : 300)
      game.recordTurn(round === 0 ? 500 : 400)
    }
    await open(makeManualSavePayload(game.getSnapshot(), []))

    await page.locator('#turn-score').fill(String(game.players[1].score - game.players[0].score))
    await button('Valider').click()

    await expectOnScreen(button('Terminer'))
    await expectOnScreen(button('Valider'))
  })
})
