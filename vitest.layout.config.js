import { defineConfig } from 'vitest/config'

// Tests de mise en page dans un vrai navigateur (Google Chrome installé) : jsdom ne mesure rien.
export default defineConfig({
  test: {
    include: ['e2e/**/*.e2e.js'],
    testTimeout: 30000,
    hookTimeout: 60000,
  },
})
