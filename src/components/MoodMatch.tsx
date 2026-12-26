import { useEffect, useRef, type CSSProperties, type MouseEventHandler } from 'react'
import { STEPS, type Option, type Step } from '../data/steps'
import { goTo } from '../lib/scroll'
import type { Answers } from '../lib/match'
import { SparkIcon } from './Icons'

type Props = {
  step: number
  answers: Answers
  onStep: (n: number) => void
  onAnswer: (a: Answers) => void
  onDone: (a: Answers) => void
  onRestart: () => void
  onSurprise: MouseEventHandler
}

const picked = (a: Answers, s: Step): (string | number)[] => {
  const v = a[s.key]
  return Array.isArray(v) ? v : v === null ? [] : [v]
}

/** Six quick questions at dusk. Every one can be skipped. */
export function MoodMatch({ step, answers, onStep, onAnswer, onDone, onRestart, onSurprise }: Props) {
  const title = useRef<HTMLHeadingElement>(null)
  const moved = useRef(false)
  const leaving = useRef(0)

  // Each new question takes the focus, so keyboards and screen readers follow along.
  useEffect(() => {
    if (moved.current) title.current?.focus({ preventScroll: true })
    moved.current = true
    return () => window.clearTimeout(leaving.current)
  }, [step])

  if (step >= STEPS.length) {
    return (
      <div className="tonight">
        <div className="tonight__step" key="done">
          <h2 className="tonight__title" ref={title} tabIndex={-1}>
            That’s all we need.
          </h2>
          <p className="tonight__hint">Your matches are waiting just below.</p>
        </div>
        <div className="tonight__nav">
          <button className="btn btn--white" type="button" onClick={() => goTo('matches')}>
            See my matches
          </button>
          <button className="btn btn--ghost" type="button" onClick={() => onStep(0)}>
            Change my answers
          </button>
          <button className="btn btn--text" type="button" onClick={onRestart}>
            Start over
          </button>
        </div>
      </div>
    )
  }

  const s = STEPS[step]
  const chosen = picked(answers, s)
  const last = step === STEPS.length - 1
  const next = (a: Answers) => (last ? onDone(a) : onStep(step + 1))

  const choose = (o: Option) => {
    window.clearTimeout(leaving.current)
    if (s.max === 1) {
      const a = { ...answers, [s.key]: o.value }
      onAnswer(a)
      leaving.current = window.setTimeout(() => next(a), 280) // long enough to see it was taken
      return
    }
    const now = chosen.includes(o.value) ? chosen.filter((v) => v !== o.value) : [...chosen, o.value].slice(-s.max)
    onAnswer({ ...answers, [s.key]: now })
  }

  const skip = () => {
    const a = { ...answers, [s.key]: s.max === 1 ? null : [] }
    onAnswer(a)
    next(a)
  }

  return (
    <div className="tonight">
      <div className="tonight__progress" style={{ '--value': (step + 1) / STEPS.length } as CSSProperties}>
        <p>
          Question {step + 1} of {STEPS.length}
        </p>
        <div className="meter__track" aria-hidden="true">
          <span className="meter__fill" />
          <span className="meter__dot" />
        </div>
      </div>

      <div className="tonight__step" key={step}>
        <h2 className="tonight__title" id="question" ref={title} tabIndex={-1}>
          {s.title}
        </h2>
        {s.hint && <p className="tonight__hint">{s.hint}</p>}
        <ul className={s.max === 1 ? 'choices' : 'tonight__moods'} aria-labelledby="question">
          {s.options.map((o) => (
            <li key={o.value}>
              <button
                className={s.max === 1 ? 'choice' : `mood${o.colour ? '' : ' mood--plain'}`}
                type="button"
                aria-pressed={chosen.includes(o.value)}
                style={o.colour ? ({ '--mood': o.colour } as CSSProperties) : undefined}
                onClick={() => choose(o)}
              >
                {s.max === 1 ? (
                  <>
                    <strong>{o.label}</strong>
                    {o.note && <span>{o.note}</span>}
                  </>
                ) : (
                  o.label
                )}
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div className="tonight__nav">
        {chosen.length > 0 ? (
          <button className="btn btn--white" type="button" onClick={() => next(answers)}>
            {last ? 'See my matches' : 'Next'}
          </button>
        ) : (
          <button className="btn btn--ghost" type="button" onClick={skip}>
            Skip this one
          </button>
        )}
        {step > 0 && (
          <button className="btn btn--text" type="button" onClick={() => onStep(step - 1)}>
            Back
          </button>
        )}
        <button className="btn btn--text tonight__surprise" type="button" onClick={onSurprise}>
          <SparkIcon />
          Surprise me
        </button>
      </div>
    </div>
  )
}
