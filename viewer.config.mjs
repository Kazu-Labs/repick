import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
export default defineConfig({
  base: '/__repick/',
  plugins: [react()],
  build: { outDir: 'ui', rollupOptions: { input: ['viewer/index.html', 'viewer/code.html'] } },
})
