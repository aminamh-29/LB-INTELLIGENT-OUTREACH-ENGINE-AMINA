// Reads an uploaded .xlsx or .csv of companies.
import ExcelJS from 'exceljs'
import { Readable } from 'node:stream'

const cellText = (v) => (v == null ? '' : typeof v === 'object' ? String(v.text?.richText ? v.text.richText.map((r) => r.text).join('') : v.text ?? v.hyperlink ?? v.result ?? '') : String(v)).trim()
const norm = (s) => s.toLowerCase().replace(/[^a-z]/g, '')

export async function readRows(file) {
  const wb = new ExcelJS.Workbook()
  const isCsv = /\.csv$/i.test(file.originalname)
  if (isCsv) await wb.csv.read(Readable.from(file.buffer))
  else await wb.xlsx.load(file.buffer)
  const ws = wb.worksheets[0]
  if (!ws) throw new Error('The file has no sheets')
  const rows = []
  ws.eachRow((r) => rows.push(Array.from(r.values.slice(1), cellText)))
  if (!rows.length) throw new Error('The file is empty')
  const head = rows[0].map(norm)
  const find = (...names) => head.findIndex((h) => names.includes(h))
  const idx = {
    website: find('website', 'url', 'site', 'domain', 'websiteurl', 'link'),
    company: find('company', 'companyname', 'name', 'business'),
    contact: find('contact', 'contactname', 'person', 'fullname'),
    email: find('email', 'contactemail', 'emailaddress'),
    phone: find('phone', 'mobile', 'whatsapp', 'phonenumber', 'contactnumber'),
  }
  if (idx.website < 0) throw new Error('No "Website" column found. Use headers: Website, Company, Contact Name, Email')
  return rows.slice(1).map((r) => ({ website: r[idx.website], company: idx.company >= 0 ? r[idx.company] : '', contact: idx.contact >= 0 ? r[idx.contact] : '', email: idx.email >= 0 ? r[idx.email] : '', phone: idx.phone >= 0 ? r[idx.phone] : '' }))
}
