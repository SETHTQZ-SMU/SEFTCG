/**
 * SEFTCG buyback inbox.
 *
 * Receives quote requests from the website's Buyback form, and consignment requests from the
 * Consign form (these go to their own "Consignments" tab). It also keeps the shop's stock list:
 * the "Inventory" tab is what the website shows, and a weekly job (run from a browser, since Carousell
 * blocks Google's servers) marks sold cards and adds new Carousell listings. Each request becomes a row in this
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

const INVENTORY_SHEET = 'Inventory'
const INVENTORY_HEADERS = ['id', 'name', 'set', 'number', 'language', 'category', 'condition', 'grade', 'price', 'qty', 'status', 'featured', 'image', 'thumb', 'url', 'source', 'notes', 'added']
const SITE_URL = 'https://sethtqz-smu.github.io/SEFTCG/'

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
  inventorySheet(ss)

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

/**
 * Opening the web app URL in a browser shows this, so you can check it's live.
 * Adding ?inventory=1 returns the shop's stock list (the Inventory tab) as JSON, which is what the
 * website shows. That list is public on the site anyway; nothing else in the Sheet is exposed.
 */
function doGet(e) {
  if (e && e.parameter && e.parameter.inventory) {
    try {
      const cache = CacheService.getScriptCache()
      let body = cache.get('inventory')
      if (!body) {
        body = JSON.stringify({ items: readInventory(), updated: new Date().toISOString() })
        if (body.length < 90000) cache.put('inventory', body, 60)
      }
      return ContentService.createTextOutput(body).setMimeType(ContentService.MimeType.JSON)
    } catch (err) {
      console.error(err)
      return reply({ items: [], error: 'unavailable' })
    }
  }
  return ContentService.createTextOutput('SEFTCG buyback inbox is running.')
}

function doPost(e) {
  try {
    const data = JSON.parse((e && e.postData && e.postData.contents) || '{}')

    // Bots fill in the hidden "website" field; quietly accept and drop them.
    if (data.website) return reply({ ok: true, ref: 'OK' })

    if (data.kind === 'inventory-sync') return handleInventorySync(data)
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

/* ------------------------------------------------------------------------------------------------
 * Shop stock list
 * ---------------------------------------------------------------------------------------------- */

/** The Inventory tab, created on first use. One row per card; edit it like any spreadsheet. */
function inventorySheet(ss) {
  let sheet = ss.getSheetByName(INVENTORY_SHEET)
  if (sheet) return sheet
  sheet = ss.insertSheet(INVENTORY_SHEET)
  sheet.appendRow(INVENTORY_HEADERS)
  sheet.getRange(1, 1, 1, INVENTORY_HEADERS.length).setFontWeight('bold').setBackground('#0a1526').setFontColor('#e9fcff')
  sheet.setFrozenRows(1)
  ;[110, 320, 120, 90, 70, 80, 90, 80, 80, 50, 90, 70, 200, 200, 200, 80, 200, 90].forEach((w, i) => sheet.setColumnWidth(i + 1, w))
  sheet.getRange('D:D').setNumberFormat('@') // card numbers like 9/27 must stay text, not become dates
  sheet.getRange('K2:K').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['available', 'reserved', 'sold'], true).build())
  sheet.setConditionalFormatRules([
    SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=$K2="sold"').setBackground('#eeeeee').setFontColor('#9e9e9e').setRanges([sheet.getRange('A2:R')]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=$K2="reserved"').setBackground('#fff4d6').setRanges([sheet.getRange('A2:R')]).build(),
  ])
  return sheet
}

/** The last row that actually holds a card (column A), ignoring stray formatting below it. */
function lastDataRow(sheet) {
  const ids = sheet.getRange(1, 1, Math.max(sheet.getMaxRows(), 1), 1).getValues()
  for (let i = ids.length - 1; i >= 1; i--) if (String(ids[i][0]).trim()) return i + 1
  return 1
}

function readInventory() {
  const ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID'))
  const sheet = inventorySheet(ss)
  const lastRow = lastDataRow(sheet)
  if (lastRow < 2) return []
  const values = sheet.getRange(2, 1, lastRow - 1, INVENTORY_HEADERS.length).getValues()
  const tz = ss.getSpreadsheetTimeZone()
  return values
    .filter((r) => String(r[0]).trim() && String(r[1]).trim())
    .map((r) => {
      const item = {}
      INVENTORY_HEADERS.forEach((h, i) => (item[h] = r[i]))
      item.price = Number(item.price) || 0
      item.qty = Number(item.qty) || 1
      item.featured = item.featured === true || String(item.featured).toLowerCase() === 'true'
      item.status = ['available', 'reserved', 'sold'].indexOf(String(item.status).toLowerCase()) >= 0 ? String(item.status).toLowerCase() : 'available'
      if (item.added instanceof Date) item.added = Utilities.formatDate(item.added, tz, 'yyyy-MM-dd')
      Object.keys(item).forEach((k) => {
        if (typeof item[k] === 'string') item[k] = item[k].replace(/^'/, '')
      })
      return item
    })
}

function clearInventoryCache() {
  CacheService.getScriptCache().remove('inventory')
}

/**
 * Run once from the editor: copies the current stock list from the website into the Inventory tab.
 * It does nothing if the tab already has cards, so it can never overwrite your edits.
 */
function seedInventory() {
  const ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID'))
  const sheet = inventorySheet(ss)
  if (lastDataRow(sheet) > 1) {
    Logger.log('The Inventory tab already has cards, so nothing was copied.')
    return
  }
  // Clear any stray tick boxes left below the header by an earlier version.
  if (sheet.getMaxRows() > 1) sheet.getRange(2, 12, sheet.getMaxRows() - 1, 1).clearContent().clearDataValidations()
  const res = fetchSiteFile('data/inventory.json?x=' + Date.now())
  const items = JSON.parse(res).items || []
  const rows = items.map((i) => INVENTORY_HEADERS.map((h) => (h === 'featured' ? !!i[h] : i[h] == null ? '' : i[h])))
  if (!rows.length) throw new Error('The website has no inventory to copy.')
  sheet.getRange(2, 1, rows.length, INVENTORY_HEADERS.length).setValues(rows)
  sheet.getRange(2, 12, rows.length, 1).insertCheckboxes()
  clearInventoryCache()
  Logger.log('Copied ' + rows.length + ' cards into the Inventory tab.')
}

function fetchSiteFile(path) {
  const r = UrlFetchApp.fetch(SITE_URL + path, { muteHttpExceptions: true })
  if (r.getResponseCode() !== 200) throw new Error('Could not read ' + path + ' (' + r.getResponseCode() + ')')
  return r.getContentText()
}

/* ----- Carousell sync (sent in from a browser) ----- */

/*
 * Carousell blocks requests from Google's servers (it answers 403), so this script cannot read
 * Carousell itself. Instead, a scheduled job reads Carousell in a normal browser and sends the
 * result here. It may only do two things: mark cards "sold" and add new Carousell listings.
 * Prices, featured, reserved and notes are never touched. Requests must carry the secret token
 * made by createSyncToken, which only you can see.
 */

/** Run once from the editor: makes (or shows) the secret that the weekly sync uses. */
function createSyncToken() {
  const props = PropertiesService.getScriptProperties()
  let token = props.getProperty('SYNC_TOKEN')
  if (!token) {
    token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '').slice(0, 16)
    props.setProperty('SYNC_TOKEN', token)
  }
  Logger.log('SYNC_TOKEN=' + token)
}

function handleInventorySync(data) {
  const token = PropertiesService.getScriptProperties().getProperty('SYNC_TOKEN')
  if (!token || String(data.token || '') !== token) return reply({ ok: false, error: 'Not allowed.' })

  const lock = LockService.getScriptLock()
  lock.waitLock(30000)
  const report = { sold: [], added: [], errors: [] }
  try {
    const ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID'))
    const sheet = inventorySheet(ss)
    const last = lastDataRow(sheet)
    const rows = last > 1 ? sheet.getRange(2, 1, last - 1, INVENTORY_HEADERS.length).getValues() : []
    const col = (h) => INVENTORY_HEADERS.indexOf(h)
    const byId = {}
    rows.forEach((r, n) => (byId[String(r[col('id')])] = n))

    ;(Array.isArray(data.sold) ? data.sold : []).slice(0, 300).forEach((id) => {
      const n = byId[String(id)]
      if (n === undefined) return
      if (String(rows[n][col('status')]).toLowerCase() === 'sold') return
      sheet.getRange(n + 2, col('status') + 1).setValue('sold')
      report.sold.push(rows[n][col('name')])
    })

    ;(Array.isArray(data.add) ? data.add : []).slice(0, 40).forEach((c) => {
      const id = String(c && c.id)
      if (!/^cs-\d{6,12}$/.test(id) || byId[id] !== undefined) return
      const price = Number(c.price)
      if (!(price > 0) || !String(c.name || '').trim()) return
      const card = {
        id: id,
        name: text(c.name, 160),
        set: '',
        number: text(c.number, 20),
        language: /^(JP|EN)$/.test(c.language) ? c.language : '',
        category: /^(Graded|Sealed|Single)$/.test(c.category) ? c.category : 'Single',
        condition: '',
        grade: text(c.grade, 20),
        price: price,
        qty: 1,
        status: 'available',
        featured: false,
        image: /^https:\/\/media\.karousell\.com\//.test(c.image) ? c.image : '',
        thumb: /^https:\/\/media\.karousell\.com\//.test(c.thumb) ? c.thumb : '',
        url: /^https:\/\/www\.carousell\.sg\/p\//.test(c.url) ? c.url : '',
        source: 'carousell',
        notes: '',
        added: Utilities.formatDate(new Date(), 'Asia/Singapore', 'yyyy-MM-dd'),
      }
      const target = lastDataRow(sheet) + 1
      sheet.getRange(target, 1, 1, INVENTORY_HEADERS.length).setValues([INVENTORY_HEADERS.map((h) => card[h])])
      sheet.getRange(target, col('featured') + 1).insertCheckboxes().setValue(false)
      byId[id] = target
      report.added.push(card.name)
    })
  } catch (err) {
    console.error(err)
    report.errors.push(String(err))
  } finally {
    lock.releaseLock()
  }
  finishSync(report)
  return reply({ ok: !report.errors.length, sold: report.sold.length, added: report.added.length, errors: report.errors })
}

function finishSync(report) {
  clearInventoryCache()
  const changed = report.sold.length + report.added.length
  Logger.log(JSON.stringify(report))
  if (EMAIL_ME && (changed || report.errors.length)) {
    try {
      const li = (a) => (a.length ? '<ul>' + a.map((x) => '<li>' + String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</li>').join('') + '</ul>' : '<p>None</p>')
      MailApp.sendEmail({
        to: Session.getEffectiveUser().getEmail(),
        subject: report.errors.length && !changed ? 'Carousell sync had a problem' : 'Carousell sync: ' + report.sold.length + ' sold, ' + report.added.length + ' new',
        htmlBody: '<p><b>Marked sold</b></p>' + li(report.sold) + '<p><b>Added</b></p>' + li(report.added) + (report.errors.length ? '<p><b>Problems</b></p>' + li(report.errors) : ''),
      })
    } catch (e) {
      console.warn('Email not sent: ' + e)
    }
  }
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
