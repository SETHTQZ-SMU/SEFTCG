// The home page hero: bubbles rising through light from the surface.
// As the visitor scrolls, the scene dives deeper: the light fades, the water darkens and the
// bubbles rush past faster. Same idea as ConnectSphere's scroll-driven black hole.

import { prefersReducedMotion } from './common.js'

const TAU = Math.PI * 2

function rand(min, max) {
  return min + Math.random() * (max - min)
}

function makeBubble(w, h, anywhere) {
  const depth = Math.random() // 0 = far, 1 = near
  const r = 2 + depth * depth * 26 + Math.random() * 3
  return {
    x: Math.random() * w,
    y: anywhere ? Math.random() * h : h + r + Math.random() * h * 0.3,
    r,
    depth,
    speed: 18 + depth * 55 + Math.random() * 15,
    wobble: Math.random() * TAU,
    wobbleSpeed: rand(0.6, 1.6),
    wobbleAmp: rand(4, 14) * (0.4 + depth),
    vx: 0,
  }
}

function drawBubble(ctx, b, alpha) {
  const { x, y, r } = b
  const a = alpha * (0.35 + b.depth * 0.65)

  // Soft body
  const body = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r)
  body.addColorStop(0, `rgba(233, 252, 255, ${0.22 * a})`)
  body.addColorStop(0.6, `rgba(79, 214, 255, ${0.05 * a})`)
  body.addColorStop(1, `rgba(79, 214, 255, ${0.16 * a})`)
  ctx.fillStyle = body
  ctx.beginPath()
  ctx.arc(x, y, r, 0, TAU)
  ctx.fill()

  // Rim
  ctx.lineWidth = Math.max(0.8, r * 0.07)
  ctx.strokeStyle = `rgba(160, 235, 255, ${0.55 * a})`
  ctx.stroke()

  // Highlight
  if (r > 4) {
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.85 * a})`
    ctx.lineWidth = Math.max(1, r * 0.09)
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.arc(x, y, r * 0.68, Math.PI * 1.08, Math.PI * 1.42)
    ctx.stroke()
    ctx.fillStyle = `rgba(255, 255, 255, ${0.8 * a})`
    ctx.beginPath()
    ctx.arc(x + r * 0.3, y - r * 0.45, r * 0.08, 0, TAU)
    ctx.fill()
  }
}

export function startHero(section) {
  const canvas = section.querySelector('canvas')
  const copy = section.querySelector('.hero-inner')
  const cue = section.querySelector('.scroll-cue')
  const ctx = canvas.getContext('2d')
  const still = prefersReducedMotion()
  if (still) section.classList.add('is-still')

  let w = 0
  let h = 0
  let dpr = 1
  let bubbles = []
  let progress = 0
  const pointer = { x: -9999, y: -9999 }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2)
    w = canvas.clientWidth
    h = canvas.clientHeight
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const count = Math.round(Math.min(110, (w * h) / 14000))
    bubbles = Array.from({ length: count }, () => makeBubble(w, h, true))
    bubbles.sort((a, b) => a.depth - b.depth)
  }

  function readProgress() {
    if (still) return 0
    const rect = section.getBoundingClientRect()
    const travel = rect.height - window.innerHeight
    return travel > 0 ? Math.min(1, Math.max(0, -rect.top / travel)) : 0
  }

  function drawWater(t) {
    // The water darkens as we dive.
    const top = progress
    const g = ctx.createLinearGradient(0, 0, 0, h)
    const mix = (a, b) => Math.round(a + (b - a) * top)
    g.addColorStop(0, `rgb(${mix(16, 3)}, ${mix(72, 10)}, ${mix(140, 22)})`)
    g.addColorStop(0.45, `rgb(${mix(7, 3)}, ${mix(30, 9)}, ${mix(66, 18)})`)
    g.addColorStop(1, 'rgb(3, 9, 18)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, h)

    // Shafts of light from the surface.
    const light = 1 - progress * 0.9
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    for (let i = 0; i < 6; i++) {
      const base = (i / 6) * w + Math.sin(t * 0.00015 + i * 1.7) * w * 0.06
      const spread = w * (0.06 + (i % 3) * 0.025)
      const lean = w * 0.18
      const ray = ctx.createLinearGradient(0, 0, 0, h * 0.95)
      const a = (0.05 + 0.03 * Math.sin(t * 0.0006 + i * 2.1)) * light
      ray.addColorStop(0, `rgba(140, 225, 255, ${a})`)
      ray.addColorStop(1, 'rgba(140, 225, 255, 0)')
      ctx.fillStyle = ray
      ctx.beginPath()
      ctx.moveTo(base - spread * 0.4, 0)
      ctx.lineTo(base + spread * 0.4, 0)
      ctx.lineTo(base + lean + spread, h * 0.95)
      ctx.lineTo(base + lean - spread, h * 0.95)
      ctx.closePath()
      ctx.fill()
    }

    // Shimmer at the surface.
    const glow = ctx.createRadialGradient(w * 0.5, -h * 0.15, 0, w * 0.5, -h * 0.15, h * 0.75)
    glow.addColorStop(0, `rgba(79, 214, 255, ${0.28 * light})`)
    glow.addColorStop(1, 'rgba(79, 214, 255, 0)')
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, w, h)
    ctx.restore()
  }

  let last = performance.now()
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    progress = readProgress()
    drawWater(now)

    const rush = 1 + progress * 2.4
    const alpha = 1 - progress * 0.25
    for (const b of bubbles) {
      if (!still) {
        b.wobble += b.wobbleSpeed * dt
        b.y -= b.speed * rush * dt
        // Bubbles drift away from the pointer.
        const dx = b.x - pointer.x
        const dy = b.y - pointer.y
        const d2 = dx * dx + dy * dy
        const reach = 120 + b.r * 2
        if (d2 < reach * reach) {
          const d = Math.sqrt(d2) || 1
          b.vx += (dx / d) * (1 - d / reach) * 240 * dt
        }
        b.vx *= 0.94
        b.x += b.vx * dt
        if (b.y < -b.r * 2 || b.x < -60 || b.x > w + 60) Object.assign(b, makeBubble(w, h, false))
      }
      const drawn = { ...b, x: b.x + Math.sin(b.wobble) * b.wobbleAmp }
      drawBubble(ctx, drawn, alpha)
    }

    if (copy && !still) {
      const fade = Math.max(0, 1 - progress / 0.32)
      copy.style.opacity = fade
      copy.style.transform = `translateY(${-progress * 160}px)`
      copy.style.visibility = fade === 0 ? 'hidden' : 'visible'
      if (cue) cue.style.opacity = Math.max(0, 1 - progress * 6)
    }

    if (!still) requestAnimationFrame(frame)
  }

  resize()
  window.addEventListener('resize', () => {
    resize()
    if (still) frame(performance.now())
  })
  section.addEventListener('pointermove', (e) => {
    const rect = canvas.getBoundingClientRect()
    pointer.x = e.clientX - rect.left
    pointer.y = e.clientY - rect.top
  })
  section.addEventListener('pointerleave', () => {
    pointer.x = pointer.y = -9999
  })
  requestAnimationFrame(frame)
}
