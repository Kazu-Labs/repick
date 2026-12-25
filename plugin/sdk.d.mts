export type Span = { name: string; start: number; end: number }
export type Edit = Omit<Span, 'name'> & { label: string; value: string }
export function registerAdapter(
  extension: string,
  reader: (text: string, filename: string) => Iterable<Span>,
): () => void
export function segments(name: string, current: { text: string }, saved: { text: string }): Edit[]
export function startDashboard(folder?: string): Promise<import('node:http').Server>
