// Motion and polish shared by every page: drifting background bubbles, cards that tilt with a
// holographic sheen under the pointer, and numbers that count up. All of it switches off for
// visitors who ask for reduced motion.

import { prefersReducedMotion } from './common.js'

/** Faint bubbles drifting up behind the whole page. */
export function setupAmbient() {
  if (document.querySelector('.ambient')) return
  const layer = document.createElement('div')
  layer.className = 'ambient'
  layer.setAttribute('aria-hidden', 'true')
  const count = prefersReducedMotion() ? 0 : 16
  for (let i = 0; i < count; i++) {
    const b = document.createElement('span')
    const size = 6 + Math.random() * 34
    b.style.cssText = `left:${Math.random() * 100}%;width:${size}px;height:${size}px;animation-duration:${14 + Math.random() * 22}s;animation-delay:${-Math.random() * 30}s;--drift:${(Math.random() - 0.5) * 120}px;opacity:${0.15 + Math.random() * 0.35}`
    layer.append(b)
  }
  document.body.prepend(layer)
}

/** Any `.tilt` element leans towards the pointer and lights its `.holo-layer`. */
export function setupTilt() {
  if (prefersReducedMotion() || !window.matchMedia('(hover: hover)').matches) return
  let active = null
  const reset = (el) => {
    el.classList.remove('is-tilting')
    el.style.removeProperty('--rx')
    el.style.removeProperty('--ry')
  }
  document.addEventListener(
    'pointermove',
    (e) => {
      const el = e.target.closest?.('.tilt') ?? null
      if (active && active !== el) reset(active)
      active = el
      if (!el) return
      const r = el.getBoundingClientRect()
      const x = (e.clientX - r.left) / r.width
      const y = (e.clientY - r.top) / r.height
      const max = Number(el.dataset.tilt) || 9
      el.classList.add('is-tilting')
      el.style.setProperty('--rx', `${(0.5 - y) * max}deg`)
      el.style.setProperty('--ry', `${(x - 0.5) * max}deg`)
      el.style.setProperty('--mx', `${x * 100}%`)
      el.style.setProperty('--my', `${y * 100}%`)
    },
    { passive: true },
  )
  document.addEventListener('pointerleave', () => active && reset(active))
}

/** Counts `[data-count]` numbers up from zero the first time they scroll into view. */
export function setupCountUp(root = document) {
  const els = root.querySelectorAll('[data-count]')
  const show = (el, value) => {
    const decimals = Number(el.dataset.decimals) || 0
    el.textContent = value.toLocaleString('en-SG', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
  }
  if (prefersReducedMotion() || !('IntersectionObserver' in window)) {
    els.forEach((el) => show(el, Number(el.dataset.count)))
    return
  }
  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        io.unobserve(entry.target)
        const el = entry.target
        const target = Number(el.dataset.count)
        const start = performance.now()
        const step = (now) => {
          const t = Math.min(1, (now - start) / 1400)
          show(el, target * (1 - Math.pow(1 - t, 3)))
          if (t < 1) requestAnimationFrame(step)
        }
        requestAnimationFrame(step)
      }
    },
    { threshold: 0.4 },
  )
  els.forEach((el) => {
    show(el, 0)
    io.observe(el)
  })
}

export function setupFx() {
  setupAmbient()
  setupTilt()
}
