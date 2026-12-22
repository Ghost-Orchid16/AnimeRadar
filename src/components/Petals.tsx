import { useEffect, useRef } from 'react'

/*
  Blossom petals drifting across the scene on a canvas.
  Scrolling fast reads as a gust: the petals get swept sideways, then settle.
*/

type Petal = { x: number; y: number; s: number; r: number; vr: number; sway: number; phase: number; tint: number }

const TINTS = ['#f7b9cc', '#f39ab3', '#fbd3de', '#f2a7a0']

export function Petals({ count = 42 }: { count?: number }) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current!
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const ctx = canvas.getContext('2d')!
    let w = 0
    let h = 0
    let dpr = 1
    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      w = canvas.clientWidth
      h = canvas.clientHeight
      canvas.width = w * dpr
      canvas.height = h * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()
    const small = w < 700
    const petals: Petal[] = Array.from({ length: small ? Math.round(count * 0.55) : count }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      s: 5 + Math.random() * 8,
      r: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 0.04,
      sway: 0.6 + Math.random() * 1.2,
      phase: Math.random() * Math.PI * 2,
      tint: Math.floor(Math.random() * TINTS.length),
    }))

    let gust = 0
    let lastY = window.scrollY
    let visible = true
    let frame = 0
    let t = 0

    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting
      if (visible && !frame) frame = requestAnimationFrame(draw)
    })
    io.observe(canvas)

    function draw() {
      frame = 0
      if (!visible) return
      t += 1
      const dy = window.scrollY - lastY
      lastY = window.scrollY
      // Scroll speed becomes wind, easing back to a breeze.
      gust += (Math.min(Math.abs(dy), 80) * 0.09 - gust) * 0.08
      ctx.clearRect(0, 0, w, h)
      for (const p of petals) {
        p.x += 0.35 + gust + Math.sin(t * 0.012 * p.sway + p.phase) * 0.6
        p.y += 0.55 + p.s * 0.03 - gust * 0.15
        p.r += p.vr + gust * 0.01
        if (p.x > w + 20) p.x = -20
        if (p.y > h + 20) p.y = -20
        if (p.y < -30) p.y = h + 10
        ctx.save()
        ctx.translate(p.x, p.y)
        ctx.rotate(p.r)
        ctx.scale(1, 0.55 + Math.abs(Math.sin(t * 0.03 + p.phase)) * 0.45)
        ctx.fillStyle = TINTS[p.tint]
        ctx.beginPath()
        ctx.moveTo(0, -p.s)
        ctx.bezierCurveTo(p.s * 0.9, -p.s * 0.6, p.s * 0.7, p.s * 0.7, 0, p.s)
        ctx.bezierCurveTo(-p.s * 0.7, p.s * 0.7, -p.s * 0.9, -p.s * 0.6, 0, -p.s)
        ctx.fill()
        ctx.restore()
      }
      frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    window.addEventListener('resize', resize)
    return () => {
      cancelAnimationFrame(frame)
      io.disconnect()
      window.removeEventListener('resize', resize)
    }
  }, [count])

  return <canvas className="petals" ref={ref} aria-hidden="true" />
}
