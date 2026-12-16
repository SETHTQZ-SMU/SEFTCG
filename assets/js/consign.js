// The consignment intake form. It reuses the buyback form's photo uploader and sends to the same
// Google Apps Script (`buybackEndpoint` in data/site.json), tagged `kind: 'consignment'`, so the
// request lands in the "Consignments" tab of the private Google Sheet. Nothing is stored here.

import { setupFx } from './fx.js'
import { cleanHandle, makeUploader } from './quote.js'
import { DATA, contactButtons, escapeHtml, loadJson, renderFooter, renderHeader, setupReveal } from './common.js'

renderHeader('consign')
setupFx()

const site = await loadJson(DATA.site).catch(() => ({}))
renderFooter(site)

const MAX_ITEMS = 10
const form = document.getElementById('consign-form')
const done = document.getElementById('consign-done')
const status = document.getElementById('consign-status')
const submit = document.getElementById('consign-submit')
const itemsEl = document.getElementById('items')
const addBtn = document.getElementById('add-item')

const template = `Hi SEFTCG! I'd like to consign some slabs.

Cards (name, grade, cert number, lowest amount I want to receive, suggested sticker price):
1.
2.

Photos attached: front, back and the label`
const endpoint = site.buybackEndpoint
document.getElementById('contact').innerHTML = contactButtons(site.contact, template, !endpoint) || '<p class="faint">Contact details are on their way.</p>'

if (!endpoint) {
  document.querySelector('.quote').classList.add('is-chat-only')
} else {
  form.hidden = false
  initForm()
}
setupReveal()

function initForm() {
  const setError = (name, message) => {
    const el = form.querySelector(`[data-error="${name}"]`)
    if (el) el.textContent = message || ''
  }

  const uploaders = {}
  for (const el of form.querySelectorAll('[data-uploader]')) {
    uploaders[el.dataset.uploader] = makeUploader(el, el.dataset.uploader, () => {
      if (uploaders.photos?.ready.length) setError('photos')
      if (uploaders.certs?.ready.length) setError('certs')
    })
  }
  form.addEventListener('photo-error', () => {
    status.textContent = "One photo couldn't be read. Try a JPEG or PNG."
  })

  /* ----- card rows ----- */
  function addRow() {
    if (itemsEl.children.length >= MAX_ITEMS) return
    const row = document.createElement('div')
    row.className = 'consign-row'
    row.innerHTML = `
      <input class="input" data-f="name" maxlength="120" placeholder="PSA 10 Lugia V 186/195" aria-label="Card name and grade">
      <input class="input" data-f="cert" maxlength="30" inputmode="numeric" placeholder="Cert no." aria-label="Cert number">
      <input class="input" data-f="min" maxlength="9" inputmode="decimal" placeholder="You get S$" aria-label="Lowest amount you want to receive, before commission, in dollars">
      <input class="input" data-f="sticker" maxlength="9" inputmode="decimal" placeholder="Sticker S$" aria-label="Suggested sticker price in dollars">
      <button type="button" class="thumb-remove consign-remove" aria-label="Remove this card">&times;</button>`
    itemsEl.append(row)
    addBtn.hidden = itemsEl.children.length >= MAX_ITEMS
    return row
  }
  addRow()
  addBtn.addEventListener('click', () => addRow()?.querySelector('input').focus())
  itemsEl.addEventListener('click', (e) => {
    if (!e.target.closest('.consign-remove')) return
    if (itemsEl.children.length > 1) e.target.closest('.consign-row').remove()
    else itemsEl.querySelectorAll('input').forEach((i) => (i.value = ''))
    addBtn.hidden = false
  })

  const money = (v) => v.trim().replace(/^S?\$/i, '').replace(/,/g, '')
  const rows = () =>
    [...itemsEl.children].map((r) => ({
      name: r.querySelector('[data-f=name]').value.trim(),
      cert: r.querySelector('[data-f=cert]').value.trim(),
      min: money(r.querySelector('[data-f=min]').value),
      sticker: money(r.querySelector('[data-f=sticker]').value),
    }))

  /* ----- handle ----- */
  const via = () => form.via.value
  const syncVia = () => {
    const name = via() === 'instagram' ? 'Instagram' : 'Telegram'
    document.getElementById('handle-label').textContent = `${name} username`
    form.handle.placeholder = via() === 'instagram' ? 'your.instagram' : 'yourtelegram'
  }
  syncVia()
  form.addEventListener('change', (e) => {
    if (e.target.name === 'via') {
      syncVia()
      setError('handle')
    }
    if (e.target.name === 'agree') setError('agree')
  })
  form.addEventListener('input', (e) => {
    if (e.target.name === 'handle') setError('handle')
    if (e.target.closest('.consign-row')) setError('items')
    status.textContent = ''
    status.classList.remove('is-error')
  })

  function validate() {
    let first = null
    const fail = (name, message, el) => {
      setError(name, message)
      first ??= el
    }
    ;['handle', 'items', 'photos', 'certs', 'agree'].forEach((n) => setError(n))

    const h = cleanHandle(form.handle.value)
    if (!h) fail('handle', `Enter your ${via() === 'instagram' ? 'Instagram' : 'Telegram'} username so we can reply.`, form.handle)
    else if (!/^[A-Za-z0-9._]{3,32}$/.test(h)) fail('handle', 'Usernames only use letters, numbers, dots and underscores.', form.handle)

    const list = rows().filter((r) => r.name || r.cert || r.min)
    const bad = rows().findIndex((r, n) => {
      const any = r.name || r.cert || r.min || r.sticker
      return any && (!r.name || !(Number(r.min) > 0) || !(Number(r.sticker) > 0) || Number(r.sticker) < Number(r.min))
    })
    if (!list.length) fail('items', 'Add at least one card.', itemsEl.querySelector('input'))
    else if (bad >= 0) fail('items', 'Each card needs a name, the amount you want to receive, and a sticker price at or above it.', itemsEl.children[bad].querySelector('input'))

    if (!uploaders.photos.ready.length) fail('photos', 'Add at least one photo of your cards.', form.querySelector('[data-uploader=photos] .drop'))
    if (!uploaders.certs.ready.length) fail('certs', 'Add a photo of the certificate or slab label.', form.querySelector('[data-uploader=certs] .drop'))
    if (!form.agree.checked) fail('agree', 'Please tick to confirm.', form.agree)

    if (first) {
      first.focus()
      first.scrollIntoView({ block: 'center', behavior: 'smooth' })
    }
    return !first
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    status.textContent = ''
    if (uploaders.photos.busy || uploaders.certs.busy) {
      status.textContent = 'Hang on, still preparing your photos…'
      return
    }
    if (!validate()) return

    const items = rows()
      .filter((r) => r.name)
      .map((r) => ({ name: r.name, cert: r.cert, min: Number(r.min), sticker: Number(r.sticker) }))
    const payload = {
      kind: 'consignment',
      via: via(),
      handle: cleanHandle(form.handle.value),
      items,
      // Older copies of the Apps Script only know "cards", so send a readable version too.
      cards: items.map((i, n) => `${n + 1}. ${i.name}${i.cert ? ` (cert ${i.cert})` : ''}, receive S$${i.min}, sticker S$${i.sticker}`).join('\n'),
      selling: ['Consignment'],
      notes: form.notes.value.trim(),
      website: form.website.value,
      photos: uploaders.photos.ready.map(({ type, data }) => ({ type, data })),
      certs: uploaders.certs.ready.map(({ type, data }) => ({ type, data })),
      page: location.href,
    }

    submit.disabled = true
    submit.innerHTML = '<span class="spinner"></span>Sending…'
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload),
      })
      const result = await res.json().catch(() => ({}))
      if (!res.ok || !result.ok) throw new Error(result.error || 'send failed')

      document.getElementById('done-via').textContent = `${payload.via === 'instagram' ? 'Instagram' : 'Telegram'} (@${payload.handle})`
      document.getElementById('done-ref').textContent = result.ref || '—'
      form.hidden = true
      done.hidden = false
      done.focus()
      done.scrollIntoView({ block: 'center', behavior: 'smooth' })
    } catch (err) {
      status.innerHTML =
        err.message && err.message !== 'send failed' && !/fetch|network/i.test(err.message)
          ? escapeHtml(err.message)
          : "Couldn't send that. Check your connection and try again, or message us on Carousell."
      status.classList.add('is-error')
    } finally {
      submit.disabled = false
      submit.textContent = 'Send for review'
    }
  })

  document.getElementById('consign-again').addEventListener('click', () => {
    form.reset()
    itemsEl.innerHTML = ''
    addRow()
    uploaders.photos.clear()
    uploaders.certs.clear()
    syncVia()
    status.textContent = ''
    done.hidden = true
    form.hidden = false
    form.handle.focus()
  })
}
