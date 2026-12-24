/*
  One video with the show's song for each show, uploaded by the studio, the label or the show's own
  licensee, and allowed to play on other sites. Checked with YouTube on 24 December 2026.
  Keys are the MyAnimeList ids used in the catalogue; the order is the order of the trial.
*/
export type Clip = {
  id: string
  song: string
  by: string
  /** Films carry black bars in their preview picture; this much larger, they fall outside. */
  zoom?: number
}

export const clips = new Map<number, Clip>([
  [31964, { id: 'iQGAPewPH1s', song: 'Peace Sign', by: 'Kenshi Yonezu' }], // TOHO animation
  [50265, { id: 'U_rWZK_8vUY', song: 'Mixed Nuts', by: 'Official HIGE DANdism' }], // TOHO animation
  [32281, { id: 'a2GujJZfXpg', song: 'Sparkle', by: 'RADWIMPS', zoom: 1.5 }], // RADWIMPS
  [52991, { id: 'QoGM9hCxr4k', song: 'The Brave', by: 'YOASOBI' }], // TOHO animation
  [21, { id: 'YoeP9w5UIlg', song: 'We Are!', by: 'Hiroshi Kitadani' }], // ONE PIECE Official
  [40748, { id: 'gcgKUcJKxIs', song: 'Where Our Blue Is', by: 'Tatsuya Kitani' }], // TOHO animation
  [37521, { id: 'l5wAdQ-UkWY', song: 'Mukanjyo', by: 'Survive Said The Prophet' }], // Crunchyroll
  [20, { id: 'RiQrbSuLrsU', song: 'Haruka Kanata', by: 'Asian Kung-Fu Generation' }], // VIZ Media
  [2001, { id: 'vVGa8I0Atcg', song: 'Sorairo Days', by: 'Shoko Nakagawa' }], // Shoko Nakagawa
  [28851, { id: 'SmHzmcsLgUM', song: 'Koi o Shita no wa', by: 'aiko', zoom: 1.06 }], // Kyoto Animation
  [11061, { id: 'faqmNf_fZlE', song: 'Departure!', by: 'Masatoshi Ono' }], // Crunchyroll
  [31240, { id: '0Vwwr3VGsYg', song: 'Redo', by: 'Konomi Suzuki' }], // Crunchyroll
])
