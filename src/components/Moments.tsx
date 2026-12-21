import { useRef, useState } from 'react'
import gsap from 'gsap'
import { useGSAP } from '@gsap/react'

type Moment = {
  quote: string
  speaker: string
  show: string
  where: string
  context: string
  spoiler: boolean
  search: string
}

// Mockup sample. Episode numbers appear only where they're certain.
const moments: Moment[] = [
  {
    quote: 'El Psy Kongroo.',
    speaker: 'Rintaro Okabe',
    show: 'Steins;Gate',
    where: 'episode 1',
    context: 'Okabe signs off a phone call to nobody, the way he always does.',
    spoiler: false,
    search: 'Steins;Gate El Psy Kongroo',
  },
  {
    quote: "I'll take a potato chip… and eat it!",
    speaker: 'Light Yagami',
    show: 'Death Note',
    where: 'episode 8',
    context:
      'Under hidden cameras, Light kills a criminal without looking up from his homework, a chip bag doing the hiding.',
    spoiler: false,
    search: 'Death Note potato chip scene',
  },
  {
    quote: 'Lee, take them off!',
    speaker: 'Might Guy',
    show: 'Naruto',
    where: 'Chunin Exam prelims',
    context: 'Rock Lee drops his training weights mid-fight, and the floor cracks where they land.',
    spoiler: true,
    search: 'Naruto Rock Lee drops weights',
  },
]

export function Moments() {
  const root = useRef<HTMLElement>(null)
  const [index, setIndex] = useState(0)
  const [revealed, setRevealed] = useState(false)
  const m = moments[index]

  const { contextSafe } = useGSAP({ scope: root })

  const shuffle = contextSafe(() => {
    const next = (index + 1 + Math.floor(Math.random() * (moments.length - 1))) % moments.length
    gsap.to('.moment__quote > span, .moment__meta', {
      yPercent: -100,
      opacity: 0,
      duration: 0.35,
      ease: 'power2.in',
      stagger: 0.04,
      onComplete: () => {
        setIndex(next)
        setRevealed(false)
        requestAnimationFrame(() =>
          gsap.fromTo(
            '.moment__quote > span, .moment__meta',
            { yPercent: 100, opacity: 0 },
            { yPercent: 0, opacity: 1, duration: 0.7, ease: 'expo.out', stagger: 0.05 },
          ),
        )
      },
    })
  })

  const hidden = m.spoiler && !revealed

  return (
    <section className="moment" id="moments" ref={root} aria-labelledby="moment-title">
      <div className="moment__head">
        <h2 className="section-title" id="moment-title">
          A moment worth the whole season
        </h2>
        <button className="btn btn--line" onClick={shuffle}>
          Shuffle
        </button>
      </div>

      <figure className={`moment__panel${hidden ? ' is-spoiler' : ''}`} aria-live="polite">
        <blockquote className="moment__quote">
          <span>{m.quote}</span>
        </blockquote>
        <figcaption className="moment__meta">
          <span className="moment__who">
            {m.speaker} in {m.show}, {m.where}
          </span>
          <span className="moment__context">{m.context}</span>
        </figcaption>
        {hidden && (
          <button className="btn btn--sun moment__reveal" onClick={() => setRevealed(true)}>
            Contains a spoiler. Show it
          </button>
        )}
      </figure>

      <div className="moment__links">
        <a className="link" href={`#${m.show}`}>
          Open {m.show}
        </a>
        <a
          className="link"
          href={`https://www.youtube.com/results?search_query=${encodeURIComponent(m.search)}`}
          target="_blank"
          rel="noreferrer"
        >
          Find the scene on YouTube
        </a>
      </div>
    </section>
  )
}
