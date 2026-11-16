// Spreadsheet import and export for the inventory. Columns match the fields in inventory.json.

export const CSV_COLUMNS = [
  'id',
  'name',
  'set',
  'number',
  'language',
  'category',
  'condition',
  'grade',
  'price',
  'qty',
  'status',
  'featured',
  'image',
  'url',
  'notes',
  'added',
]

/** Header names people are likely to use in their own sheets, mapped to our fields. */
const ALIASES = {
  card: 'name',
  'card name': 'name',
  title: 'name',
  expansion: 'set',
  'set name': 'set',
  no: 'number',
  'card number': 'number',
  '#': 'number',
  lang: 'language',
  type: 'category',
  cond: 'condition',
  grading: 'grade',
  'price (sgd)': 'price',
  sgd: 'price',
  quantity: 'qty',
  stock: 'qty',
  hot: 'featured',
  photo: 'image',
  link: 'url',
  carousell: 'url',
  note: 'notes',
  description: 'notes',
  date: 'added',
}

export function parseCsv(text) {
  const rows = []
  let row = []
  let field = ''
  let quoted = false
  text = text.replace(/^﻿/, '')
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i++
        } else quoted = false
      } else field += c
    } else if (c === '"') quoted = true
    else if (c === ',') {
      row.push(field)
      field = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else field += c
  }
  if (field !== '' || row.length) {
    row.push(field)
    rows.push(row)
  }
  return rows.filter((r) => r.some((v) => v.trim() !== ''))
}

/** Turns CSV text into partial inventory items. Unknown columns are ignored. */
export function csvToItems(text) {
  const [header, ...rows] = parseCsv(text)
  if (!header) return []
  const keys = header.map((h) => {
    const k = h.trim().toLowerCase()
    return CSV_COLUMNS.includes(k) ? k : ALIASES[k] ?? null
  })
  if (!keys.includes('name')) throw new Error('The file needs a "name" column.')
  return rows.map((r) => {
    const item = {}
    keys.forEach((k, i) => {
      if (k && r[i] !== undefined) item[k] = r[i].trim()
    })
    return item
  })
}

function cell(v) {
  const s = v === null || v === undefined ? '' : String(v)
  return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}

export function itemsToCsv(items) {
  const lines = [CSV_COLUMNS.join(',')]
  for (const item of items) lines.push(CSV_COLUMNS.map((k) => cell(item[k])).join(','))
  return lines.join('\r\n')
}
