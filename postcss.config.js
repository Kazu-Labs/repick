import tailwindcss from 'tailwindcss-v3'
import { fileURLToPath } from 'node:url'
export default {
  plugins: [tailwindcss({ content: [fileURLToPath(new URL('./trip/*.tsx', import.meta.url))] })],
}
