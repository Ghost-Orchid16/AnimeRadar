/*
  Sample content for the design mockup. Every poster URL here was opened
  and checked by eye against its title. Scores are left out until the
  Jikan build step can supply them.
*/

const MAL = (path: string) => `https://cdn.myanimelist.net/images/anime/${path}.jpg`

export const MOODS = [
  { name: 'Hype', colour: '#ff8f6b' },
  { name: 'Cozy', colour: '#ffd28a' },
  { name: 'Emotional', colour: '#ffb3c7' },
  { name: 'Dark', colour: '#b3a5d6' },
  { name: 'Funny', colour: '#ffe58f' },
  { name: 'Mind-bending', colour: '#7fd6ca' },
  { name: 'Romantic', colour: '#ff9fb2' },
  { name: 'Epic', colour: '#8fc2ff' },
  { name: 'Chill', colour: '#a9e6a2' },
] as const

export type MoodName = (typeof MOODS)[number]['name']

export const moodColour = (name: MoodName) => MOODS.find((m) => m.name === name)!.colour

export type Show = {
  title: string
  poster: string
  year: number
  episodes: number | null
  studio: string
  moods: MoodName[]
}

export const steinsGate: Show = {
  title: 'Steins;Gate',
  poster: MAL('1935/127974'),
  year: 2011,
  episodes: 24,
  studio: 'White Fox',
  moods: ['Mind-bending', 'Emotional', 'Dark'],
}

export const featured = {
  show: steinsGate,
  match: 92,
  pitch:
    'A self-styled mad scientist turns a microwave into a way to text the past, and every message he sends costs more than he planned.',
  why: 'You asked for mind-bending and said a slow start is fine. The first half is a hangout; the second half pays every scene of it back.',
}

export const alsoGood: { show: Show; match: number; why: string }[] = [
  {
    show: { title: 'Erased', poster: MAL('10/77957'), year: 2016, episodes: 12, studio: 'A-1 Pictures', moods: ['Mind-bending', 'Emotional'] },
    match: 87,
    why: 'A mystery with a clock on it, and a warmer heart than you would expect.',
  },
  {
    show: { title: 'Made in Abyss', poster: MAL('6/86733'), year: 2017, episodes: 13, studio: 'Kinema Citrus', moods: ['Dark', 'Epic'] },
    match: 81,
    why: 'Storybook art over something much darker. Go in knowing that.',
  },
  {
    show: { title: 'Death Note', poster: MAL('9/9453'), year: 2006, episodes: 37, studio: 'Madhouse', moods: ['Dark', 'Mind-bending', 'Hype'] },
    match: 78,
    why: 'Two geniuses, one notebook, and a game of cat and mouse that never lets up.',
  },
]

export const seedShow: Show = {
  title: "Frieren: Beyond Journey's End",
  poster: MAL('1015/138006'),
  year: 2023,
  episodes: 28,
  studio: 'Madhouse',
  moods: ['Emotional', 'Chill'],
}

export const neighbours: { show: Show; shared: string[] }[] = [
  {
    show: { title: 'Mushishi', poster: MAL('2/73862'), year: 2005, episodes: 26, studio: 'Artland', moods: ['Chill'] },
    shared: ['Wandering, one stop at a time', 'Quiet and a little sad'],
  },
  {
    show: { title: 'Violet Evergarden', poster: MAL('1795/95088'), year: 2018, episodes: 13, studio: 'Kyoto Animation', moods: ['Emotional'] },
    shared: ['Grief, understood slowly', 'Gentle pacing'],
  },
  {
    show: { title: 'Laid-Back Camp', poster: MAL('4/89877'), year: 2018, episodes: 12, studio: 'C-Station', moods: ['Cozy', 'Chill'] },
    shared: ['Long trips through landscapes', 'Calm, low stakes'],
  },
]

export type Moment = {
  quote: string
  who: string
  show: string
  where: string
  context: string
  spoiler: boolean
  search: string
}

// Episode numbers appear only where they are certain.
export const moments: Moment[] = [
  {
    quote: 'El Psy Kongroo.',
    who: 'Rintaro Okabe',
    show: 'Steins;Gate',
    where: 'episode 1',
    context: 'Okabe signs off a phone call to nobody, the way he always does.',
    spoiler: false,
    search: 'Steins;Gate El Psy Kongroo',
  },
  {
    quote: "I'll take a potato chip… and eat it!",
    who: 'Light Yagami',
    show: 'Death Note',
    where: 'episode 8',
    context: 'Watched by hidden cameras, Light keeps killing without looking up from his studying. The chip bag hides more than chips.',
    spoiler: false,
    search: 'Death Note potato chip scene',
  },
  {
    quote: 'See you, space cowboy…',
    who: 'The closing card',
    show: 'Cowboy Bebop',
    where: 'most episodes',
    context: 'The line that sends you off at the end of most episodes, right before the credits.',
    spoiler: false,
    search: 'Cowboy Bebop see you space cowboy',
  },
  {
    quote: 'Lee, take them off!',
    who: 'Might Guy',
    show: 'Naruto',
    where: 'the Chunin Exam prelims',
    context: 'Rock Lee drops his training weights mid-fight, and the floor cracks where they land.',
    spoiler: true,
    search: 'Naruto Rock Lee drops weights',
  },
]
