import { useState } from 'react'
import { cardsOn, setMark, useLists, type Mark } from '../lib/lists'
import { openShow } from '../lib/panels'
import { markWithNote } from '../lib/toast'
import { Facts, Poster, TitleButton } from './ShowBits'

const TABS: { mark: Mark; name: string; empty: string }[] = [
  { mark: 'saved', name: 'To watch', empty: 'Nothing here yet. Press Save on any show and it’ll wait for you here.' },
  { mark: 'seen', name: 'Seen', empty: 'Mark the shows you’ve seen and we’ll stop suggesting them, and learn a little from them.' },
  { mark: 'no', name: 'Not for me', empty: 'Shows you turn down go here, so they don’t come back.' },
]

export function Watchlist() {
  const lists = useLists()
  const [tab, setTab] = useState<Mark>('saved')
  const current = TABS.find((t) => t.mark === tab)!
  const cards = cardsOn(lists, tab)

  return (
    <div className="watchlist">
      <h2 className="details__title">Your watchlist</h2>
      <div className="tabs" role="tablist" aria-label="Your lists">
        {TABS.map((t, i) => (
          <button
            key={t.mark}
            id={`tab-${t.mark}`}
            className="tab"
            type="button"
            role="tab"
            aria-selected={t.mark === tab}
            aria-controls="list"
            tabIndex={t.mark === tab ? 0 : -1}
            onClick={() => setTab(t.mark)}
            onKeyDown={(e) => {
              const by = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
              if (!by) return
              const next = TABS[(i + by + TABS.length) % TABS.length].mark
              setTab(next)
              document.getElementById(`tab-${next}`)?.focus()
            }}
          >
            {t.name} <span className="tab__count">{cardsOn(lists, t.mark).length}</span>
          </button>
        ))}
      </div>

      <div id="list" role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {cards.length === 0 ? (
          <p className="watchlist__empty">{current.empty}</p>
        ) : (
          <ul className="watchlist__items">
            {cards.map((c) => (
              <li key={c.id}>
                <Poster show={c} className="poster--tiny" />
                <div>
                  <h3>
                    <TitleButton show={c} onOpen={openShow} />
                  </h3>
                  <Facts show={c} />
                  <div className="watchlist__acts">
                    {tab === 'saved' && (
                      <button className="btn btn--text" type="button" onClick={() => markWithNote(c, 'seen')} aria-label={`Mark ${c.title} as seen`}>
                        Seen it
                      </button>
                    )}
                    {tab !== 'saved' && (
                      <button className="btn btn--text" type="button" onClick={() => setMark(c, 'saved')} aria-label={`Move ${c.title} to To watch`}>
                        Move to To watch
                      </button>
                    )}
                    <button className="btn btn--text" type="button" onClick={() => markWithNote(c, null)} aria-label={`Remove ${c.title}`}>
                      Remove
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className="watchlist__note">Your lists are kept in this browser and nowhere else.</p>
    </div>
  )
}
