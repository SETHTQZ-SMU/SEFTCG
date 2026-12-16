import { cardTile, openDetail, photo } from './cards.js'
import {
  DATA,
  contactButtons,
  escapeHtml,
  formatPrice,
  loadJson,
  prefersReducedMotion,
  renderFooter,
  renderHeader,
  setupReveal,
  statusLabel,
} from './common.js'
import { setupCountUp, setupFx } from './fx.js'
import { startHero } from './hero.js'

renderHeader('home')
setupFx()
const hero = document.querySelector('.hero')
startHero(hero)

const [inventory, buyback, site] = await Promise.all([
  loadJson(DATA.inventory).catch(() => ({ items: [] })),
  loadJson(DATA.buyback).catch(() => ({})),
  loadJson(DATA.site).catch(() => ({})),
])
renderFooter(site)

const items = inventory.items ?? []
const currency = site.currency || 'SGD'
const byId = (id) => items.find((i) => i.id === id)
const newest = (a, b) => String(b.added).localeCompare(String(a.added))
const priciest = (a, b) => (Number(b.price) || 0) - (Number(a.price) || 0)

const available = items.filter((i) => i.status === 'available')
// Reserved cards are spoken for, so only available ones are shown.
const live = available
const sold = items.filter((i) => i.status === 'sold')
const withPhoto = (list) => list.filter((i) => i.image)

/* ----- Hero: a fan of the best slabs in the tank ----- */

const showcase = withPhoto(available).sort(priciest).slice(0, 3)
const slabs = document.getElementById('hero-slabs')
slabs.innerHTML = showcase
  .map(
    (item) => `
      <div class="slab-float">
        <a class="slab tilt" data-tilt="16" href="shop.html#${encodeURIComponent(item.id)}" data-id="${escapeHtml(item.id)}" aria-label="${escapeHtml(item.name)}">
          ${photo(item, { eager: true })}
          <span class="holo-layer" aria-hidden="true"></span>
          <span class="slab-tag">${formatPrice(item.price, currency)}</span>
        </a>
      </div>`,
  )
  .join('')

// The fan drifts a little with the pointer, nearer slabs more than far ones.
if (!prefersReducedMotion()) {
  hero.addEventListener('pointermove', (e) => {
    const r = hero.getBoundingClientRect()
    slabs.style.setProperty('--px', `${((e.clientX - r.left) / r.width - 0.5) * -22}px`)
    slabs.style.setProperty('--py', `${((e.clientY - r.top) / r.height - 0.5) * -14}px`)
  })
}

/* ----- Numbers ----- */

const stats = site.stats ?? {}
const years = stats.since ? new Date().getFullYear() - Number(stats.since) : 0
const statCells = [
  stats.rating ? [Number(stats.rating), 'Carousell rating', 1, '★'] : null,
  stats.reviews ? [Number(stats.reviews), 'reviews', 0, ''] : null,
  sold.length ? [sold.length, 'cards sold', 0, '+'] : null,
  live.length ? [live.length, 'in the tank now', 0, ''] : years ? [years, 'years trading', 0, ''] : null,
].filter(Boolean)
const statsEl = document.getElementById('stats')
if (statCells.length) {
  statsEl.innerHTML = statCells
    .map(
      ([value, label, decimals, suffix]) =>
        `<div><strong><span data-count="${value}" data-decimals="${decimals}">${value}</span>${suffix}</strong><span>${escapeHtml(label)}</span></div>`,
    )
    .join('')
  setupCountUp(statsEl)
} else {
  statsEl.closest('section').hidden = true
}

/* ----- Grail of the tank: the priciest card you can buy right now ----- */

const grail = withPhoto(available).sort(priciest)[0]
if (grail) {
  document.getElementById('grail-section').hidden = false
  document.getElementById('grail').innerHTML = `
    <div class="spotlight-media">
      <button type="button" class="slab tilt" data-tilt="14" data-id="${escapeHtml(grail.id)}" aria-label="View ${escapeHtml(grail.name)}" style="padding:0;border:0;cursor:pointer">
        ${photo(grail)}
        <span class="holo-layer" aria-hidden="true"></span>
      </button>
    </div>
    <div class="spotlight-body">
      <p class="eyebrow">Grail of the tank</p>
      <h3>${escapeHtml(grail.name)}</h3>
      <div class="badges">
        ${grail.grade ? `<span class="badge badge-grade">${escapeHtml(grail.grade)}</span>` : ''}
        ${grail.language ? `<span class="badge">${escapeHtml(grail.language)}</span>` : ''}
        <span class="status status-${escapeHtml(grail.status)}">${statusLabel(grail.status)}</span>
      </div>
      <p class="spotlight-price">${formatPrice(grail.price, currency)}</p>
      <div class="hero-actions">
        <button class="btn btn-primary" type="button" data-id="${escapeHtml(grail.id)}">View details</button>
        <a class="btn btn-secondary" href="shop.html?sort=price-desc">More heavy hitters</a>
      </div>
    </div>`
}

/* ----- Just listed: what you can buy first, then newest ----- */

const fresh = [...live].sort(newest).slice(0, 8)
const grid = document.getElementById('fresh-grid')
grid.innerHTML = fresh.length
  ? fresh.map((i) => cardTile(i, currency)).join('')
  : '<div class="empty-state" style="grid-column:1/-1">New cards are on the way. Check back soon.</div>'

/* ----- Recently sold reel ----- */

const recentSold = [...sold].sort(newest).slice(0, 18)
if (recentSold.length >= 6) {
  document.getElementById('sold-section').hidden = false
  const chip = (i, hidden) => `
    <button type="button" class="sold-chip" data-id="${escapeHtml(i.id)}"${hidden ? ' aria-hidden="true" tabindex="-1"' : ''}>
      <span class="thumb">${photo(i, { small: true })}</span>
      <span><strong>${escapeHtml(i.name)}</strong><small>Sold · <b>${formatPrice(i.price, currency).replace(/<\/?small>/g, '')}</b></small></span>
    </button>`
  const track = document.getElementById('sold-track')
  // The list is repeated once so the reel loops without a seam.
  track.innerHTML = recentSold.map((i) => chip(i, false)).join('') + recentSold.map((i) => chip(i, true)).join('')
  track.style.setProperty('--duration', `${recentSold.length * 4.5}s`)
}

/* ----- Any card on the page opens its details ----- */

document.querySelector('main').addEventListener('click', (e) => {
  const el = e.target.closest('[data-id]')
  if (!el) return
  const item = byId(el.dataset.id)
  if (!item) return
  e.preventDefault()
  openDetail(item, site)
})

/* ----- Telegram call-to-action and proof link ----- */

const strip = (v) => String(v || '').trim().replace(/^@/, '')
const tg = document.getElementById('hero-telegram')
if (site.contact?.telegram) {
  tg.href = `https://t.me/${strip(site.contact.telegram)}`
  tg.target = '_blank'
  tg.rel = 'noopener'
  tg.hidden = false
}
const proof = document.getElementById('proof-link')
if (site.contact?.carousell && site.stats?.reviews) {
  proof.innerHTML = `Rated ${Number(site.stats.rating || 5).toFixed(1)} from ${escapeHtml(site.stats.reviews)} reviews. <a href="https://www.carousell.sg/u/${encodeURIComponent(strip(site.contact.carousell))}" target="_blank" rel="noopener">Read them on Carousell</a>`
  proof.hidden = false
}

/* ----- How selling works ----- */

document.getElementById('sell-lead').textContent = buyback.intro ?? ''
document.getElementById('sell-steps').innerHTML = (buyback.steps ?? [])
  .slice(0, 3)
  .map(
    (s, n) => `
      <li class="panel panel-hover point">
        <span class="point-num">${n + 1}</span>
        <div><h3>${escapeHtml(s.title)}</h3><p>${escapeHtml(s.body)}</p></div>
      </li>`,
  )
  .join('')

const buttons = contactButtons(site.contact, '', false)
if (buttons) document.getElementById('closing-contact').innerHTML = buttons.replaceAll('btn-sm', '')

setupReveal()
