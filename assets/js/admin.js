// The inventory manager. Edits are kept here as a draft until Publish, which commits them to the
// site's GitHub repo in one go. Without a token it works offline and downloads the files instead.

import { CATEGORIES, CONDITIONS, DATA, ICONS, STATUSES, escapeHtml, loadJson, renderHeader, toast } from './common.js'
import { csvToItems, itemsToCsv } from './csv.js'
import { GitHubRepo, bytesToBase64, textToBase64 } from './github.js'

renderHeader('admin')
fillIcons(document)

const CRED_KEY = 'seftcg-github'
const LANGUAGES = ['EN', 'JP', 'CN', 'KR', 'Other']

const state = {
  mode: null, // 'github' | 'offline'
  repo: null,
  original: null, // { inventory, buyback, site } as last loaded or published
  data: null, // the working draft
  images: new Map(), // path -> { base64, dataUrl } waiting to be published
  previews: new Map(), // path -> dataUrl, kept after publishing so thumbnails show before Pages redeploys
  removedImages: new Set(),
  selected: new Set(),
  tab: 'inventory',
}

const $ = (id) => document.getElementById(id)
const clone = (v) => structuredClone(v)
const today = () => new Date().toISOString().slice(0, 10)

function fillIcons(root) {
  root.querySelectorAll('[data-icon]').forEach((el) => (el.outerHTML = ICONS[el.dataset.icon]))
}

/* ---------------- Connecting ---------------- */

function savedCreds() {
  try {
    const raw = localStorage.getItem(CRED_KEY) ?? sessionStorage.getItem(CRED_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

function storeCreds(creds, remember) {
  try {
    localStorage.removeItem(CRED_KEY)
    sessionStorage.removeItem(CRED_KEY)
    ;(remember ? localStorage : sessionStorage).setItem(CRED_KEY, JSON.stringify(creds))
  } catch {
    /* storage blocked: the session just won't be remembered */
  }
}

function forgetCreds() {
  try {
    localStorage.removeItem(CRED_KEY)
    sessionStorage.removeItem(CRED_KEY)
  } catch {
    /* ignore */
  }
}

// If the shop reads its stock from the Google Sheet, say so on the Inventory tab.
loadJson(DATA.site)
  .then((site) => {
    if (site.buybackEndpoint) document.getElementById('sheet-note')?.removeAttribute('hidden')
  })
  .catch(() => {})

/** Where the repo probably is: data/site.json, else guessed from a github.io address. */
async function defaultRepo() {
  const site = await loadJson(DATA.site).catch(() => ({}))
  const guess = { owner: '', name: '', branch: 'main', ...site.repo }
  const host = location.hostname.match(/^([^.]+)\.github\.io$/)
  if (host) {
    guess.owner = host[1]
    const first = location.pathname.split('/').filter(Boolean)[0]
    if (first && !first.endsWith('.html')) guess.name = first
  }
  return guess
}

async function showConnect(prefill) {
  $('editor-view').hidden = true
  $('connect-view').hidden = false
  $('publish-bar').hidden = true
  renderConn()
  const form = $('connect-form')
  const repo = prefill ?? (await defaultRepo())
  form.owner.value = repo.owner ?? ''
  form.name.value = repo.name ?? ''
  form.branch.value = repo.branch || 'main'
}

$('connect-form').addEventListener('submit', async (e) => {
  e.preventDefault()
  const f = e.target
  const creds = {
    owner: f.owner.value.trim(),
    name: f.name.value.trim(),
    branch: f.branch.value.trim() || 'main',
    token: f.token.value.trim(),
  }
  const btn = f.querySelector('[type=submit]')
  btn.disabled = true
  btn.innerHTML = '<span class="spinner"></span>Connecting'
  try {
    await connect(creds)
    storeCreds(creds, f.remember.checked)
    f.token.value = ''
    toast(`Connected to ${creds.owner}/${creds.name}`, 'success')
  } catch (err) {
    toast(err.message, 'error')
  } finally {
    btn.disabled = false
    btn.textContent = 'Connect'
  }
})

$('offline').addEventListener('click', async () => {
  const [inventory, buyback, site] = await Promise.all([
    loadJson(DATA.inventory).catch(() => ({ items: [] })),
    loadJson(DATA.buyback).catch(() => ({})),
    loadJson(DATA.site).catch(() => ({})),
  ])
  state.mode = 'offline'
  state.repo = null
  start({ inventory, buyback, site })
})

async function connect(creds) {
  const repo = new GitHubRepo(creds)
  await repo.verify()
  const [inventory, buyback, site] = await Promise.all([
    repo.readJson(DATA.inventory),
    repo.readJson(DATA.buyback),
    repo.readJson(DATA.site),
  ])
  state.mode = 'github'
  state.repo = repo
  start({ inventory, buyback, site })
}

function start(data) {
  data.inventory.items ??= []
  data.site.contact ??= {}
  data.site.repo ??= {}
  state.original = clone(data)
  state.data = clone(data)
  state.images.clear()
  state.removedImages.clear()
  state.selected.clear()
  $('connect-view').hidden = true
  $('editor-view').hidden = false
  renderConn()
  renderAll()
}

function renderConn() {
  const el = $('conn')
  if (state.mode === 'github') {
    el.innerHTML = `
      <span class="status status-available">Connected to ${escapeHtml(state.repo.owner)}/${escapeHtml(state.repo.name)}</span>
      <button class="btn btn-ghost btn-sm" type="button" id="disconnect">Disconnect</button>`
    $('disconnect').addEventListener('click', () => {
      if (isDirty() && !confirm('You have unpublished changes. Disconnect and lose them?')) return
      forgetCreds()
      state.mode = null
      showConnect({ owner: state.repo.owner, name: state.repo.name, branch: state.repo.branch })
    })
  } else if (state.mode === 'offline') {
    el.innerHTML = `
      <span class="status status-reserved">Offline: changes download as files</span>
      <button class="btn btn-secondary btn-sm" type="button" id="go-connect">Connect GitHub</button>`
    $('go-connect').addEventListener('click', () => {
      if (isDirty() && !confirm('You have unsaved changes. Leave them?')) return
      state.mode = null
      showConnect()
    })
  } else {
    el.innerHTML = ''
  }
}

/* ---------------- Tabs ---------------- */

document.querySelector('.tabs').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tab]')
  if (!b) return
  state.tab = b.dataset.tab
  for (const t of document.querySelectorAll('[data-tab]')) t.setAttribute('aria-pressed', String(t === b))
  for (const p of document.querySelectorAll('[data-panel]')) p.hidden = p.dataset.panel !== state.tab
})

function renderAll() {
  renderInventory()
  renderBuyback()
  renderSettings()
  updateDirty()
}

/* ---------------- Inventory ---------------- */

const items = () => state.data.inventory.items

function imageSrc(path) {
  if (!path) return ''
  return state.images.get(path)?.dataUrl ?? state.previews.get(path) ?? path
}

function thumb(item) {
  const src = item.thumb || imageSrc(item.image)
  return src
    ? `<img src="${escapeHtml(src)}" alt="" loading="lazy" referrerpolicy="no-referrer">`
    : '<div class="placeholder-art" aria-hidden="true"><span></span></div>'
}

function filteredItems() {
  const q = $('inv-q').value.trim().toLowerCase()
  const status = $('inv-status').value
  return items().filter((i) => {
    if (status && i.status !== status) return false
    if (!q) return true
    const hay = [i.name, i.set, i.number, i.grade, i.notes].join(' ').toLowerCase()
    return q.split(/\s+/).every((w) => hay.includes(w))
  })
}

function renderInventory() {
  const list = filteredItems()
  const originalIds = new Set(state.original.inventory.items.map((i) => i.id))
  $('inv-count').textContent = `${list.length} of ${items().length} listings`
  $('inv-list').innerHTML = list.length
    ? list
        .map(
          (i) => `
      <div class="inv-row${originalIds.has(i.id) ? '' : ' is-new'}" data-id="${escapeHtml(i.id)}">
        <input type="checkbox" aria-label="Select ${escapeHtml(i.name)}" data-select ${state.selected.has(i.id) ? 'checked' : ''}>
        <div class="inv-thumb">${thumb(i)}</div>
        <div class="inv-name">
          <strong>${escapeHtml(i.name)}</strong>
          <small>${escapeHtml([i.grade || i.condition, i.set, i.number && `#${i.number}`].filter(Boolean).join(' · '))}</small>
        </div>
        <label><span class="mini-label">Price</span><span class="price-input"><input class="input" type="number" min="0" step="0.01" inputmode="decimal" data-field="price" value="${escapeHtml(i.price ?? '')}" aria-label="Price"></span></label>
        <label><span class="mini-label">Qty</span><input class="input" type="number" min="0" step="1" inputmode="numeric" data-field="qty" value="${escapeHtml(i.qty ?? 1)}" aria-label="Quantity"></label>
        <label><span class="mini-label">Status</span><select class="select" data-field="status" aria-label="Status">
          ${STATUSES.map((s) => `<option value="${s.code}"${s.code === i.status ? ' selected' : ''}>${s.label}</option>`).join('')}
        </select></label>
        <div class="row-actions">
          <button class="btn btn-ghost btn-icon" type="button" data-edit aria-label="Edit ${escapeHtml(i.name)}">${ICONS.edit}</button>
          <button class="btn btn-ghost btn-icon" type="button" data-delete aria-label="Delete ${escapeHtml(i.name)}">${ICONS.trash}</button>
        </div>
      </div>`,
        )
        .join('')
    : `<div class="empty-state">${items().length ? 'No listings match.' : 'No cards yet. Add your first one.'}</div>`
  renderBulk()
}

$('inv-q').addEventListener('input', renderInventory)
$('inv-status').addEventListener('change', renderInventory)

const rowItem = (el) => items().find((i) => i.id === el.closest('.inv-row')?.dataset.id)

// Quick edits right in the list.
$('inv-list').addEventListener('change', (e) => {
  const item = rowItem(e.target)
  if (!item) return
  if (e.target.matches('[data-select]')) {
    e.target.checked ? state.selected.add(item.id) : state.selected.delete(item.id)
    renderBulk()
    return
  }
  const field = e.target.dataset.field
  if (!field) return
  if (field === 'price') item.price = e.target.value === '' ? null : Number(e.target.value)
  else if (field === 'qty') item.qty = Math.max(0, parseInt(e.target.value, 10) || 0)
  else item[field] = e.target.value
  if (field === 'qty' && item.qty === 0 && item.status === 'available') {
    item.status = 'sold'
    e.target.closest('.inv-row').querySelector('[data-field=status]').value = 'sold'
  }
  updateDirty()
})

$('inv-list').addEventListener('click', (e) => {
  const item = rowItem(e.target)
  if (!item) return
  if (e.target.closest('[data-edit]')) openItem(item)
  if (e.target.closest('[data-delete]')) {
    if (confirm(`Delete “${item.name}”? You can still discard this before publishing.`)) {
      removeItems([item.id])
    }
  }
})

function renderBulk() {
  // Forget selections that are no longer in the list.
  for (const id of state.selected) if (!items().some((i) => i.id === id)) state.selected.delete(id)
  $('bulk').hidden = state.selected.size === 0
  $('bulk-count').textContent = `${state.selected.size} selected`
}

$('bulk').addEventListener('click', (e) => {
  const action = e.target.closest('[data-bulk]')?.dataset.bulk
  if (!action) return
  const ids = [...state.selected]
  if (action === 'delete') {
    if (!confirm(`Delete ${ids.length} listings?`)) return
    removeItems(ids)
  } else {
    for (const i of items()) if (state.selected.has(i.id)) i.status = action
    toast(`Marked ${ids.length} as ${action}`)
  }
  state.selected.clear()
  renderInventory()
  updateDirty()
})

function forgetImage(path) {
  if (!path) return
  if (state.images.has(path)) state.images.delete(path)
  else if (path.startsWith('images/cards/')) state.removedImages.add(path)
}

function removeItems(ids) {
  const set = new Set(ids)
  for (const i of items()) if (set.has(i.id)) forgetImage(i.image)
  state.data.inventory.items = items().filter((i) => !set.has(i.id))
  renderInventory()
  updateDirty()
}

function newId(name) {
  const slug = String(name || 'card')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40)
  return `${slug || 'card'}-${Math.random().toString(36).slice(2, 6)}`
}

/* ---------------- Add / edit dialog ---------------- */

const dialog = $('item-dialog')
const form = $('item-form')
let editing = null // { item, isNew, pendingImage: {path, base64, dataUrl} | null | undefined (unchanged), removePhoto }

$('add').addEventListener('click', () =>
  openItem(
    {
      id: '',
      name: '',
      set: '',
      number: '',
      language: 'EN',
      category: 'Single',
      condition: 'NM',
      grade: '',
      price: null,
      qty: 1,
      status: 'available',
      featured: false,
      image: '',
      notes: '',
      added: today(),
    },
    true,
  ),
)

function options(list, value) {
  return list
    .map((o) => {
      const [v, label] = typeof o === 'string' ? [o, o] : [o.code, `${o.code} · ${o.label}`]
      return `<option value="${escapeHtml(v)}"${v === value ? ' selected' : ''}>${escapeHtml(label)}</option>`
    })
    .join('')
}

function openItem(item, isNew = false) {
  editing = { item, isNew, pendingImage: undefined }
  const src = imageSrc(item.image)
  const sets = [...new Set(items().map((i) => i.set).filter(Boolean))].sort()
  form.innerHTML = `
    <div class="photo-side">
      <label class="dropzone" id="drop">
        <input type="file" accept="image/*" id="photo" hidden>
        ${src ? `<img src="${escapeHtml(src)}" alt="" referrerpolicy="no-referrer">` : ''}
        <div>${ICONS.upload}<div>Add a photo</div><div class="faint" style="font-size:.75rem;margin-top:4px">Tap to take or choose one,<br>or drop it here</div></div>
      </label>
      <button class="btn btn-ghost btn-sm" type="button" id="remove-photo" ${src ? '' : 'hidden'}>Remove photo</button>
    </div>
    <div class="form-side">
      <button class="btn btn-icon modal-close" type="submit" value="cancel" formnovalidate aria-label="Close">${ICONS.close}</button>
      <h2>${isNew ? 'Add a card' : 'Edit listing'}</h2>
      <label class="field"><span>Name *</span><input class="input" name="name" required value="${escapeHtml(item.name)}" placeholder="e.g. Charizard ex"></label>
      <div class="form-grid three">
        <label class="field"><span>Set</span><input class="input" name="set" list="set-list" value="${escapeHtml(item.set)}"></label>
        <label class="field"><span>Number</span><input class="input" name="number" value="${escapeHtml(item.number)}" placeholder="223/197"></label>
        <label class="field"><span>Language</span><select class="select" name="language">${options(LANGUAGES, item.language)}</select></label>
      </div>
      <datalist id="set-list">${sets.map((s) => `<option value="${escapeHtml(s)}">`).join('')}</datalist>
      <div class="form-grid three">
        <label class="field"><span>Type</span><select class="select" name="category">${options(CATEGORIES, item.category)}</select></label>
        <label class="field"><span>Condition</span><select class="select" name="condition"><option value="">—</option>${options(CONDITIONS, item.condition)}</select></label>
        <label class="field"><span>Grade</span><input class="input" name="grade" value="${escapeHtml(item.grade)}" placeholder="PSA 10"></label>
      </div>
      <div class="form-grid three">
        <label class="field"><span>Price (S$)</span><input class="input" name="price" type="number" min="0" step="0.01" inputmode="decimal" value="${escapeHtml(item.price ?? '')}" placeholder="Leave blank for “Ask”"></label>
        <label class="field"><span>Quantity</span><input class="input" name="qty" type="number" min="0" step="1" inputmode="numeric" value="${escapeHtml(item.qty ?? 1)}"></label>
        <label class="field"><span>Status</span><select class="select" name="status">${STATUSES.map((s) => `<option value="${s.code}"${s.code === item.status ? ' selected' : ''}>${s.label}</option>`).join('')}</select></label>
      </div>
      <label class="field"><span>Carousell link</span><input class="input" name="url" type="url" value="${escapeHtml(item.url ?? '')}" placeholder="https://www.carousell.sg/p/…"></label>
      <label class="field"><span>Notes</span><textarea class="textarea" name="notes" placeholder="Anything a buyer should know">${escapeHtml(item.notes)}</textarea></label>
      <div class="form-grid two">
        <label class="field"><span>Date listed</span><input class="input" name="added" type="date" value="${escapeHtml(item.added || today())}"></label>
        <label class="toggle" style="align-self:end;padding-bottom:10px"><input type="checkbox" name="featured" ${item.featured ? 'checked' : ''}> Mark as hot</label>
      </div>
      <div class="form-actions">
        <button class="btn btn-primary" type="submit" value="save">${isNew ? 'Add to inventory' : 'Save changes'}</button>
        <button class="btn btn-ghost" type="submit" value="cancel" formnovalidate>Cancel</button>
      </div>
    </div>`

  const drop = form.querySelector('#drop')
  const input = form.querySelector('#photo')
  input.addEventListener('change', () => input.files[0] && takePhoto(input.files[0]))
  drop.addEventListener('dragover', (e) => {
    e.preventDefault()
    drop.classList.add('is-over')
  })
  drop.addEventListener('dragleave', () => drop.classList.remove('is-over'))
  drop.addEventListener('drop', (e) => {
    e.preventDefault()
    drop.classList.remove('is-over')
    const file = e.dataTransfer.files[0]
    if (file) takePhoto(file)
  })
  form.querySelector('#remove-photo').addEventListener('click', () => {
    editing.pendingImage = null
    drop.querySelector('img')?.remove()
    form.querySelector('#remove-photo').hidden = true
  })
  dialog.showModal()
  if (isNew) form.name.focus()
}

/** Shrinks a photo to at most 1200px tall and re-encodes it, so the repo and pages stay fast. */
async function compress(file) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(async () => {
    const img = new Image()
    img.src = URL.createObjectURL(file)
    await img.decode()
    return img
  })
  const scale = Math.min(1, 1200 / bitmap.height, 1200 / bitmap.width)
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  let blob = await new Promise((r) => canvas.toBlob(r, 'image/webp', 0.85))
  let ext = 'webp'
  if (!blob || blob.type !== 'image/webp') {
    blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.85))
    ext = 'jpg'
  }
  const bytes = new Uint8Array(await blob.arrayBuffer())
  const dataUrl = await new Promise((r) => {
    const fr = new FileReader()
    fr.onload = () => r(fr.result)
    fr.readAsDataURL(blob)
  })
  return { base64: bytesToBase64(bytes), dataUrl, ext, size: blob.size }
}

async function takePhoto(file) {
  if (!file.type.startsWith('image/')) {
    toast('That file is not an image.', 'error')
    return
  }
  const drop = form.querySelector('#drop')
  drop.style.opacity = 0.6
  try {
    const { base64, dataUrl, ext } = await compress(file)
    editing.pendingImage = { base64, dataUrl, ext }
    let img = drop.querySelector('img')
    if (!img) {
      img = document.createElement('img')
      img.alt = ''
      drop.prepend(img)
    }
    img.src = dataUrl
    form.querySelector('#remove-photo').hidden = false
  } catch {
    toast('Could not read that photo. Try a JPEG or PNG.', 'error')
  } finally {
    drop.style.opacity = ''
  }
}

dialog.addEventListener('close', () => {
  if (dialog.returnValue !== 'save' || !editing) {
    editing = null
    return
  }
  const f = form
  const { item, isNew, pendingImage } = editing
  const updated = {
    ...item,
    name: f.name.value.trim(),
    set: f.set.value.trim(),
    number: f.number.value.trim(),
    language: f.language.value,
    category: f.category.value,
    condition: f.condition.value,
    grade: f.grade.value.trim(),
    price: f.price.value === '' ? null : Number(f.price.value),
    qty: Math.max(0, parseInt(f.qty.value, 10) || 0),
    status: f.status.value,
    featured: f.featured.checked,
    notes: f.notes.value.trim(),
    url: f.url.value.trim(),
    added: f.added.value || today(),
  }
  if (!updated.name) return
  if (isNew) updated.id = newId(updated.name)
  if (updated.grade && updated.category === 'Single') updated.category = 'Graded'

  if (pendingImage === null) {
    forgetImage(item.image)
    updated.image = ''
    updated.thumb = ''
  } else if (pendingImage) {
    forgetImage(item.image)
    const path = `images/cards/${updated.id}-${Date.now().toString(36)}.${pendingImage.ext}`
    state.images.set(path, pendingImage)
    state.previews.set(path, pendingImage.dataUrl)
    updated.image = path
    updated.thumb = ''
  }

  if (isNew) items().unshift(updated)
  else Object.assign(item, updated)
  editing = null
  renderInventory()
  updateDirty()
  toast(isNew ? `Added ${updated.name}` : `Updated ${updated.name}`)
})

/* ---------------- CSV ---------------- */

$('import').addEventListener('change', async (e) => {
  const file = e.target.files[0]
  e.target.value = ''
  if (!file) return
  try {
    const rows = csvToItems(await file.text())
    let added = 0
    let updatedCount = 0
    for (const row of rows) {
      if (!row.name) continue
      const existing = row.id && items().find((i) => i.id === row.id)
      const clean = normaliseRow(row, existing)
      if (existing) {
        Object.assign(existing, clean)
        updatedCount++
      } else {
        items().unshift(clean)
        added++
      }
    }
    renderInventory()
    updateDirty()
    toast(`Imported ${added} new and updated ${updatedCount} listings. Check them, then publish.`, 'success')
  } catch (err) {
    toast(err.message, 'error')
  }
})

function normaliseRow(row, existing) {
  const base = existing ?? {
    id: newId(row.name),
    set: '',
    number: '',
    language: 'EN',
    category: 'Single',
    condition: 'NM',
    grade: '',
    price: null,
    qty: 1,
    status: 'available',
    featured: false,
    image: '',
    notes: '',
    added: today(),
  }
  const out = { ...base }
  for (const [k, v] of Object.entries(row)) {
    if (k === 'id' || v === undefined) continue
    if (k === 'price') out.price = v === '' ? null : Number(String(v).replace(/[^\d.]/g, '')) || null
    else if (k === 'qty') out.qty = v === '' ? 1 : Math.max(0, parseInt(v, 10) || 0)
    else if (k === 'featured') out.featured = /^(1|true|yes|y|hot)$/i.test(v)
    else if (k === 'status') out.status = STATUSES.some((s) => s.code === v.toLowerCase()) ? v.toLowerCase() : out.status
    else if (k === 'condition') out.condition = v.toUpperCase()
    else if (k === 'category') {
      const match = CATEGORIES.find((c) => c.toLowerCase() === v.toLowerCase().replace(/s$/, ''))
      out.category = match ?? out.category
    } else out[k] = v
  }
  if (out.grade && out.category === 'Single') out.category = 'Graded'
  return out
}

function download(name, content, type) {
  const blob = content instanceof Blob ? content : new Blob([content], { type })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

$('export').addEventListener('click', () => {
  download(`seftcg-inventory-${today()}.csv`, '﻿' + itemsToCsv(items()), 'text/csv;charset=utf-8')
})

/* ---------------- Buyback & settings forms ---------------- */

function getPath(obj, path) {
  return path.split('.').reduce((o, k) => o?.[k], obj)
}

function setPath(obj, path, value) {
  const keys = path.split('.')
  const last = keys.pop()
  const target = keys.reduce((o, k) => (o[k] ??= {}), obj)
  target[last] = value
}

function bindForm(formEl, root) {
  formEl.addEventListener('input', (e) => {
    const path = e.target.dataset.path
    if (!path) return
    let value = e.target.value
    if (e.target.type === 'number') value = value === '' ? null : Number(value)
    if (e.target.dataset.lines !== undefined) value = value.split('\n').map((l) => l.trim()).filter(Boolean)
    setPath(root(), path, value)
    updateDirty()
  })
}

function textField(label, path, root, attrs = '') {
  const v = getPath(root, path)
  return `<label class="field"><span>${label}</span><input class="input" data-path="${path}" value="${escapeHtml(v ?? '')}" ${attrs}></label>`
}

const REPEATS = {
  rates: {
    title: 'Buyback rates',
    blank: { title: '', rate: '', description: '' },
    fields: (n, r) => `
      <div class="form-grid two">
        ${textField('Title', `rates.${n}.title`, r)}
        ${textField('Rate', `rates.${n}.rate`, r, 'placeholder="Up to 80%"')}
      </div>
      ${textField('Description', `rates.${n}.description`, r)}`,
  },
  wanted: {
    title: 'Buyback list',
    blank: { name: '', set: '', offer: null, note: '' },
    fields: (n, r) => `
      <div class="form-grid three">
        ${textField('Card', `wanted.${n}.name`, r)}
        ${textField('Set', `wanted.${n}.set`, r)}
        ${textField('Offer (S$)', `wanted.${n}.offer`, r, 'type="number" min="0" step="0.01" inputmode="decimal"')}
      </div>
      ${textField('Note', `wanted.${n}.note`, r, 'placeholder="e.g. Near Mint, raw"')}`,
  },
  steps: {
    title: 'How it works',
    blank: { title: '', body: '' },
    fields: (n, r) => `${textField('Step', `steps.${n}.title`, r)}${textField('Details', `steps.${n}.body`, r)}`,
  },
}

function renderBuyback() {
  const b = state.data.buyback
  for (const key of Object.keys(REPEATS)) b[key] ??= []
  b.terms ??= []
  const el = $('buyback-form')
  el.innerHTML = `
    <div class="panel stack">
      <div class="section-title"><h2>Introduction</h2></div>
      <label class="field"><span>Shown at the top of the Buyback page</span><textarea class="textarea" data-path="intro">${escapeHtml(b.intro ?? '')}</textarea></label>
      ${textField('Headline rate (shown on the home page)', 'headlineRate', b, 'placeholder="Up to 80%"')}
    </div>
    ${Object.entries(REPEATS)
      .map(
        ([key, cfg]) => `
      <div class="panel stack">
        <div class="section-title"><h2>${cfg.title}</h2><button class="btn btn-secondary btn-sm" type="button" data-add="${key}">${ICONS.plus}Add</button></div>
        <div class="repeat">
          ${
            b[key].length
              ? b[key]
                  .map(
                    (_, n) => `
            <div class="repeat-row">
              <div class="stack" style="gap:10px">${cfg.fields(n, b)}</div>
              <button class="btn btn-ghost btn-icon" type="button" data-remove="${key}.${n}" aria-label="Remove">${ICONS.trash}</button>
            </div>`,
                  )
                  .join('')
              : '<p class="faint">Nothing here yet.</p>'
          }
        </div>
      </div>`,
      )
      .join('')}
    <div class="panel stack">
      <div class="section-title"><h2>Good to know</h2></div>
      <label class="field"><span>One point per line</span><textarea class="textarea" data-path="terms" data-lines style="min-height:140px">${escapeHtml(b.terms.join('\n'))}</textarea></label>
    </div>`
}

bindForm($('buyback-form'), () => state.data.buyback)
$('buyback-form').addEventListener('click', (e) => {
  const add = e.target.closest('[data-add]')?.dataset.add
  const remove = e.target.closest('[data-remove]')?.dataset.remove
  const b = state.data.buyback
  if (add) b[add].push(clone(REPEATS[add].blank))
  if (remove) {
    const [key, n] = remove.split('.')
    b[key].splice(Number(n), 1)
  }
  if (add || remove) {
    renderBuyback()
    updateDirty()
  }
})

function renderSettings() {
  const s = state.data.site
  $('settings-form').innerHTML = `
    <div class="panel stack">
      <div class="section-title"><h2>How customers reach you</h2></div>
      <p class="faint">Every listing gets a button for each of these. Leave any you don't use blank.</p>
      <div class="form-grid two">
        ${textField('WhatsApp number', 'contact.whatsapp', s, 'inputmode="tel" placeholder="6591234567"')}
        ${textField('Telegram username', 'contact.telegram', s, 'placeholder="@seftcg"')}
        ${textField('Instagram username', 'contact.instagram', s, 'placeholder="@seftcg"')}
        ${textField('Carousell username', 'contact.carousell', s, 'placeholder="seftcg"')}
        ${textField('Email', 'contact.email', s, 'type="email"')}
        ${textField('Location', 'location', s, 'placeholder="Singapore"')}
      </div>
    </div>
    <div class="panel stack">
      <div class="section-title"><h2>Buyback requests</h2></div>
      <p class="faint">The Web app URL of your Google Apps Script. Requests from the quote form on the Buyback page go to your private Google Sheet. Leave blank to hide the form.</p>
      ${textField('Quote form address', 'buybackEndpoint', s, 'type="url" placeholder="https://script.google.com/macros/s/…/exec"')}
    </div>
    <div class="panel stack">
      <div class="section-title"><h2>Repo</h2></div>
      <p class="faint">Where this page saves to. You shouldn't need to change these.</p>
      <div class="form-grid three">
        ${textField('Owner', 'repo.owner', s)}
        ${textField('Repo', 'repo.name', s)}
        ${textField('Branch', 'repo.branch', s)}
      </div>
    </div>`
}

bindForm($('settings-form'), () => state.data.site)

/* ---------------- Changes & publishing ---------------- */

function changes() {
  const before = new Map(state.original.inventory.items.map((i) => [i.id, JSON.stringify(i)]))
  const after = new Map(items().map((i) => [i.id, JSON.stringify(i)]))
  let added = 0
  let edited = 0
  let removed = 0
  for (const [id, json] of after) {
    if (!before.has(id)) added++
    else if (before.get(id) !== json) edited++
  }
  for (const id of before.keys()) if (!after.has(id)) removed++
  const orderChanged = !added && !removed && !edited && [...before.keys()].join() !== [...after.keys()].join()
  return {
    added,
    edited,
    removed,
    inventory: added + edited + removed > 0 || orderChanged,
    buyback: JSON.stringify(state.data.buyback) !== JSON.stringify(state.original.buyback),
    site: JSON.stringify(state.data.site) !== JSON.stringify(state.original.site),
  }
}

function isDirty() {
  if (!state.data) return false
  const c = changes()
  return c.inventory || c.buyback || c.site
}

function updateDirty() {
  const c = changes()
  const parts = []
  if (c.added) parts.push(`${c.added} added`)
  if (c.edited) parts.push(`${c.edited} edited`)
  if (c.removed) parts.push(`${c.removed} removed`)
  if (c.buyback) parts.push('buyback updated')
  if (c.site) parts.push('settings updated')
  const dirty = c.inventory || c.buyback || c.site
  $('publish-bar').hidden = !dirty
  $('dirty-label').textContent = `Unpublished: ${parts.join(', ') || 'order changed'}`
  $('publish').textContent = state.mode === 'github' ? 'Publish' : 'Download files'
}

window.addEventListener('beforeunload', (e) => {
  if (isDirty()) e.preventDefault()
})

$('discard').addEventListener('click', () => {
  if (!confirm('Throw away all unpublished changes?')) return
  state.data = clone(state.original)
  state.images.clear()
  state.removedImages.clear()
  state.selected.clear()
  renderAll()
})

$('publish').addEventListener('click', async () => {
  const c = changes()
  const json = (v) => JSON.stringify(v, null, 2) + '\n'
  if (c.inventory) state.data.inventory.updated = today()

  // Only photos still used by a listing are uploaded.
  const used = new Set(items().map((i) => i.image))
  const photos = [...state.images].filter(([path]) => used.has(path))

  if (state.mode !== 'github') {
    if (c.inventory) download('inventory.json', json(state.data.inventory), 'application/json')
    if (c.buyback) download('buyback.json', json(state.data.buyback), 'application/json')
    if (c.site) download('site.json', json(state.data.site), 'application/json')
    for (const [path, img] of photos) {
      const blob = await (await fetch(img.dataUrl)).blob()
      download(path.split('/').pop(), blob)
    }
    toast(
      `Downloaded. Upload the .json files to the repo's data/ folder${photos.length ? ' and the photos to images/cards/' : ''}.`,
      'success',
    )
    return
  }

  const files = []
  if (c.inventory) files.push({ path: DATA.inventory, base64: textToBase64(json(state.data.inventory)) })
  if (c.buyback) files.push({ path: DATA.buyback, base64: textToBase64(json(state.data.buyback)) })
  if (c.site) files.push({ path: DATA.site, base64: textToBase64(json(state.data.site)) })
  for (const [path, img] of photos) files.push({ path, base64: img.base64 })

  const bits = []
  if (c.added) bits.push(`${c.added} added`)
  if (c.edited) bits.push(`${c.edited} edited`)
  if (c.removed) bits.push(`${c.removed} removed`)
  const message = [
    c.inventory ? `Update inventory${bits.length ? ` (${bits.join(', ')})` : ''}` : '',
    c.buyback ? 'Update buyback' : '',
    c.site ? 'Update settings' : '',
  ]
    .filter(Boolean)
    .join('; ')

  const btn = $('publish')
  btn.disabled = true
  btn.innerHTML = '<span class="spinner"></span>Publishing'
  try {
    await state.repo.commit(message, files, [...state.removedImages])
    state.original = clone(state.data)
    state.images.clear()
    state.removedImages.clear()
    renderInventory()
    updateDirty()
    toast('Published! The site updates in about a minute.', 'success')
  } catch (err) {
    toast(err.message, 'error')
  } finally {
    btn.disabled = false
    updateDirty()
  }
})

/* ---------------- Start ---------------- */

const creds = savedCreds()
if (creds?.token) {
  try {
    await connect(creds)
  } catch (err) {
    toast(err.message, 'error')
    await showConnect(creds)
  }
} else {
  await showConnect()
}
