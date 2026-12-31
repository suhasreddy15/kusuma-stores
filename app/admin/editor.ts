import type { Store } from '@/lib/model'

export type Snapshot = {
  localPreview: boolean
  version: number
  content: Store
}
export type Change = (fn: (store: Store) => void) => void
type Editor = {
  saved: Snapshot | null
  current: Store | null
  past: Store[]
  future: Store[]
  field?: EventTarget | null
  timestamp?: number
}
type Action =
  | { type: 'reset'; snapshot: Snapshot }
  | {
      type: 'edit'
      apply: Parameters<Change>[0]
      field: EventTarget | null
      timestamp: number
    }
  | { type: 'restore'; content: Store }
  | { type: 'undo' | 'redo' }

export function start(saved: Snapshot | null): Editor {
  return { saved, current: saved?.content ?? null, past: [], future: [] }
}

export function editor(state: Editor, action: Action): Editor {
  if (action.type === 'reset') return start(action.snapshot)
  const { current, past, future, saved } = state
  if (!current) return state
  if (action.type === 'edit' || action.type === 'restore') {
    const next =
      action.type === 'restore' ? action.content : structuredClone(current)
    if (action.type === 'edit') action.apply(next)
    // Group continuous typing in a single field, never uploads or moves.
    const field = action.type === 'edit' ? action.field : null
    const timestamp = action.type === 'edit' ? action.timestamp : 0
    const typing =
      field &&
      field === state.field &&
      timestamp - (state.timestamp ?? 0) < 1000
    return {
      saved,
      current: next,
      past: typing ? past : [...past.slice(-29), current],
      future: [],
      field,
      timestamp,
    }
  }
  if (action.type === 'undo' && past.length)
    return {
      saved,
      current: past[past.length - 1],
      past: past.slice(0, -1),
      future: [current, ...future],
    }
  if (action.type === 'redo' && future.length)
    return {
      saved,
      current: future[0],
      past: [...past, current],
      future: future.slice(1),
    }
  return state
}
