// A listing as a tile, and the detail dialog it opens. Used by the home page and the shop.

import {
  ICONS,
  conditionLabel,
  contactButtons,
  copyText,
  escapeHtml,
  formatPrice,
  plainPrice,
  statusLabel,
} from './common.js'

/** Photo for a listing. `small` picks the thumbnail when there is one. */
export function photo(item, { small = false, eager = false } = {}) {
  const src = (small && item.thumb) || item.image
  if (src) {
    return `<img src="${escapeHtml(src)}" alt="${escapeHtml(item.name)}" ${eager ? '' : 'loading="lazy"'} decoding="async" referrerpolicy="no-referrer">`
  }
  return `<div class="placeholder-art" aria-hidden="true"><span>Photo soon</span></div>`
}

function setLine(item) {
  return [item.set, item.number ? `#${item.number}` : '', item.language].filter(Boolean).join(' · ')
}

export function cardTile(item, currency) {
  const sold = item.status === 'sold'
  const badges = [
    item.grade ? `<span class="badge badge-grade">${escapeHtml(item.grade)}</span>` : '',
    item.category === 'Sealed' ? '<span class="badge">Sealed</span>' : '',
    item.condition && !item.grade && item.category !== 'Sealed' ? `<span class="badge badge-muted">${escapeHtml(item.condition)}</span>` : '',
    item.featured && !sold ? '<span class="badge badge-hot">Hot</span>' : '',
  ].join('')
  return `
    <button type="button" class="tcg-card tilt is-${escapeHtml(item.status)}" data-id="${escapeHtml(item.id)}">
      <div class="tcg-card-media">
        ${photo(item)}
        <span class="holo-layer" aria-hidden="true"></span>
        <div class="badges">${badges}</div>
        ${sold ? '<span class="stamp" aria-hidden="true">Sold</span>' : ''}
      </div>
      <div class="tcg-card-body">
        <h3>${escapeHtml(item.name)}</h3>
        <p class="meta">${escapeHtml(setLine(item)) || '&nbsp;'}</p>
        <div class="tcg-card-foot">
          <span class="price">${formatPrice(item.price, currency)}</span>
          <span class="status status-${escapeHtml(item.status)}">${statusLabel(item.status)}</span>
        </div>
      </div>
    </button>`
}

function enquiryMessage(item, currency) {
  const bits = [item.name, setLine(item), item.name.includes(item.grade) ? '' : item.grade || conditionLabel(item.condition)].filter(Boolean)
  return `Hi SEFTCG! I'm interested in ${bits.join(', ')} (${plainPrice(item.price, currency)}). Is it still available?`
}

let dialog
export function openDetail(item, site) {
  const currency = site?.currency || 'SGD'
  if (!dialog) {
    dialog = document.createElement('dialog')
    dialog.className = 'modal'
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog) dialog.close()
    })
    document.body.append(dialog)
  }
  const message = enquiryMessage(item, currency)
  const hasListing = Boolean(item.url)
  // When the card has its own Carousell listing, that link replaces the generic profile button.
  const contact = { ...site?.contact, ...(hasListing ? { carousell: '' } : {}) }
  const buttons = contactButtons(contact, message, !hasListing)
  const listingButton = hasListing
    ? `<a class="btn btn-primary btn-sm" href="${escapeHtml(item.url)}" target="_blank" rel="noopener">${ICONS.chat}${item.status === 'sold' ? 'View on Carousell' : 'Chat on Carousell'}</a>`
    : ''
  const specs = [
    ['Set', item.set],
    ['Number', item.number],
    ['Language', item.language],
    ['Type', item.category],
    ['Grade', item.grade],
    ['Condition', item.grade || item.category === 'Sealed' ? '' : conditionLabel(item.condition)],
    ['In stock', item.status === 'sold' ? '' : item.qty > 1 ? `${item.qty}` : ''],
  ].filter(([, v]) => v)

  dialog.innerHTML = `
    <button class="btn btn-icon modal-close" type="button" aria-label="Close">${ICONS.close}</button>
    <div class="detail">
      <div class="detail-media">${photo(item, { eager: true })}</div>
      <div class="detail-body">
        <div>
          <span class="status status-${escapeHtml(item.status)}">${statusLabel(item.status)}</span>
          <h2 style="margin-top:10px">${escapeHtml(item.name)}</h2>
        </div>
        <p class="price" style="font-size:2rem">${formatPrice(item.price, currency)}</p>
        <dl class="spec-list">${specs.map(([k, v]) => `<dt>${k}</dt><dd>${escapeHtml(v)}</dd>`).join('')}</dl>
        ${item.notes ? `<p class="muted">${escapeHtml(item.notes)}</p>` : ''}
        <div class="enquire">
          ${
            item.status === 'sold'
              ? '<p class="faint">This one has found a new home. Ask us about similar cards.</p>'
              : item.status === 'reserved'
                ? '<p class="faint">Reserved for another buyer. Message us to join the queue.</p>'
                : '<p class="field-label">Interested? Message us:</p>'
          }
          <div class="btn-row">
            ${listingButton}${buttons}
            <button class="btn btn-ghost btn-sm" type="button" data-copy>${ICONS.copy}Copy message</button>
          </div>
        </div>
      </div>
    </div>`
  dialog.querySelector('.modal-close').addEventListener('click', () => dialog.close())
  dialog.querySelector('[data-copy]').addEventListener('click', () => copyText(message))
  dialog.showModal()
}
