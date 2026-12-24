import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import gsap from 'gsap'
import { useGSAP } from '@gsap/react'
import seaTall from '../../src/assets/scene/sea-tall.webp'
import seaWide from '../../src/assets/scene/sea-wide.webp'
import { ArrowOutIcon, CloseIcon, EyeIcon, NextIcon, PlayIcon, PrevIcon, ShuffleIcon } from '../../src/components/Icons'
import { showById } from '../../src/data/catalogue'
import { moments } from '../../src/data/moments'
import { openShow } from '../../src/lib/panels'
import { prefersStill } from '../../src/lib/scroll'
import { clips, type Clip } from './clips'
import { ENDED, PLAYING, warmUp, youtube, type YouTubePlayer } from './youtube'

gsap.registerPlugin(useGSAP)

/** For the trial: one moment for each show that has a clip, and no spoiler where there is a choice. */
const reel = [...clips.keys()].map((id) => {
  const lines = moments.filter((m) => m.show === id)
  return lines.find((m) => !m.spoiler) ?? lines[0]
})

const SMALL_CORNER = 16
const UNDER_BAR = 88
const PATIENCE = 1600 // before YouTube's own player is shown as it is, so its play button is in reach

const SMALL = ['sddefault', 'hqdefault']
const picture = (clip: Clip, size: string) => `https://i.ytimg.com/vi/${clip.id}/${size}.jpg`

/** YouTube answers with a small grey picture, 120px wide, where it doesn't have the size asked for. */
function Still({ clip, sizes }: { clip: Clip; sizes: string[] }) {
  const [n, setN] = useState(0)
  const smaller = () => setN((at) => Math.min(at + 1, sizes.length - 1))
  return (
    <img
      key={sizes[n]}
      src={picture(clip, sizes[n])}
      style={clip.zoom ? { scale: clip.zoom } : undefined}
      alt=""
      onLoad={(e) => e.currentTarget.naturalWidth <= 120 && smaller()}
      onError={smaller}
    />
  )
}

export function ClipPlayer() {
  const root = useRef<HTMLElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const small = useRef<HTMLButtonElement>(null) // the screen under the quote
  const big = useRef<HTMLDivElement>(null) // the same screen once it has opened
  const mount = useRef<HTMLDivElement>(null)
  const closer = useRef<HTMLButtonElement>(null)
  const video = useRef<YouTubePlayer | null>(null)
  const wanted = useRef('') // the clip that should be playing
  const ready = useRef(false) // YouTube's player takes no orders before this
  const turn = useRef(0) // goes up with every clip, so an answer that comes too late is ignored
  const timer = useRef(0)
  const onEnd = useRef(() => {})

  const [index, setIndex] = useState(0)
  const [revealed, setRevealed] = useState(false)
  const [open, setOpen] = useState(false)
  const [screen, setScreen] = useState<'loading' | 'on' | 'failed'>('loading')

  const m = reel[index]
  const show = showById(m.show)!
  const clip = clips.get(m.show)!
  const hidden = Boolean(m.spoiler) && !revealed

  /** Hands a clip to YouTube, and builds its player the first time. */
  const start = async (at: number) => {
    const mine = ++turn.current
    const become = (state: 'on' | 'failed') => {
      if (mine === turn.current) setScreen((s) => (s === 'loading' ? state : s))
    }
    wanted.current = clips.get(reel[at].show)!.id
    setScreen('loading')

    if (ready.current) {
      video.current!.loadVideoById({ videoId: wanted.current })
      window.setTimeout(() => become('on'), PATIENCE)
      return
    }
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => become('failed'), 15000)
    if (video.current) return // still being built, and it asks for the wanted clip once it is ready
    try {
      const { Player } = await youtube()
      if (mine !== turn.current) return
      const videoId = wanted.current
      const place = document.createElement('div')
      mount.current!.replaceChildren(place)
      const player: YouTubePlayer = new Player(place, {
        host: 'https://www.youtube-nocookie.com',
        videoId,
        width: '100%',
        height: '100%',
        playerVars: { autoplay: 1, playsinline: 1, rel: 0, hl: 'en', origin: window.location.origin },
        events: {
          onReady: () => {
            if (video.current !== player) return // closed in the meantime
            window.clearTimeout(timer.current)
            ready.current = true
            if (wanted.current === videoId) player.playVideo()
            else player.loadVideoById({ videoId: wanted.current })
            // Some phones want a second tap, on YouTube's own button.
            window.setTimeout(() => setScreen((s) => (s === 'loading' ? 'on' : s)), PATIENCE)
          },
          onStateChange: ({ data }) => {
            if (video.current !== player) return
            if (data === PLAYING) setScreen('on')
            if (data === ENDED) onEnd.current()
          },
          onError: () => {
            if (video.current !== player) return
            window.clearTimeout(timer.current)
            setScreen('failed')
          },
        },
      })
      video.current = player
    } catch {
      window.clearTimeout(timer.current)
      become('failed')
    }
  }

  const stop = () => {
    turn.current++
    window.clearTimeout(timer.current)
    video.current?.destroy()
    video.current = null
    ready.current = false
  }

  const go = (next: number) => {
    const at = (next + reel.length) % reel.length
    setIndex(at)
    setRevealed(false)
    if (open) start(at)
  }
  const shuffle = () => {
    let n = index
    while (n === index) n = Math.floor(Math.random() * reel.length)
    go(n)
  }

  // One song leads to the next, as long as the player is in sight.
  useEffect(() => {
    onEnd.current = () => {
      const r = frame.current!.getBoundingClientRect()
      const seen = Math.min(r.bottom, window.innerHeight) - Math.max(r.top, 0)
      if (seen > r.height / 2) go(index + 1)
    }
  })

  useEffect(() => stop, [])

  // The pictures on either side are fetched early, so next and previous never show an empty screen.
  useEffect(() => {
    for (const at of [index + 1, index - 1 + reel.length]) {
      new Image().src = picture(clips.get(reel[at % reel.length].show)!, SMALL[0])
    }
  }, [index])

  /** The small screen grows until it fills the frame, and YouTube fades in on it. */
  const play = () => {
    const box = frame.current!
    const was = box.getBoundingClientRect()
    const from = small.current!.getBoundingClientRect()
    flushSync(() => setOpen(true))
    start(index)
    const height = box.offsetHeight
    if (!prefersStill()) {
      const scale = from.width / was.width
      gsap.fromTo(
        big.current,
        { x: from.left - was.left, y: from.top - was.top, scale, borderRadius: SMALL_CORNER / scale },
        { x: 0, y: 0, scale: 1, borderRadius: 18, duration: 0.85, ease: 'expo.inOut', clearProps: 'all' },
      )
      gsap.fromTo(box, { height: was.height }, { height, duration: 0.85, ease: 'expo.inOut', clearProps: 'height' })
    }
    // The whole picture has to be in view, just under the bar on top.
    if (was.top < UNDER_BAR || was.top + height > window.innerHeight - 24) {
      window.scrollTo({ top: window.scrollY + was.top - UNDER_BAR, behavior: prefersStill() ? 'auto' : 'smooth' })
    }
    closer.current?.focus({ preventScroll: true })
  }

  const close = () => {
    stop()
    const box = frame.current!
    const was = box.offsetHeight
    flushSync(() => {
      setOpen(false)
      setScreen('loading')
    })
    if (!prefersStill()) {
      const now = box.getBoundingClientRect()
      const to = small.current!.getBoundingClientRect()
      const scale = to.width / now.width
      gsap.set(small.current, { opacity: 0 })
      gsap.fromTo(
        big.current,
        { x: 0, y: 0, scale: 1, borderRadius: 18, visibility: 'visible' },
        {
          x: to.left - now.left,
          y: to.top - now.top,
          scale,
          borderRadius: SMALL_CORNER / scale,
          duration: 0.75,
          ease: 'expo.inOut',
          clearProps: 'all',
          onComplete: () => {
            gsap.set(small.current, { clearProps: 'opacity' })
          },
        },
      )
      gsap.fromTo(box, { height: was }, { height: now.height, duration: 0.75, ease: 'expo.inOut', clearProps: 'height' })
    }
    small.current?.focus({ preventScroll: true })
  }

  // Each new moment arrives the same way.
  useGSAP(
    () => {
      if (prefersStill()) return
      gsap.fromTo(
        '.player__swap',
        { y: 14, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.7, ease: 'expo.out', stagger: 0.05, clearProps: 'transform,opacity' },
      )
    },
    { scope: root, dependencies: [index] },
  )

  const who = hidden ? (
    <>
      A spoiler for <cite>{show.title}</cite>
    </>
  ) : (
    <>
      {m.who} in <cite>{show.title}</cite>
      {show.title.endsWith('.') ? '' : '.'} {m.where}.
    </>
  )
  const steps = (
    <>
      <button className="player__btn is-shuffle" type="button" onClick={shuffle} aria-label="Shuffle moments">
        <ShuffleIcon />
      </button>
      <button className="player__btn is-prev" type="button" onClick={() => go(index - 1)} aria-label="Previous moment">
        <PrevIcon />
      </button>
      <button className="player__btn is-next" type="button" onClick={() => go(index + 1)} aria-label="Next moment">
        <NextIcon />
      </button>
      <span className="player__count">
        {index + 1} / {reel.length}
      </span>
    </>
  )

  return (
    <section className="moments" id="moments" ref={root} aria-labelledby="moments-title">
      <div className="section-head">
        <h2 className="section-title" id="moments-title">
          A moment worth the whole season
        </h2>
        <p className="section-note">
          Lines people still quote, each with the show’s song. Press play and the clip opens right here, from YouTube.
        </p>
      </div>

      <figure className={`player${open ? ' is-open' : ''}${hidden ? ' is-spoiler' : ''}`}>
        <div className="player__frame" ref={frame}>
          <picture>
            <source media="(max-width: 720px)" srcSet={seaTall} />
            <img className="player__art" src={seaWide} alt="" width={2000} height={1100} decoding="async" />
          </picture>

          <div className="player__ui" inert={open}>
            <blockquote className={`player__quote player__swap${m.quote.length > 80 ? ' is-long' : ''}`} aria-hidden={hidden}>
              <p>{m.quote}</p>
            </blockquote>
            <figcaption className="player__who player__swap">{who}</figcaption>

            <div className="player__deck">
              {steps}
              <button
                className="screen"
                type="button"
                ref={small}
                onClick={play}
                onPointerEnter={warmUp}
                onFocus={warmUp}
                aria-label={`Play “${clip.song}” by ${clip.by}, from YouTube`}
              >
                <Still key={clip.id} clip={clip} sizes={SMALL} />
                <span className="player__play">
                  <PlayIcon />
                </span>
                <span className="screen__song">
                  <b>{clip.song}</b>
                  {clip.by}
                </span>
              </button>
            </div>

            {hidden && (
              <button className="btn btn--pink player__reveal" type="button" onClick={() => setRevealed(true)}>
                <EyeIcon />
                Show the spoiler
              </button>
            )}
          </div>

          <div className={`player__big is-${screen}`} ref={big}>
            <Still key={clip.id} clip={clip} sizes={SMALL} />
            {open && <Still key={`${clip.id} large`} clip={clip} sizes={['maxresdefault', ...SMALL]} />}
            <div className="player__mount" ref={mount} />
            {open && screen === 'failed' && (
              <div className="player__sorry" role="status">
                <p>YouTube won’t play this one here.</p>
                <a className="btn btn--white" href={`https://www.youtube.com/watch?v=${clip.id}`} target="_blank" rel="noreferrer">
                  Watch it on YouTube
                  <ArrowOutIcon />
                </a>
                <button className="btn btn--ghost" type="button" onClick={() => go(index + 1)}>
                  Play the next one
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="player__now" inert={!open}>
          <div>
            <div className="player__line">
              <div className="player__steps">
                {steps}
                <button className="btn btn--line" type="button" ref={closer} onClick={close}>
                  <CloseIcon />
                  Back to the quote
                </button>
              </div>
              <div className="player__said">
                {hidden ? (
                  <button className="btn btn--text" type="button" onClick={() => setRevealed(true)}>
                    <EyeIcon />
                    Show the spoiler
                  </button>
                ) : (
                  <p className="player__swap">{m.quote}</p>
                )}
                <p className="player__by player__swap">{who}</p>
              </div>
            </div>
          </div>
        </div>

        <div className="player__below">
          <p className="player__context player__swap" aria-hidden={hidden}>
            {m.context}
          </p>
          <div className="player__links">
            <button className="btn btn--text" type="button" onClick={() => openShow(show)}>
              Open {show.title}
            </button>
            <a
              className="link"
              href={`https://www.youtube.com/results?search_query=${encodeURIComponent(m.search)}`}
              target="_blank"
              rel="noreferrer"
            >
              Find the scene on YouTube
              <ArrowOutIcon />
            </a>
          </div>
        </div>
      </figure>
    </section>
  )
}
