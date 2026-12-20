import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'test/browser',
  workers: 1,
  use: { baseURL: 'http://127.0.0.1:4173/norsk-flashcard/', colorScheme: 'light', reducedMotion: 'reduce' },
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1',
    url: 'http://127.0.0.1:4173/norsk-flashcard/',
    reuseExistingServer: false
  },
  projects: [
    { name: 'desktop', testIgnore: '**/touch.spec.js', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', testIgnore: '**/touch.spec.js', use: { ...devices['iPhone 15'] } },
    { name: 'touch', testMatch: '**/touch.spec.js', use: { ...devices['Pixel 7'] } }
  ]
});
