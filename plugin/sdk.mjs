export { registerAdapter } from './adapters.mjs'
export { segments } from './segments.mjs'
import { dashboard } from './code-server.mjs'
import { history } from './history.mjs'
export async function startDashboard(folder = process.cwd()) {
  const h = history(folder)
  try {
    return await dashboard(h)
  } catch (error) {
    h.close()
    throw error
  }
}
