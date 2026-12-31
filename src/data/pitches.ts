import { useEffect } from 'react'
import { createStore } from '../lib/store'

/*
  What each anime is about. All the descriptions together are bigger than everything
  else about them, so they are spread over many small files, by id, and each file is
  fetched when somebody wants to read one of its descriptions.
*/

const FILES = Object.values(import.meta.glob<string>('./pitches/*.json', { query: '?url', import: 'default', eager: true }))

const pitches = createStore<Record<number, Record<string, string> | 'failed'>>({})
const asked = new Set<number>()

async function load(n: number) {
  if (asked.has(n)) return
  asked.add(n)
  let file: Record<string, string> | 'failed'
  try {
    const res = await fetch(FILES[n])
    if (!res.ok) throw new Error(`The descriptions answered ${res.status}`)
    file = await res.json()
  } catch {
    asked.delete(n) // whoever needs them next asks again
    file = 'failed'
  }
  pitches.set({ ...pitches.get(), [n]: file })
}

/** The description of one anime, or undefined for the moment until it is here. */
export function usePitch(id?: number) {
  const n = id === undefined ? -1 : id % FILES.length
  const file = pitches.use()[n]
  useEffect(() => {
    if (n >= 0) void load(n)
  }, [n])
  if (file === 'failed') return 'The description couldn’t be loaded. Please check your connection and try again.'
  return file?.[id!]
}
