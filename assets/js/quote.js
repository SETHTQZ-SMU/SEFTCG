// The buyback quote form. Photos are shrunk in the browser, then the whole request is sent to the
// Google Apps Script set in data/site.json (`buybackEndpoint`), which saves it to SEFTCG's private
// Google Sheet and Drive folder. Nothing is stored on this website.

import { ICONS, escapeHtml } from './common.js'

const LIMITS = { photos: 10, certs: 8 }
const MAX_SIDE = 1600

/** Shrinks a photo to at most 1600px on its longest side and re-encodes it as JPEG. */
export async function shrink(file) {
  let source
  try {
    source = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    source = new Image()
    source.src = URL.createObjectURL(file)
    await source.decode()
  }
  const w = source.width
  const h = source.height
  const scale = Math.min(1, MAX_SIDE / Math.max(w, h))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(w * scale)
  canvas.height = Math.round(h * scale)
  canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height)
  const dataUrl = canvas.toDataURL('image/jpeg', 0.85)
  return { type: 'image/jpeg', data: dataUrl.slice(dataUrl.indexOf(',') + 1), preview: dataUrl }
}

export function makeUploader(el, key, onChange) {
  const files = []
  el.innerHTML = `
    <div class="thumbs"></div>
    <label class="drop" tabindex="0">
      <input type="file" accept="image/*" multiple hidden>
      ${ICONS.upload}
      <span><strong>Add photos</strong><small>Tap to take or choose, or drop them here</small></span>
    </label>`
  const thumbs = el.querySelector('.thumbs')
  const drop = el.querySelector('.drop')
  const input = drop.querySelector('input')

  function render() {
    thumbs.innerHTML = files
      .map(
        (f, i) => `
        <figure class="thumb">
          ${f.preview ? `<img src="${f.preview}" alt="Photo ${i + 1}">` : '<span class="spinner"></span>'}
          <button type="button" class="thumb-remove" data-i="${i}" aria-label="Remove photo ${i + 1}">${ICONS.close}</button>
        </figure>`,
      )
      .join('')
    drop.hidden = files.length >= LIMITS[key]
    onChange()
  }

  async function add(list) {
    const images = [...list].filter((f) => f.type.startsWith('image/') || /\.(heic|heif)$/i.test(f.name))
    const room = LIMITS[key] - files.length
    for (const file of images.slice(0, room)) {
      const entry = { preview: '' }
      files.push(entry)
      render()
      try {
        Object.assign(entry, await shrink(file))
      } catch {
        files.splice(files.indexOf(entry), 1)
        el.dispatchEvent(new CustomEvent('photo-error', { bubbles: true }))
      }
      render()
    }
  }

  input.addEventListener('change', () => {
    add(input.files)
    input.value = ''
  })
  drop.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      input.click()
    }
  })
  drop.addEventListener('dragover', (e) => {
    e.preventDefault()
    drop.classList.add('is-over')
  })
  drop.addEventListener('dragleave', () => drop.classList.remove('is-over'))
  drop.addEventListener('drop', (e) => {
    e.preventDefault()
    drop.classList.remove('is-over')
    add(e.dataTransfer.files)
  })
  thumbs.addEventListener('click', (e) => {
    const b = e.target.closest('.thumb-remove')
    if (!b) return
    files.splice(Number(b.dataset.i), 1)
    render()
  })
  render()

  return {
    get ready() {
      return files.filter((f) => f.data)
    },
    get busy() {
      return files.some((f) => !f.data)
    },
    clear() {
      files.length = 0
      render()
    },
  }
}

/** People often paste a link or include the @; keep just the username. */
export const cleanHandle = (v) =>
  String(v)
    .trim()
    .replace(/^https?:\/\/(www\.)?(t\.me|telegram\.me|instagram\.com)\//i, '')
    .replace(/[/?#].*$/, '')
    .replace(/^@/, '')

export function setupQuoteForm(endpoint) {
  const form = document.getElementById('quote-form')
  const done = document.getElementById('quote-done')
  if (!endpoint) return false
  form.hidden = false

  const status = document.getElementById('quote-status')
  const submit = document.getElementById('quote-submit')
  const handle = form.handle
  const label = document.getElementById('handle-label')
  const certsReq = document.getElementById('certs-req')

  const setError = (name, message) => {
    const el = form.querySelector(`[data-error="${name}"]`)
    if (el) el.textContent = message || ''
  }

  const uploaders = {}
  const changed = () => {
    if (uploaders.photos?.ready.length) setError('photos')
    if (uploaders.certs?.ready.length) setError('certs')
  }
  for (const el of form.querySelectorAll('[data-uploader]')) {
    uploaders[el.dataset.uploader] = makeUploader(el, el.dataset.uploader, changed)
  }
  form.addEventListener('photo-error', () => {
    status.textContent = "One photo couldn't be read. Try a JPEG or PNG."
  })

  const via = () => form.via.value
  const graded = () => [...form.querySelectorAll('[name=selling]:checked')].some((c) => c.value === 'Graded slabs')

  function syncVia() {
    const name = via() === 'instagram' ? 'Instagram' : 'Telegram'
    label.textContent = `${name} username`
    handle.placeholder = via() === 'instagram' ? 'your.instagram' : 'yourtelegram'
  }
  function syncCerts() {
    certsReq.hidden = !graded()
    if (!graded()) setError('certs')
  }
  // A field's error clears as soon as it is edited.
  form.addEventListener('input', (e) => {
    if (e.target.name === 'handle' || e.target.name === 'cards') setError(e.target.name)
    status.textContent = ''
    status.classList.remove('is-error')
  })
  form.addEventListener('change', (e) => {
    if (e.target.name === 'via') {
      syncVia()
      setError('handle')
    }
    if (e.target.name === 'selling') {
      syncCerts()
      setError('selling')
    }
  })
  syncVia()
  syncCerts()

  function validate() {
    let first = null
    const fail = (name, message, focusEl) => {
      setError(name, message)
      first ??= focusEl
    }
    ;['handle', 'selling', 'cards', 'photos', 'certs'].forEach((n) => setError(n))

    const h = cleanHandle(handle.value)
    if (!h) fail('handle', `Enter your ${via() === 'instagram' ? 'Instagram' : 'Telegram'} username so we can reply.`, handle)
    else if (!/^[A-Za-z0-9._]{3,32}$/.test(h)) fail('handle', 'Usernames only use letters, numbers, dots and underscores.', handle)

    if (!form.querySelector('[name=selling]:checked')) fail('selling', 'Pick at least one.', form.querySelector('[name=selling]'))
    if (!form.cards.value.trim()) fail('cards', 'List the cards you want a quote on.', form.cards)
    if (!uploaders.photos.ready.length) fail('photos', 'Add at least one photo of your cards.', form.querySelector('[data-uploader=photos] .drop'))
    if (graded() && !uploaders.certs.ready.length) {
      fail('certs', 'Add a photo of the certificate or slab label for your graded cards.', form.querySelector('[data-uploader=certs] .drop'))
    }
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

    const payload = {
      via: via(),
      handle: cleanHandle(handle.value),
      selling: [...form.querySelectorAll('[name=selling]:checked')].map((c) => c.value),
      cards: form.cards.value.trim(),
      payment: form.payment.value,
      notes: form.notes.value.trim(),
      website: form.website.value,
      photos: uploaders.photos.ready.map(({ type, data }) => ({ type, data })),
      certs: uploaders.certs.ready.map(({ type, data }) => ({ type, data })),
      page: location.href,
    }

    submit.disabled = true
    submit.innerHTML = '<span class="spinner"></span>Sending…'
    try {
      // text/plain keeps this a "simple" request, which Google Apps Script accepts from any site.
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
      submit.textContent = 'Send for a quote'
    }
  })

  document.getElementById('quote-again').addEventListener('click', () => {
    form.reset()
    uploaders.photos.clear()
    uploaders.certs.clear()
    syncVia()
    syncCerts()
    status.textContent = ''
    done.hidden = true
    form.hidden = false
    handle.focus()
  })
  return true
}
