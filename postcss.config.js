import tailwindcss from 'tailwindcss'
import { fileURLToPath } from 'node:url'
export default {
  plugins: [tailwindcss({ content: [fileURLToPath(new URL('./trip/*.tsx', import.meta.url))] })],
}
