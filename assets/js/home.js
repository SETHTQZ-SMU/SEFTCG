import { cardTile, openDetail } from './cards.js'
import { DATA, contactButtons, escapeHtml, loadJson, renderFooter, renderHeader, setupReveal } from './common.js'
import { startHero } from './hero.js'

renderHeader('home')
startHero(document.querySelector('.hero'))

const [inventory, buyback, site] = await Promise.all([
  loadJson(DATA.inventory).catch(() => ({ items: [] })),
  loadJson(DATA.buyback).catch(() => ({})),
  loadJson(DATA.site).catch(() => ({})),
])
renderFooter(site)

const items = inventory.items ?? []
const available = items.filter((i) => i.status !== 'sold')
const currency = site.currency || 'SGD'

// Hero counts
const stats = [
  [available.reduce((n, i) => n + (Number(i.qty) || 1), 0), 'cards in stock'],
  [available.filter((i) => i.grade).length, 'graded slabs'],
  [buyback.headlineRate, 'buyback'],
].filter(([v]) => v)
document.getElementById('hero-stats').innerHTML = stats
  .map(([v, label]) => `<span class="stat"><strong>${escapeHtml(v)}</strong>${escapeHtml(label)}</span>`)
  .join('')

// Just listed: featured first, then newest.
const fresh = [...available]
  .sort((a, b) => (b.featured === true) - (a.featured === true) || String(b.added).localeCompare(String(a.added)))
  .slice(0, 4)
const grid = document.getElementById('fresh-grid')
grid.innerHTML = fresh.length
  ? fresh.map((i) => cardTile(i, currency)).join('')
  : '<div class="empty-state" style="grid-column:1/-1">New cards are on the way. Check back soon.</div>'
grid.addEventListener('click', (e) => {
  const tile = e.target.closest('.tcg-card')
  if (!tile) return
  const item = items.find((i) => i.id === tile.dataset.id)
  if (item) openDetail(item, site)
})

// How selling works
if (buyback.intro) document.getElementById('sell-lead').textContent = buyback.intro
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
