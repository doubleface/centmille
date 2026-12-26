// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { App } from './App.jsx'

const LINE = 'Version du 26 décembre 2026 · b6f3380'

beforeEach(() => {
  document.head.innerHTML = '<meta name="app-version" content="2026-12-26 b6f3380">'
})
afterEach(() => {
  cleanup()
  document.head.innerHTML = ''
  window.localStorage.clear()
})

// Stated intent: the version is one line in one place, reachable from the home screen and during
// a game.
it('shows the version of the page in the rules, from the home screen and during a game', () => {
  render(<App />)
  fireEvent.click(screen.getByTestId('setup-open-rules'))
  expect(screen.getByText(LINE)).toBeTruthy()
  fireEvent.click(screen.getByTestId('rules-close'))
  expect(screen.queryByText(LINE)).toBeNull()

  fireEvent.click(screen.getByText('Commencer la partie'))
  fireEvent.click(screen.getByLabelText('Menu de la partie'))
  fireEvent.click(screen.getByTestId('menu-open-rules'))
  expect(screen.getByText(LINE)).toBeTruthy()
})
