// Shared by every page: data loading, the header and footer, formatting and small UI helpers.

export const DATA = {
  inventory: 'data/inventory.json',
  buyback: 'data/buyback.json',
  site: 'data/site.json',
}

export const CONDITIONS = [
  { code: 'NM', label: 'Near Mint' },
  { code: 'LP', label: 'Lightly Played' },
  { code: 'MP', label: 'Moderately Played' },
  { code: 'HP', label: 'Heavily Played' },
  { code: 'DMG', label: 'Damaged' },
]

export const CATEGORIES = ['Single', 'Graded', 'Sealed']

export const STATUSES = [
  { code: 'available', label: 'Available' },
  { code: 'reserved', label: 'Reserved' },
  { code: 'sold', label: 'Sold' },
]

/**
 * Fetches a data file. GitHub Pages caches files for up to ten minutes, so a timestamp is added
 * to make sure visitors see an update as soon as it has been published.
 */
export async function loadJson(path) {
  const res = await fetch(`${path}?t=${Date.now()}`, { cache: 'no-store' })
  if (!res.ok) throw new Error(`Could not load ${path} (${res.status})`)
  return res.json()
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

export function formatPrice(value, currency = 'SGD') {
  if (value === null || value === undefined || value === '') return 'Ask'
  const n = Number(value)
  if (Number.isNaN(n)) return escapeHtml(value)
  const symbol = currency === 'SGD' ? 'S$' : `${currency} `
  const amount = n % 1 === 0 ? n.toLocaleString('en-SG') : n.toLocaleString('en-SG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return `<small>${symbol}</small>${amount}`
}

export function plainPrice(value, currency = 'SGD') {
  if (value === null || value === undefined || value === '') return 'price on request'
  const symbol = currency === 'SGD' ? 'S$' : `${currency} `
  return `${symbol}${Number(value).toLocaleString('en-SG')}`
}

export function conditionLabel(code) {
  return CONDITIONS.find((c) => c.code === code)?.label ?? code ?? ''
}

export function statusLabel(code) {
  return STATUSES.find((s) => s.code === code)?.label ?? code
}

export const ICONS = {
  search:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  close:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  upload:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V3M7 8l5-5 5 5M5 21h14"/></svg>',
  download:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 10l5 5 5-5M5 21h14"/></svg>',
  edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m14 6 4 4"/></svg>',
  trash:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
  copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>',
  chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z"/></svg>',
}

const NAV = [
  { href: 'index.html', label: 'Home', key: 'home' },
  { href: 'shop.html', label: 'Cards for sale', key: 'shop' },
  { href: 'buyback.html', label: 'Buyback', key: 'buyback' },
  { href: 'consign.html', label: 'Consign', key: 'consign' },
]

/** Draws the fixed glass header. `current` is the key of the page being shown. */
export function renderHeader(current) {
  const header = document.createElement('header')
  header.className = 'site-header'
  header.innerHTML = `
    <div class="container">
      <a class="logo" href="index.html" aria-label="SEFTCG home">
        <span class="logo-mark" aria-hidden="true"></span>
        <span class="logo-word">SEF<span>TCG</span></span>
      </a>
      <nav class="main-nav" aria-label="Main">
        ${NAV.map((n) => `<a href="${n.href}"${n.key === current ? ' aria-current="page"' : ''}>${n.label}</a>`).join('')}
      </nav>
      <div class="header-actions">
        ${current === 'admin' ? '<a class="btn btn-ghost btn-sm" href="shop.html">View shop</a>' : '<a class="btn btn-primary btn-sm" href="buyback.html#sell">Sell to us</a>'}
      </div>
    </div>`
  document.body.prepend(header)
}

function footerLinks(contact = {}) {
  const strip = (v) => String(v || '').trim().replace(/^@/, '')
  const out = []
  if (contact.telegram) out.push(`<a href="https://t.me/${encodeURIComponent(strip(contact.telegram))}" target="_blank" rel="noopener">Telegram</a>`)
  if (contact.instagram) out.push(`<a href="https://www.instagram.com/${encodeURIComponent(strip(contact.instagram))}/" target="_blank" rel="noopener">Instagram</a>`)
  if (contact.carousell) out.push(`<a href="https://www.carousell.sg/u/${encodeURIComponent(strip(contact.carousell))}" target="_blank" rel="noopener">Carousell</a>`)
  return out.join('')
}

/**
 * The shop's stock list. When the Google Sheet is connected it is the source of truth, so a change
 * made in the Inventory tab shows within a minute. If the Sheet can't be reached (or comes back
 * empty) the site falls back to data/inventory.json, so the shop is never blank.
 */
export async function loadInventory(site) {
  const endpoint = site?.buybackEndpoint
  if (endpoint) {
    try {
      const res = await fetch(`${endpoint}${endpoint.includes('?') ? '&' : '?'}inventory=1`, { cache: 'no-store' })
      const data = await res.json()
      if (res.ok && Array.isArray(data.items) && data.items.length) return { items: data.items, source: 'sheet' }
    } catch {
      /* fall through to the bundled copy */
    }
  }
  const fallback = await loadJson(DATA.inventory).catch(() => ({ items: [] }))
  return { ...fallback, source: 'file' }
}

export function renderFooter(site) {
  const footer = document.createElement('footer')
  footer.className = 'site-footer'
  const year = new Date().getFullYear()
  footer.innerHTML = `
    <div class="container">
      <div class="footer-brand">
        <img class="footer-mascot" src="assets/img/mascot.png" alt="" onerror="this.remove()">
        <p><span class="bubble-note" aria-hidden="true"></span>© ${year} SEFTCG${site?.location ? ` · ${escapeHtml(site.location)}` : ''}. Trading cards bought and sold.</p>
      </div>
      <p class="footer-links">${footerLinks(site?.contact)}<a href="admin.html">Manage inventory</a></p>
    </div>`
  document.body.append(footer)
}

/** Fades sections in as they scroll into view, like the ConnectSphere landing page. */
export function setupReveal(root = document) {
  const items = root.querySelectorAll('.reveal:not(.is-visible)')
  if (!('IntersectionObserver' in window)) {
    items.forEach((el) => el.classList.add('is-visible'))
    return
  }
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (e.isIntersecting) {
          e.target.classList.add('is-visible')
          io.unobserve(e.target)
        }
      }
    },
    { rootMargin: '0px 0px -10% 0px' },
  )
  items.forEach((el) => io.observe(el))
}

let toastRegion
export function toast(message, kind = '') {
  if (!toastRegion) {
    toastRegion = document.createElement('div')
    toastRegion.className = 'toast-region'
    toastRegion.setAttribute('role', 'status')
    toastRegion.setAttribute('aria-live', 'polite')
    document.body.append(toastRegion)
  }
  const el = document.createElement('div')
  el.className = `toast ${kind ? `is-${kind}` : ''}`
  el.textContent = message
  toastRegion.append(el)
  setTimeout(() => el.remove(), kind === 'error' ? 7000 : 3500)
}

export function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Ways to get in touch, built from the handles in data/site.json. Blank handles are skipped. */
export function contactChannels(contact = {}, message = '') {
  const text = encodeURIComponent(message)
  const strip = (v) => String(v || '').trim().replace(/^@/, '')
  const channels = []
  if (contact.whatsapp) {
    const num = String(contact.whatsapp).replace(/[^\d]/g, '')
    channels.push({ label: 'WhatsApp', href: `https://wa.me/${num}${message ? `?text=${text}` : ''}` })
  }
  if (contact.telegram) channels.push({ label: 'Telegram', href: `https://t.me/${strip(contact.telegram)}` })
  if (contact.instagram) channels.push({ label: 'Instagram', href: `https://ig.me/m/${strip(contact.instagram)}` })
  if (contact.carousell) channels.push({ label: 'Carousell', href: `https://www.carousell.sg/u/${strip(contact.carousell)}` })
  if (contact.email) {
    const subject = encodeURIComponent('SEFTCG enquiry')
    channels.push({ label: 'Email', href: `mailto:${contact.email}?subject=${subject}${message ? `&body=${text}` : ''}` })
  }
  return channels
}

export function contactButtons(contact, message, primaryFirst = true) {
  const channels = contactChannels(contact, message)
  return channels
    .map(
      (c, i) =>
        `<a class="btn ${primaryFirst && i === 0 ? 'btn-primary' : 'btn-secondary'} btn-sm" href="${escapeHtml(c.href)}" target="_blank" rel="noopener">${ICONS.chat}${escapeHtml(c.label)}</a>`,
    )
    .join('')
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text)
    toast('Message copied. Paste it in your chat.', 'success')
  } catch {
    toast('Could not copy. Select the text and copy it yourself.', 'error')
  }
}
