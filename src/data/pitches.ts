import { useEffect } from 'react'
import { createStore } from '../lib/store'
import address from './pitches.json?url'

/*
  What each show is about. All the descriptions together are bigger than the rest of
  the catalogue, so the page doesn't wait for them: they come by themselves right after it.
*/

const pitches = createStore<Record<string, string> | 'waiting' | 'failed'>('waiting')
let asked = false

async function load() {
  if (asked) return
  asked = true
  try {
    const res = await fetch(address, { priority: 'low' })
    if (!res.ok) throw new Error(`The descriptions answered ${res.status}`)
    pitches.set(await res.json())
  } catch {
    asked = false // whoever needs them next asks again
    pitches.set('failed')
  }
}

window.addEventListener('load', load)

/** The description of one show, or undefined for the moment until they are all here. */
export function usePitch(id?: number) {
  const all = pitches.use()
  useEffect(() => void load(), [])
  if (all === 'failed') return 'The description couldn’t be loaded. Please check your connection and try again.'
  return all === 'waiting' || !id ? undefined : all[id]
}
