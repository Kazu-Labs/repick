import type { Item } from './Frame'
export type NodeInfo = {
  key: string
  tag: string
  line: number
  classes: string | null
  component: string
  file: string
  slot: string | null
}
export type Version = {
  id: number
  width: number
  created: string | number
  name: string
  pin: number
  branch: string
}
export type State = {
  versions: Version[]
  current: NodeInfo[]
  same: boolean
  journal: null | { id: number; status: string; changed?: string[] }
  recording: number
  notice: string
  branch: string
}
export type Detail = { items: Item[]; nodes: NodeInfo[] }
export type Snapshot = { width: number; image: string; before: string; items: Item[] }
export type Preview = Snapshot & {
  plan: string
  patch: string
  frames: Snapshot[]
  checks: { types: boolean; interaction: boolean }
  changes: {
    key: string
    kind?: string
    slot: string
    file: string
    line: number
    id: number
    before: string
    after: string
    count: number
  }[]
}
export type Session = {
  web?: string
  framework?: string
  token: string
  root: string
  sizes: number[][]
  name: string
  route: string
  files: string[]
  demo: boolean
  agent: boolean
}
export const version = (id: number) => 'V' + String(id).padStart(2, '0')
export const time = (v: Version) =>
  typeof v.created === 'number'
    ? new Date(v.created).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
    : v.created
export const image = (v: Version) => '/__rewind/image?id=' + v.id + '&width=' + v.width
export const session: Promise<Session> = fetch('/__rewind/session', {
  headers: { 'X-Rewind': 'viewer' },
})
  .then((r) => r.json())
  .then((value) => {
    if (!value.token) throw Error('Repick requires a local session.')
    return value
  })
export async function request(action: string, data: object) {
  const res = await fetch('/__rewind/' + action, {
    method: 'POST',
    headers: { 'X-Rewind': (await session).token },
    body: JSON.stringify(data),
  })
  const result = await res.json()
  if (!res.ok) throw Error(result.error)
  return result
}
export function download(name: string, content: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([content], { type: 'text/plain' }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
export function checks(p: Preview) {
  return [
    p.checks.types ? 'Types passed' : 'Types unverified',
    p.checks.interaction ? 'Interaction passed' : 'Interaction unverified',
  ].join(' · ')
}
export const verified = (p: Preview) => p.checks.types && p.checks.interaction
