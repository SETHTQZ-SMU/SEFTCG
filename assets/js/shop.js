import { cardTile, openDetail } from './cards.js'
import { CATEGORIES, DATA, ICONS, escapeHtml, loadJson, renderFooter, renderHeader } from './common.js'
import { setupFx } from './fx.js'

renderHeader('shop')
setupFx()
document.querySelectorAll('[data-icon]').forEach((el) => (el.outerHTML = ICONS[el.dataset.icon]))

const grid = document.getElementById('grid')
grid.innerHTML = Array.from({ length: 8 }, () => '<div class="skeleton" style="aspect-ratio:5/9"></div>').join('')

const [inventory, site] = await Promise.all([
  loadJson(DATA.inventory).catch(() => ({ items: [] })),
  loadJson(DATA.site).catch(() => ({})),
])
renderFooter(site)

const items = inventory.items ?? []
const currency = site.currency || 'SGD'

// Filters live in the URL, so a filtered view can be shared.
const params = new URLSearchParams(location.search)
const state = {
  q: params.get('q') ?? '',
  category: params.get('type') ?? '',
  set: params.get('lang') ?? '',
  sort: params.get('sort') ?? 'new',
  showSold: params.get('sold') === '1',
}

const el = {
  q: document.getElementById('q'),
  sort: document.getElementById('sort'),
  set: document.getElementById('set'),
  showSold: document.getElementById('show-sold'),
  category: document.getElementById('category'),
  count: document.getElementById('count'),
}

const LANGUAGE_NAMES = { EN: 'English', JP: 'Japanese', CN: 'Chinese', KR: 'Korean' }
const sets = [...new Set(items.map((i) => i.language).filter(Boolean))].sort()
el.set.insertAdjacentHTML('beforeend', sets.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(LANGUAGE_NAMES[s] ?? s)}</option>`).join(''))

const categoryOptions = [['', 'All'], ...CATEGORIES.map((c) => [c, c === 'Single' ? 'Singles' : c])]
el.category.innerHTML = categoryOptions
  .map(([v, label]) => `<button type="button" data-value="${v}">${label}</button>`)
  .join('')

el.q.value = state.q
el.sort.value = state.sort
el.set.value = state.set
el.showSold.checked = state.showSold

function matches(item) {
  // Reserved cards are spoken for, so they are never shown.
  if (item.status === 'reserved') return false
  if (!state.showSold && item.status === 'sold') return false
  if (state.category && item.category !== state.category) return false
  if (state.set && item.language !== state.set) return false
  if (state.q) {
    const hay = [item.name, item.set, item.number, item.grade, item.language, item.notes].join(' ').toLowerCase()
    return state.q
      .toLowerCase()
      .split(/\s+/)
      .every((word) => hay.includes(word))
  }
  return true
}

const SORTS = {
  new: (a, b) => String(b.added).localeCompare(String(a.added)),
  'price-asc': (a, b) => (Number(a.price) || Infinity) - (Number(b.price) || Infinity),
  'price-desc': (a, b) => (Number(b.price) || 0) - (Number(a.price) || 0),
  name: (a, b) => a.name.localeCompare(b.name),
}

function render() {
  for (const b of el.category.querySelectorAll('button')) {
    b.setAttribute('aria-pressed', String(b.dataset.value === state.category))
  }
  const sold = (i) => ({ available: 0, reserved: 1 })[i.status] ?? 2
  const list = items.filter(matches).sort((a, b) => sold(a) - sold(b) || SORTS[state.sort](a, b))
  el.count.textContent = `${list.length} ${list.length === 1 ? 'card' : 'cards'}`
  grid.innerHTML = list.length
    ? list.map((i) => cardTile(i, currency)).join('')
    : `<div class="empty-state" style="grid-column:1/-1">
         Nothing matches that search.
         <div><button class="btn btn-secondary" type="button" id="clear">Clear filters</button></div>
       </div>`
  document.getElementById('clear')?.addEventListener('click', () => {
    Object.assign(state, { q: '', category: '', set: '', showSold: false })
    el.q.value = ''
    el.set.value = ''
    el.showSold.checked = false
    update()
  })

  const p = new URLSearchParams()
  if (state.q) p.set('q', state.q)
  if (state.category) p.set('type', state.category)
  if (state.set) p.set('lang', state.set)
  if (state.sort !== 'new') p.set('sort', state.sort)
  if (state.showSold) p.set('sold', '1')
  history.replaceState(null, '', p.size ? `?${p}` : location.pathname)
}

function update() {
  render()
}

el.q.addEventListener('input', () => {
  state.q = el.q.value.trim()
  update()
})
el.sort.addEventListener('change', () => {
  state.sort = el.sort.value
  update()
})
el.set.addEventListener('change', () => {
  state.set = el.set.value
  update()
})
el.showSold.addEventListener('change', () => {
  state.showSold = el.showSold.checked
  update()
})
el.category.addEventListener('click', (e) => {
  const b = e.target.closest('button')
  if (!b) return
  state.category = b.dataset.value
  update()
})
grid.addEventListener('click', (e) => {
  const tile = e.target.closest('.tcg-card')
  if (!tile) return
  const item = items.find((i) => i.id === tile.dataset.id)
  if (item) openDetail(item, site)
})

render()

// Open a listing straight from a shared link: shop.html#card-id
if (location.hash) {
  const item = items.find((i) => i.id === decodeURIComponent(location.hash.slice(1)) && i.status !== 'reserved')
  if (item) openDetail(item, site)
}
