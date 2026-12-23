import { closePanel, usePanels } from '../lib/panels'
import { Panel } from './Panel'
import { ShowDetails } from './ShowDetails'
import { Toast } from './Toast'
import { Watchlist } from './Watchlist'

/** Everything that slides in over the page. A show opened from the watchlist sits on top of it. */
export function Panels() {
  const panels = usePanels()
  return (
    <>
      {panels.map((p, i) => {
        const top = i === panels.length - 1
        return (
          <Panel key={i} label={p.kind === 'watchlist' ? 'Your watchlist' : p.card.title} onClose={closePanel}>
            {p.kind === 'watchlist' ? <Watchlist /> : <ShowDetails key={p.card.id} card={p.card} surprise={p.surprise} />}
            {top && <Toast />}
          </Panel>
        )
      })}
      {panels.length === 0 && <Toast />}
    </>
  )
}
