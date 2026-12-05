import 'server-only'
// Shared look for every QMS email: logo header, white card, simple footer.
// Email apps only understand old-style HTML, so everything is tables and
// inline styles (no CSS classes, no web fonts, no flexbox).

export const EMAIL_COLORS = {
  page: '#f4eee4',
  card: '#ffffff',
  ink: '#1f1a14',
  muted: '#6b5c4d',
  line: '#eee4d6',
  soft: '#fbf6ee',
  chilli: '#c4431c',
  green: '#1f4d2b',
  gold: '#e2a93b',
}
const C = EMAIL_COLORS
const FONT = "Arial,'Helvetica Neue',Helvetica,sans-serif"
const SERIF = "Georgia,'Times New Roman',serif"

export function siteUrl() {
  return (process.env.NEXT_PUBLIC_SITE_URL?.trim() || 'https://www.qmsfoods.in').replace(/\/$/, '')
}

export function escapeHtml(value: unknown) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
}

export function money(value: number | string) {
  const amount = Number(value)
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(Number.isFinite(amount) ? amount : 0)
}

// Our own pictures or uploads in our storage, as a full web address.
export function emailImage(src: string | null | undefined) {
  const value = (src ?? '').trim()
  if (/^\/images\/[\w./-]+\.(png|jpe?g|webp)$/i.test(value)) return `${siteUrl()}${value}`
  if (/^https:\/\/[a-z0-9]{20}\.supabase\.co\/storage\/v1\/object\/public\/[^"<>\s]+$/.test(value)) return value
  return null
}

export function button(label: string, href: string, tone: 'primary' | 'quiet' = 'primary') {
  const primary = tone === 'primary'
  return `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto;"><tr><td style="border-radius:10px;background:${primary ? C.chilli : C.card};border:2px solid ${primary ? C.chilli : C.ink};">
    <a href="${escapeHtml(href)}" style="display:inline-block;padding:14px 28px;font-family:${FONT};font-size:15px;font-weight:bold;color:${primary ? '#ffffff' : C.ink};text-decoration:none;border-radius:10px;">${escapeHtml(label)}</a>
  </td></tr></table>`
}

export function eyebrow(text: string) {
  return `<div style="display:inline-block;padding:6px 12px;border-radius:999px;background:${C.soft};border:1px solid ${C.line};font-family:${FONT};font-size:11px;font-weight:bold;letter-spacing:1.5px;text-transform:uppercase;color:${C.chilli};">${escapeHtml(text)}</div>`
}

export function heading(text: string) {
  return `<h1 style="margin:16px 0 10px;font-family:${SERIF};font-size:30px;line-height:1.2;font-weight:normal;color:${C.ink};">${text}</h1>`
}

export function paragraph(html: string, extra = '') {
  return `<p style="margin:0 0 18px;font-family:${FONT};font-size:15px;line-height:1.65;color:${C.muted};${extra}">${html}</p>`
}

export function sectionTitle(text: string) {
  return `<div style="margin:0 0 10px;font-family:${FONT};font-size:12px;font-weight:bold;letter-spacing:1.2px;text-transform:uppercase;color:${C.ink};">${escapeHtml(text)}</div>`
}

// Small grey box with label/value pairs, e.g. order number and date.
export function infoBox(pairs: Array<[string, string]>) {
  const cells = pairs.map(([label, value]) => `<td valign="top" style="padding:14px 16px;">
      <div style="font-family:${FONT};font-size:11px;letter-spacing:1px;text-transform:uppercase;color:${C.muted};">${escapeHtml(label)}</div>
      <div style="margin-top:4px;font-family:${FONT};font-size:15px;font-weight:bold;color:${C.ink};">${escapeHtml(value)}</div>
    </td>`).join('')
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:${C.soft};border:1px solid ${C.line};border-radius:12px;margin:0 0 24px;"><tr>${cells}</tr></table>`
}

export type EmailLine = { name: string; detail: string; amount: string; image?: string | null; note?: string }

export function itemsTable(lines: EmailLine[]) {
  const rows = lines.map((line) => `<tr>
      ${line.image ? `<td width="64" valign="top" style="padding:14px 12px 14px 0;border-bottom:1px solid ${C.line};"><img src="${escapeHtml(line.image)}" width="56" height="56" alt="" style="display:block;width:56px;height:56px;object-fit:contain;border-radius:10px;background:${C.soft};border:1px solid ${C.line};"></td>` : ''}
      <td valign="top" style="padding:14px 0;border-bottom:1px solid ${C.line};font-family:${FONT};">
        <div style="font-size:15px;font-weight:bold;color:${C.ink};line-height:1.4;">${escapeHtml(line.name)}</div>
        <div style="margin-top:3px;font-size:13px;color:${C.muted};">${escapeHtml(line.detail)}</div>
        ${line.note ? `<div style="margin-top:4px;font-size:12px;color:${C.muted};line-height:1.5;">${escapeHtml(line.note)}</div>` : ''}
      </td>
      <td valign="top" align="right" style="padding:14px 0 14px 12px;border-bottom:1px solid ${C.line};font-family:${FONT};font-size:15px;font-weight:bold;color:${C.ink};white-space:nowrap;">${escapeHtml(line.amount)}</td>
    </tr>`).join('')
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-top:1px solid ${C.line};">${rows}</table>`
}

export function totalsTable(rows: Array<[string, string]>, total: [string, string]) {
  const small = rows.map(([label, value]) => `<tr>
      <td style="padding:6px 0;font-family:${FONT};font-size:14px;color:${C.muted};">${escapeHtml(label)}</td>
      <td align="right" style="padding:6px 0;font-family:${FONT};font-size:14px;color:${C.ink};">${escapeHtml(value)}</td>
    </tr>`).join('')
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:14px 0 26px;">
    ${small}
    <tr>
      <td style="padding:14px 0 0;border-top:2px solid ${C.ink};font-family:${FONT};font-size:16px;font-weight:bold;color:${C.ink};">${escapeHtml(total[0])}</td>
      <td align="right" style="padding:14px 0 0;border-top:2px solid ${C.ink};font-family:${SERIF};font-size:24px;color:${C.chilli};">${escapeHtml(total[1])}</td>
    </tr>
  </table>`
}

export function addressBlock(title: string, lines: string[]) {
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 26px;"><tr><td style="padding:16px 18px;border:1px solid ${C.line};border-radius:12px;">
    ${sectionTitle(title)}
    <div style="font-family:${FONT};font-size:14px;line-height:1.65;color:${C.muted};">${lines.filter(Boolean).map(escapeHtml).join('<br>')}</div>
  </td></tr></table>`
}

// Dots and lines showing how far the order has got.
export function progress(steps: string[], current: number) {
  const cells = steps.map((label, index) => {
    const done = index <= current
    return `<td align="center" valign="top" width="${Math.floor(100 / steps.length)}%" style="padding:0 2px;">
      <div style="height:6px;border-radius:3px;background:${done ? C.green : C.line};font-size:0;line-height:0;">&nbsp;</div>
      <div style="margin-top:8px;font-family:${FONT};font-size:11px;line-height:1.3;color:${done ? C.green : '#a39686'};font-weight:${index === current ? 'bold' : 'normal'};">${escapeHtml(label)}</div>
    </td>`
  }).join('')
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 26px;"><tr>${cells}</tr></table>`
}

export function emailLayout({ preheader, body, footerNote }: { preheader: string; body: string; footerNote?: string }) {
  const url = siteUrl()
  const link = (label: string, path: string) => `<a href="${url}${path}" style="color:${C.ink};text-decoration:underline;font-weight:bold;">${label}</a>`
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="color-scheme" content="light">
  <meta name="supported-color-schemes" content="light">
  <title>QMS</title>
</head>
<body style="margin:0;padding:0;background:${C.page};-webkit-text-size-adjust:100%;">
  <div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;mso-hide:all;">${escapeHtml(preheader)}&nbsp;&#8199;&#65279;&nbsp;&#8199;&#65279;&nbsp;&#8199;&#65279;</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:${C.page};">
    <tr><td align="center" style="padding:28px 12px;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;">
        <tr><td align="center" style="padding:6px 0 22px;">
          <a href="${url}" style="text-decoration:none;"><img src="${url}/images/email/qms-logo.png" width="150" height="70" alt="QMS - Taste the Tradition" style="display:block;width:150px;height:auto;border:0;"></a>
        </td></tr>
        <tr><td style="background:${C.card};border-radius:18px;border:1px solid ${C.line};overflow:hidden;">
          <div style="height:6px;line-height:6px;font-size:0;background:${C.chilli};border-radius:18px 18px 0 0;">&nbsp;</div>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td style="padding:34px 32px 30px;">
            ${body}
          </td></tr></table>
        </td></tr>
        <tr><td align="center" style="padding:26px 16px 6px;font-family:${FONT};font-size:13px;line-height:1.7;color:${C.muted};">
          ${footerNote ? `<div style="margin-bottom:14px;">${footerNote}</div>` : ''}
          <div>${link('Shop spices', '/shop')} &nbsp;·&nbsp; ${link('Combo Mania', '/combo-mania')} &nbsp;·&nbsp; ${link('My orders', '/account')}</div>
          <div style="margin-top:14px;">Small-batch masalas, made in Coorg, Karnataka</div>
          <div><a href="mailto:connect@qmsfoods.in" style="color:${C.muted};">connect@qmsfoods.in</a> &nbsp;·&nbsp; <a href="${url}" style="color:${C.muted};">qmsfoods.in</a></div>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`
}
