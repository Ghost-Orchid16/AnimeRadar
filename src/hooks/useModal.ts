import { useLayoutEffect, type RefObject } from 'react'
import { lockScroll } from '../lib/scroll'

/** Opens a dialog over the page and holds the page still. The focus stays inside, and afterwards goes back to where it was. */
export function useModal(dialog: RefObject<HTMLDialogElement | null>) {
  useLayoutEffect(() => {
    const d = dialog.current!
    const back = document.activeElement
    d.showModal() // keeps focus inside, closes on Escape
    d.querySelector<HTMLElement>('.close')!.focus({ preventScroll: true }) // left alone, some browsers pick whatever scrolls
    const unlock = lockScroll()
    // With nothing to scroll in the dialog itself, the wheel would go on to the page behind it.
    const hold = (e: WheelEvent) => {
      const area = (e.target as Element).closest('[data-lenis-prevent]')
      if (!e.ctrlKey && !(area && area.scrollHeight > area.clientHeight)) e.preventDefault()
    }
    document.addEventListener('wheel', hold, { passive: false })
    return () => {
      document.removeEventListener('wheel', hold)
      d.close()
      unlock()
      if (back instanceof HTMLElement && back.isConnected) back.focus({ preventScroll: true })
    }
  }, [dialog])
}
