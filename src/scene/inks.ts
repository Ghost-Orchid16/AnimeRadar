import gsap from 'gsap'

/*
  The logo's colours through the day, as CSS properties set on the logo itself:
  bright on the noon sky, warm at golden hour, and violet once the sun is down.
*/
const INKS = {
  //                noon       golden     dusk
  '--sun-top': ['#ffe873', '#ffd274', '#f7627b'],
  '--sun': ['#ffcb3c', '#ff9f5e', '#cf659f'],
  '--sun-low': ['#ff9a4a', '#ef6a78', '#9450d2'],
  '--hill': ['#74aef5', '#4d4a84', '#0f0d22'],
  '--ridge': ['#a8d0ff', '#9286b4', '#4c2a7c'],
  '--snow': ['#ffffff', '#fff0e0', '#f6a3cb'],
  '--snow-low': ['#eaf4ff', '#ffc9b4', '#d579c8'],
  '--snow-shade': ['#a5cbf7', '#b392c4', '#9a79cb'],
  '--gate': ['#ee4128', '#7c2440', '#0f0d22'],
  '--gate-foot': ['#4a1626', '#35122c', '#0b0a1a'],
  '--gate-line': ['#a81f1a', '#4a1430', '#2c1a4a'],
  '--gate-light': ['#ff8f6e', '#ffa36c', '#8f4fbd'],
  '--bloom': ['#ffb7cf', '#ffb3c6', '#fb94b9'],
  '--bloom-deep': ['#ff7fa9', '#fb7f9f', '#ec5c9c'],
  '--twig': ['#e8628f', '#b84a72', '#d9599f'],
  '--twig-tip': ['#e8628f', '#a8446f', '#8f4fbd'],
  '--stamen': ['#a3264f', '#7d2145', '#560f3e'],
  '--frame': ['#ffffff', '#ffedd3', '#ac60e2'],
  '--play': ['#ffdf5c', '#ffc07a', '#f27cc0'],
  '--play-tip': ['#ffb84a', '#ff8f78', '#dc6fd6'],
  '--name': ['#ffffff', '#ffffff', '#f8f5f3'],
}

const blends = Object.entries(INKS).map(([name, shades]) => [name, gsap.utils.interpolate(shades)] as const)

/** The colours at a time of day from view.ts: 0 is noon, 1 golden hour, 2 dusk. */
export const inksAt = (light: number): Record<string, string> =>
  Object.fromEntries(blends.map(([name, blend]) => [name, blend(light / 2)]))

/** Recolours a logo while the page scrolls. Steps too small to see are skipped. */
export function paintLogo(logo: SVGSVGElement, light: number) {
  const step = light.toFixed(2)
  if (logo.dataset.light === step) return
  logo.dataset.light = step
  for (const [name, colour] of Object.entries(inksAt(+step))) logo.style.setProperty(name, colour)
}
