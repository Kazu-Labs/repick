import type { Plugin } from 'vite'
import type { Page } from 'playwright-core'
import type { Config } from 'tailwindcss-v3'

export type Slot = { key: string; slot: string; classes: string }
export type RepickOptions = {
  /** Project-relative paths to the only source modules Repick may edit. */
  files: string[]
  name?: string
  route?: string
  fixture?: string
  /** CSS selector that appears once the page has settled. */
  ready?: string
  tsconfig?: string
  tailwind?: Partial<Config> | 'v4'
  mask?: string[]
  protect?: string[]
  /** Throw if the proposed page fails your interaction test. */
  check?: (page: Page) => Promise<void>
  /** A single run returns a map from slot key to proposed static classes. */
  generate?: (request: {
    brief: string
    slots: Slot[]
    index: number
  }) => Promise<Record<string, string>>
}
export default function repick(options: RepickOptions): Plugin
