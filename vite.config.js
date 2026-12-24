import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import repick from './plugin/index.mjs'
export default defineConfig({
  plugins: [
    repick({
      name: 'Roam',
      demo: true,
      async check(page) {
        await page.locator('[data-rewind-id="Add stop"]').click()
        await page.getByLabel('Place', { exact: true }).fill('Restore check')
        await page.getByRole('button', { name: 'Save stop', exact: true }).click()
        if (
          (await page.locator('article').count()) !== 11 ||
          (await page.getByText('Restore check', { exact: true }).count()) !== 1
        )
          throw Error('Interaction failed. Expected one saved stop.')
      },
    }),
    react(),
  ],
  optimizeDeps: { include: ['react', 'react/jsx-runtime', 'react-dom/client', 'lucide-react'] },
  server: {
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/plugin/**', '**/tests/**'] },
  },
})
