// The skyline once more, small and lit, to close the page.
function rand(seed: number) {
  const x = Math.sin(seed * 9301 + 49297) * 233280
  return x - Math.floor(x)
}

const blocks = (() => {
  const out: { x: number; w: number; h: number; lit: [number, number][] }[] = []
  let x = 0
  let i = 0
  while (x < 1600) {
    const w = 30 + Math.floor(rand(i + 70) * 60)
    const h = 24 + Math.floor(rand(i + 170) * (rand(i + 9) > 0.85 ? 110 : 60))
    const lit: [number, number][] = []
    for (let wy = 140 - h + 10; wy < 132; wy += 12) {
      for (let wx = x + 6; wx < x + w - 8; wx += 10) {
        if (rand(wx * 3 + wy * 11) > 0.74) lit.push([wx, wy])
      }
    }
    out.push({ x, w, h, lit })
    x += w
    i++
  }
  return out
})()

export function NightLine() {
  return (
    <svg className="nightline" viewBox="0 0 1600 140" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      {blocks.map((b, i) => (
        <g key={i}>
          <rect className="nightline__block" x={b.x} y={140 - b.h} width={b.w} height={b.h} />
          {b.lit.map(([x, y], j) => (
            <rect key={j} className="nightline__window" x={x} y={y} width={4} height={5} />
          ))}
        </g>
      ))}
    </svg>
  )
}
