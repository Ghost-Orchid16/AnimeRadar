/*
  The site's side of the loading screen. The other one is in index.html, and has
  been on the screen since before this code arrived (see src/opening).
*/

const PATIENCE = 2000 // milliseconds the words and the picture wait for the moving scene

/** Resolves when the site comes into view, through a window that opens in about two seconds. */
export const inView = window.loading?.opening ?? Promise.resolve()

/** Resolves when nothing covers it any more. */
export const uncovered = window.loading?.gone ?? Promise.resolve()

let opening = false
inView.then(() => (opening = true))
uncovered.then(() => (opening = false))

/** Waits while that window opens, because heavy work would make it stutter. */
export const afterOpening = async () => {
  if (opening) await uncovered
}

/** Opens the loading screen once the first view is complete. The moving scene can come later, if it takes long. */
export async function showSite(picture: HTMLImageElement, scene?: Promise<void>) {
  await Promise.all([document.fonts.ready, picture.decode().catch(() => {})])
  await Promise.race([scene, new Promise((r) => window.setTimeout(r, PATIENCE))])
  window.loading?.open()
}
