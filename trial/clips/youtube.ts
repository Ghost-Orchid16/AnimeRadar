/* YouTube's own player. Nothing of it is fetched before somebody presses play. */

export type YouTubePlayer = {
  loadVideoById: (video: { videoId: string }) => void
  playVideo: () => void
  destroy: () => void
}

type Options = {
  host: string
  videoId: string
  width: string
  height: string
  playerVars: Record<string, string | number>
  events: {
    onReady: (e: { target: YouTubePlayer }) => void
    onStateChange: (e: { data: number }) => void
    onError: (e: { data: number }) => void
  }
}

type Api = { Player: new (el: HTMLElement, options: Options) => YouTubePlayer }

declare global {
  interface Window {
    YT?: Partial<Api>
    onYouTubeIframeAPIReady?: () => void
  }
}

export const ENDED = 0
export const PLAYING = 1

let api: Promise<Api> | undefined

export function youtube(): Promise<Api> {
  api ??= new Promise((resolve, reject) => {
    if (window.YT?.Player) return resolve(window.YT as Api)
    window.onYouTubeIframeAPIReady = () => resolve(window.YT as Api)
    const script = document.createElement('script')
    script.src = 'https://www.youtube.com/iframe_api'
    script.onerror = () => {
      api = undefined // the next press tries again
      script.remove()
      reject(new Error('YouTube could not be reached'))
    }
    document.head.append(script)
  })
  return api
}

/** Opens the connections as soon as a pointer nears the button, so the clip starts sooner. */
let warm = false
export function warmUp() {
  if (warm) return
  warm = true
  for (const href of ['https://www.youtube.com', 'https://www.youtube-nocookie.com']) {
    const link = document.createElement('link')
    link.rel = 'preconnect'
    link.href = href
    document.head.append(link)
  }
}
