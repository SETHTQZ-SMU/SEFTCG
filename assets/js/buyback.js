import { setupFx } from './fx.js'
import { setupQuoteForm } from './quote.js'
import { DATA, contactButtons, copyText, escapeHtml, formatPrice, loadJson, renderFooter, renderHeader, setupReveal } from './common.js'

renderHeader('buyback')
setupFx()

const [buyback, site] = await Promise.all([loadJson(DATA.buyback).catch(() => ({})), loadJson(DATA.site).catch(() => ({}))])
renderFooter(site)
const currency = site.currency || 'SGD'

document.getElementById('intro').textContent = buyback.intro ?? ''

document.getElementById('rates').innerHTML = (buyback.rates ?? [])
  .map(
    (r) => `
      <article class="panel panel-hover rate-card reveal">
        <p class="eyebrow">${escapeHtml(r.title)}</p>
        <p class="rate">${escapeHtml(r.rate)}</p>
        <p>${escapeHtml(r.description)}</p>
      </article>`,
  )
  .join('')

const wanted = buyback.wanted ?? []
if (wanted.length) {
  document.getElementById('wanted').innerHTML = wanted
    .map(
      (w) => `
        <tr>
          <td><strong>${escapeHtml(w.name)}</strong>${w.note ? `<div class="faint" style="font-size:.82rem">${escapeHtml(w.note)}</div>` : ''}</td>
          <td class="muted">${escapeHtml(w.set)}</td>
          <td class="offer">${formatPrice(w.offer, currency)}</td>
        </tr>`,
    )
    .join('')
} else {
  document.getElementById('wanted-section').hidden = true
}

document.getElementById('steps').innerHTML = (buyback.steps ?? [])
  .map(
    (s, n) => `
      <li class="panel panel-hover point">
        <span class="point-num">${n + 1}</span>
        <div><h3>${escapeHtml(s.title)}</h3><p>${escapeHtml(s.body)}</p></div>
      </li>`,
  )
  .join('')

document.getElementById('terms').innerHTML = (buyback.terms ?? []).map((t) => `<li>${escapeHtml(t)}</li>`).join('')

const template = `Hi SEFTCG! I'd like a buyback quote.

Cards (name, set, number, condition):
1.
2.
3.

Graded / sealed items:

Cash or trade credit:
Photos attached: front and back`

const hasForm = setupQuoteForm(site.buybackEndpoint)
const buttons = contactButtons(site.contact, template, !hasForm)
document.getElementById('contact').innerHTML = buttons || '<p class="faint">Contact details are on their way.</p>'
document.getElementById('copy-template').addEventListener('click', () => copyText(template))
// Until the form is connected, the chat buttons are the way to get a quote.
if (!hasForm) document.querySelector('.quote').classList.add('is-chat-only')

setupReveal()
