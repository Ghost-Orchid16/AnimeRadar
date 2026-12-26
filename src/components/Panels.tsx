import { usePopOut } from '../hooks/usePopOut'
import { closePanel, usePanels } from '../lib/panels'
import { Panel } from './Panel'
import { Popup } from './Popup'
import { ShowDetails } from './ShowDetails'
import { Toast } from './Toast'
import { Watchlist } from './Watchlist'

/** Everything that opens over the page. A show opened from the watchlist sits on top of it. */
export function Panels() {
  const panels = usePanels()
  usePopOut(panels.length)
  return (
    <>
      {panels.map((p, i) => {
        const note = i === panels.length - 1 && <Toast />
        return p.kind === 'watchlist' ? (
          <Panel key={i} label="Your watchlist" onClose={closePanel}>
            <Watchlist />
            {note}
          </Panel>
        ) : (
          <Popup key={i} show={p.card.id} label={p.card.title} from={p.from} turned={p.turned} onClose={closePanel} note={note}>
            <ShowDetails key={p.card.id} card={p.card} surprise={p.surprise} />
          </Popup>
        )
      })}
      {panels.length === 0 && <Toast />}
    </>
  )
}
