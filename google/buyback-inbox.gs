/**
 * SEFTCG buyback inbox.
 *
 * Receives quote requests from the website's Buyback form, and consignment requests from the
 * Consign form (these go to their own "Consignments" tab). Each request becomes a row in this
 * Google Sheet, with a "Done" tick box, and its photos are saved to a private Google Drive folder.
 * You get an email each time one arrives. The Sheet and the folder are private to your Google
 * account: the website can add requests, but it can never read them back.
 *
 * Setup (once):
 *   1. Paste this whole file into Extensions → Apps Script of a new Google Sheet and save.
 *   2. Pick "setup" in the function menu and press Run. Allow the permissions Google asks for.
 *   3. Deploy → New deployment → type "Web app". Execute as: Me. Who has access: Anyone.
 *   4. Copy the Web app URL into the website's back office, under Contact & settings.
 */

const SHEET_NAME = 'Requests'
const FOLDER_NAME = 'SEFTCG buyback photos'
const EMAIL_ME = true // set to false to stop the email for each new request

const MAX_PHOTOS = 18
const MAX_PHOTO_BYTES = 5 * 1024 * 1024

const CONSIGN_SHEET = 'Consignments'
const CONSIGN_HEADERS = ['Done', 'Received', 'Via', 'Handle', 'Reply', 'Cards', 'Total you pay out (S$)', 'Total sticker (S$)', 'Notes', 'Photos', 'Ref']

const HEADERS = ['Done', 'Received', 'Via', 'Handle', 'Reply', 'Selling', 'Cards', 'Payment', 'Notes', 'Photos', 'Ref']

/** Run once from the editor: creates the Requests tab, the photo folder and the formatting. */
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet()
  if (!ss) throw new Error('Open this script from the Google Sheet (Extensions → Apps Script), then run setup again.')
  const props = PropertiesService.getScriptProperties()
  props.setProperty('SHEET_ID', ss.getId())

  let sheet = ss.getSheetByName(SHEET_NAME)
  if (!sheet) {
    const first = ss.getSheets()[0]
    sheet = first.getLastRow() === 0 && ss.getSheets().length === 1 ? first.setName(SHEET_NAME) : ss.insertSheet(SHEET_NAME, 0)
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS)
    sheet
      .getRange(1, 1, 1, HEADERS.length)
      .setFontWeight('bold')
      .setBackground('#0a1526')
      .setFontColor('#e9fcff')
    sheet.setFrozenRows(1)
    const widths = [56, 130, 80, 140, 90, 130, 320, 120, 260, 90, 120]
    widths.forEach((w, i) => sheet.setColumnWidth(i + 1, w))
    sheet.getRange('A:A').setHorizontalAlignment('center')
    sheet.getRange('G:G').setWrap(true)
    sheet.getRange('I:I').setWrap(true)
    sheet.getRange('B:B').setNumberFormat('d mmm yyyy, h:mm am/pm')
    sheet.getRange('A2:K').setVerticalAlignment('top')

    // Ticked rows fade out so open requests stand out.
    const rule = SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied('=$A2=TRUE')
      .setBackground('#eeeeee')
      .setFontColor('#9e9e9e')
      .setRanges([sheet.getRange('A2:K')])
      .build()
    sheet.setConditionalFormatRules([rule])
  }

  consignSheet(ss)

  if (!props.getProperty('FOLDER_ID') || !folderExists(props.getProperty('FOLDER_ID'))) {
    const folder = DriveApp.createFolder(FOLDER_NAME)
    props.setProperty('FOLDER_ID', folder.getId())
  }

  // Touch MailApp so Google asks for the email permission during setup.
  if (EMAIL_ME) MailApp.getRemainingDailyQuota()

  Logger.log('All set. Now deploy this as a web app (Deploy → New deployment).')
}

function folderExists(id) {
  try {
    return !DriveApp.getFolderById(id).isTrashed()
  } catch (e) {
    return false
  }
}

/** Opening the web app URL in a browser shows this, so you can check it's live. It reveals nothing. */
function doGet() {
  return ContentService.createTextOutput('SEFTCG buyback inbox is running.')
}

function doPost(e) {
  try {
    const data = JSON.parse((e && e.postData && e.postData.contents) || '{}')

    // Bots fill in the hidden "website" field; quietly accept and drop them.
    if (data.website) return reply({ ok: true, ref: 'OK' })

    if (data.kind === 'consignment') return handleConsignment(data)

    const via = data.via === 'instagram' ? 'Instagram' : data.via === 'telegram' ? 'Telegram' : ''
    const handle = String(data.handle || '').trim().replace(/^@/, '')
    if (!via) return reply({ ok: false, error: 'Choose Telegram or Instagram.' })
    if (!/^[A-Za-z0-9._]{3,32}$/.test(handle)) return reply({ ok: false, error: 'That username does not look right.' })

    const cards = text(data.cards, 3000)
    if (!cards) return reply({ ok: false, error: 'List the cards you want a quote on.' })

    const photos = Array.isArray(data.photos) ? data.photos : []
    const certs = Array.isArray(data.certs) ? data.certs : []
    if (!photos.length) return reply({ ok: false, error: 'Add at least one photo of your cards.' })
    if (photos.length + certs.length > MAX_PHOTOS) return reply({ ok: false, error: 'Too many photos. Send up to ' + MAX_PHOTOS + '.' })

    const selling = (Array.isArray(data.selling) ? data.selling : [])
      .map((s) => text(s, 40))
      .filter(Boolean)
      .join(', ')
    const payment = text(data.payment, 40)
    const notes = text(data.notes, 1500)

    const props = PropertiesService.getScriptProperties()
    const ss = SpreadsheetApp.openById(props.getProperty('SHEET_ID'))
    const sheet = ss.getSheetByName(SHEET_NAME)
    const now = new Date()
    const ref = Utilities.formatDate(now, ss.getSpreadsheetTimeZone(), 'yyMMdd-HHmm') + '-' + Math.random().toString(36).slice(2, 6).toUpperCase()

    const root = DriveApp.getFolderById(props.getProperty('FOLDER_ID'))
    const folder = root.createFolder(ref + ' @' + handle)
    const saved = savePhotos(folder, photos, 'card') + savePhotos(folder, certs, 'certificate')
    if (!saved) {
      folder.setTrashed(true)
      return reply({ ok: false, error: "We couldn't read your photos. Try again with JPEG or PNG photos." })
    }

    const chat = via === 'Telegram' ? 'https://t.me/' + handle : 'https://ig.me/m/' + handle

    const lock = LockService.getScriptLock()
    lock.waitLock(20000)
    try {
      const row = sheet.getLastRow() + 1
      sheet.getRange(row, 1, 1, HEADERS.length).setValues([
        [false, now, via, '@' + handle, '', selling, cards, payment, notes, '', ref],
      ])
      sheet.getRange(row, 1).insertCheckboxes()
      sheet.getRange(row, 5).setFormula('=HYPERLINK("' + chat + '","Open chat")')
      sheet.getRange(row, 10).setFormula('=HYPERLINK("' + folder.getUrl() + '","' + saved + ' photos")')
    } finally {
      lock.releaseLock()
    }

    if (EMAIL_ME) notify({ ref, via, handle, chat, selling, cards, payment, notes, saved, folder, ss })

    return reply({ ok: true, ref })
  } catch (err) {
    console.error(err)
    return reply({ ok: false, error: 'Something went wrong on our side. Please message us on Carousell instead.' })
  }
}

/** The Consignments tab, created on first use. Safe to call any time. */
function consignSheet(ss) {
  let sheet = ss.getSheetByName(CONSIGN_SHEET)
  if (sheet) return sheet
  sheet = ss.insertSheet(CONSIGN_SHEET)
  sheet.appendRow(CONSIGN_HEADERS)
  sheet.getRange(1, 1, 1, CONSIGN_HEADERS.length).setFontWeight('bold').setBackground('#0a1526').setFontColor('#e9fcff')
  sheet.setFrozenRows(1)
  ;[56, 130, 80, 140, 90, 360, 110, 110, 260, 90, 120].forEach((w, i) => sheet.setColumnWidth(i + 1, w))
  sheet.getRange('A:A').setHorizontalAlignment('center')
  sheet.getRange('F:F').setWrap(true)
  sheet.getRange('I:I').setWrap(true)
  sheet.getRange('B:B').setNumberFormat('d mmm yyyy, h:mm am/pm')
  sheet.getRange('A2:K').setVerticalAlignment('top')
  sheet.setConditionalFormatRules([
    SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied('=$A2=TRUE')
      .setBackground('#eeeeee')
      .setFontColor('#9e9e9e')
      .setRanges([sheet.getRange('A2:K')])
      .build(),
  ])
  return sheet
}

/** A consignment request from the website's Consign form. */
function handleConsignment(data) {
  const via = data.via === 'instagram' ? 'Instagram' : data.via === 'telegram' ? 'Telegram' : ''
  const handle = String(data.handle || '').trim().replace(/^@/, '')
  if (!via) return reply({ ok: false, error: 'Choose Telegram or Instagram.' })
  if (!/^[A-Za-z0-9._]{3,32}$/.test(handle)) return reply({ ok: false, error: 'That username does not look right.' })

  const items = (Array.isArray(data.items) ? data.items : [])
    .slice(0, 10)
    .map((i) => ({ name: text(i && i.name, 120), cert: text(i && i.cert, 30), min: Number(i && i.min), sticker: Number(i && i.sticker) }))
    .filter((i) => i.name && i.min > 0 && i.min < 10000000 && i.sticker >= i.min && i.sticker < 10000000)
  if (!items.length) return reply({ ok: false, error: 'Add at least one card with the amount you want and a sticker price.' })

  const photos = Array.isArray(data.photos) ? data.photos : []
  const certs = Array.isArray(data.certs) ? data.certs : []
  if (!photos.length) return reply({ ok: false, error: 'Add at least one photo of your cards.' })
  if (!certs.length) return reply({ ok: false, error: 'Add a photo of the certificate or slab label.' })
  if (photos.length + certs.length > MAX_PHOTOS) return reply({ ok: false, error: 'Too many photos. Send up to ' + MAX_PHOTOS + '.' })

  const lines = items.map((i, n) => (n + 1) + '. ' + i.name + (i.cert ? ' (cert ' + i.cert + ')' : '') + ', receive S$' + i.min.toLocaleString('en-SG') + ', sticker S$' + i.sticker.toLocaleString('en-SG'))
  const total = items.reduce((sum, i) => sum + i.min, 0)
  const totalSticker = items.reduce((sum, i) => sum + i.sticker, 0)
  const cardsText = lines.join('\n')
  const notes = text(data.notes, 1500)

  const props = PropertiesService.getScriptProperties()
  const ss = SpreadsheetApp.openById(props.getProperty('SHEET_ID'))
  const sheet = consignSheet(ss)
  const now = new Date()
  const ref = 'C' + Utilities.formatDate(now, ss.getSpreadsheetTimeZone(), 'yyMMdd-HHmm') + '-' + Math.random().toString(36).slice(2, 6).toUpperCase()

  const root = DriveApp.getFolderById(props.getProperty('FOLDER_ID'))
  const folder = root.createFolder(ref + ' @' + handle + ' (consign)')
  const saved = savePhotos(folder, photos, 'card') + savePhotos(folder, certs, 'certificate')
  if (!saved) {
    folder.setTrashed(true)
    return reply({ ok: false, error: "We couldn't read your photos. Try again with JPEG or PNG photos." })
  }

  const chat = via === 'Telegram' ? 'https://t.me/' + handle : 'https://ig.me/m/' + handle

  const lock = LockService.getScriptLock()
  lock.waitLock(20000)
  try {
    const row = sheet.getLastRow() + 1
    sheet.getRange(row, 1, 1, CONSIGN_HEADERS.length).setValues([[false, now, via, '@' + handle, '', cardsText, total, totalSticker, notes, '', ref]])
    sheet.getRange(row, 1).insertCheckboxes()
    sheet.getRange(row, 5).setFormula('=HYPERLINK("' + chat + '","Open chat")')
    sheet.getRange(row, 10).setFormula('=HYPERLINK("' + folder.getUrl() + '","' + saved + ' photos")')
  } finally {
    lock.releaseLock()
  }

  if (EMAIL_ME) {
    notify({ ref, via, handle, chat, selling: 'Consignment', cards: cardsText, payment: 'Owner receives S$' + total.toLocaleString('en-SG') + ' (before commission); sticker total S$' + totalSticker.toLocaleString('en-SG'), notes, saved, folder, ss, kind: 'consignment' })
  }
  return reply({ ok: true, ref })
}

/** Plain text only, trimmed and capped. setValues stores it as text, never as a formula. */
function text(value, max) {
  let s = String(value == null ? '' : value).trim().slice(0, max)
  // A leading = + - @ would make Sheets treat the cell as a formula.
  if (/^[=+\-@]/.test(s)) s = "'" + s
  return s
}

function savePhotos(folder, files, prefix) {
  let count = 0
  files.forEach((f, i) => {
    try {
      const type = /^image\/(jpeg|png|webp)$/.test(f.type) ? f.type : 'image/jpeg'
      const bytes = Utilities.base64Decode(String(f.data || ''))
      if (!bytes.length || bytes.length > MAX_PHOTO_BYTES) return
      const ext = type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg'
      folder.createFile(Utilities.newBlob(bytes, type, prefix + '-' + (i + 1) + '.' + ext))
      count++
    } catch (e) {
      console.warn('Skipped a photo: ' + e)
    }
  })
  return count
}

function notify(r) {
  try {
    const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    MailApp.sendEmail({
      to: Session.getEffectiveUser().getEmail(),
      subject: (r.kind === 'consignment' ? 'New consignment request from @' : 'New buyback request from @') + r.handle + ' (' + r.via + ')',
      htmlBody:
        '<p><b>@' + esc(r.handle) + '</b> on ' + r.via + (r.kind === 'consignment' ? ' wants to consign.' : ' wants a quote.') + '</p>' +
        '<p><b>Selling:</b> ' + esc(r.selling || '—') + '<br><b>Payment:</b> ' + esc(r.payment || '—') + '</p>' +
        '<p style="white-space:pre-wrap"><b>Cards:</b>\n' + esc(r.cards) + '</p>' +
        (r.notes ? '<p style="white-space:pre-wrap"><b>Notes:</b>\n' + esc(r.notes) + '</p>' : '') +
        '<p><a href="' + r.chat + '">Reply on ' + r.via + '</a> · <a href="' + r.folder.getUrl() + '">' + r.saved + ' photos</a> · <a href="' + r.ss.getUrl() + '">All requests</a></p>' +
        '<p style="color:#888">Ref ' + r.ref + '</p>',
    })
  } catch (e) {
    console.warn('Email not sent: ' + e)
  }
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON)
}
