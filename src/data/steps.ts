import { MOODS, cap, listOf } from './catalogue'
import type { Answers } from '../lib/match'

export type Option = { value: string | number; label: string; note?: string; colour?: string }
export type Step = {
  key: keyof Answers
  title: string
  hint?: string
  /** How many can be picked. One moves straight on to the next question. */
  max: number
  options: Option[]
}

const GENRES = [
  'Action', 'Adventure', 'Comedy', 'Drama', 'Fantasy', 'Historical', 'Horror', 'Music',
  'Mystery', 'Romance', 'Sci-Fi', 'Slice of Life', 'Sports', 'Supernatural', 'Suspense',
]

export const STEPS: Step[] = [
  {
    key: 'moods',
    title: 'The sky’s turning pink. What are you in the mood for?',
    hint: 'Pick up to three.',
    max: 3,
    options: MOODS.map((m) => ({ value: m.name, label: cap(m.name), colour: m.colour })),
  },
  {
    key: 'genres',
    title: 'Any kind of story in mind?',
    hint: 'Pick up to three.',
    max: 3,
    options: GENRES.map((g) => ({ value: g, label: g === 'Slice of Life' ? 'Slice of life' : g })),
  },
  {
    key: 'length',
    title: 'How much time have you got?',
    max: 1,
    options: [
      { value: 'evening', label: 'One evening', note: 'A film, or something as short' },
      { value: 'weekend', label: 'A weekend', note: 'Up to 14 episodes' },
      { value: 'weeks', label: 'A few weeks', note: '15 to 30 episodes' },
      { value: 'long', label: 'As long as it takes', note: 'More than 30 episodes' },
    ],
  },
  {
    key: 'experience',
    title: 'How much anime have you seen?',
    max: 1,
    options: [
      { value: 'first', label: 'Hardly any', note: 'We’ll keep to easy places to start' },
      { value: 'some', label: 'A fair few', note: 'The big names, at least' },
      { value: 'lots', label: 'More than I’d admit', note: 'We’ll dig a little deeper' },
    ],
  },
  {
    key: 'era',
    title: 'An old favourite, or something recent?',
    max: 1,
    options: [
      { value: 'classic', label: 'Before 2000', note: 'Akira, Sailor Moon, Cowboy Bebop' },
      { value: '2000s', label: 'The 2000s', note: 'Death Note, Spirited Away, Mushishi' },
      { value: '2010s', label: 'The 2010s', note: 'Attack on Titan, Your Name., Haikyu!!' },
      { value: '2020s', label: '2020 and later', note: 'Frieren, Jujutsu Kaisen, Spy x Family' },
    ],
  },
  {
    key: 'dark',
    title: 'And how dark can it get?',
    max: 1,
    options: [
      { value: 1, label: 'Keep it light', note: 'Nothing that keeps you up at night' },
      { value: 2, label: 'A few heavy moments', note: 'As long as it’s worth it' },
      { value: 3, label: 'As dark as it likes', note: 'Violence, despair, the lot' },
    ],
  },
]

/** The answers as short phrases, for the line above the matches. */
export function summary(a: Answers): string[] {
  const label = (key: Step['key'], value: string | number | null) =>
    STEPS.find((s) => s.key === key)!.options.find((o) => o.value === value)?.label
  return [
    a.moods.length ? cap(listOf(a.moods)) : null,
    a.genres.length ? listOf(a.genres.map((g) => label('genres', g)!)) : null,
    label('length', a.length),
    label('era', a.era),
    a.experience && { first: 'New to anime', some: 'Seen a fair few', lots: 'Seen plenty' }[a.experience],
    label('dark', a.dark),
  ].filter((x): x is string => Boolean(x))
}
