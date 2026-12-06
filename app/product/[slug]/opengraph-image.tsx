import { ImageResponse } from 'next/og'
import { getProductBySlug } from '@/lib/actions'
import { isCombo } from '@/lib/combos'
import { SITE_URL } from '@/lib/brand'

// The picture WhatsApp, Instagram, Facebook etc. show when a product link is shared.
export const runtime = 'nodejs'
export const alt = 'QMS masala'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

// Only our own pictures or uploads to our storage.
function pictureUrl(src: string | null | undefined) {
  const value = (src ?? '').trim()
  if (/^\/images\/[^"<>\\]+$/.test(value)) return `${SITE_URL}${encodeURI(decodeURI(value))}`
  if (/^https:\/\/[a-z0-9]{20}\.supabase\.co\/storage\/v1\/object\/public\/[^"<>\\\s]+$/.test(value)) return value
  return null
}

export default async function Image({ params }: { params: { slug: string } }) {
  const product = await getProductBySlug(params.slug).catch(() => null)
  const name = product?.name ?? 'QMS masalas'
  const combo = product ? isCombo(product) : false
  const picture = pictureUrl(product?.image_url)
  const kicker = combo ? 'Check out this combo!' : 'Check out this masala!'
  const line = combo ? '4 QMS masalas in one box' : 'A QMS favourite, small-batch and 100% natural'

  if (combo) {
    return new ImageResponse(
      (
        <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', background: '#f7efe2', fontFamily: 'sans-serif' }}>
          <div style={{ height: 420, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#efb43c', padding: '24px 40px' }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {picture ? <img src={picture} alt="" style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} /> : <div style={{ fontSize: 120, color: '#1f4d2b' }}>QMS</div>}
          </div>
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', padding: '0 48px', gap: 32 }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`${SITE_URL}/images/email/qms-logo.png`} alt="" width={150} height={70} />
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
              <div style={{ fontSize: 26, color: '#c4431c' }}>{`${kicker} ${line}`}</div>
              <div style={{ marginTop: 6, fontSize: name.length > 28 ? 46 : 56, color: '#1f1a14', letterSpacing: -1 }}>{name}</div>
            </div>
            <div style={{ display: 'flex', padding: '12px 22px', borderRadius: 999, background: '#c4431c', color: '#ffffff', fontSize: 26 }}>qmsfoods.in</div>
          </div>
        </div>
      ),
      size,
    )
  }
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', background: '#f7efe2', fontFamily: 'sans-serif' }}>
        <div style={{ width: 520, height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#efb43c', padding: 36 }}>
          {picture ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={picture} alt="" style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />
          ) : (
            <div style={{ fontSize: 120, color: '#1f4d2b' }}>QMS</div>
          )}
        </div>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '48px 56px' }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`${SITE_URL}/images/email/qms-logo.png`} alt="" width={170} height={79} style={{ marginBottom: 34 }} />
          <div style={{ display: 'flex', alignSelf: 'flex-start', padding: '10px 22px', borderRadius: 999, background: '#c4431c', color: '#ffffff', fontSize: 30 }}>{kicker}</div>
          <div style={{ marginTop: 24, fontSize: name.length > 26 ? 54 : 66, lineHeight: 1.08, color: '#1f1a14', letterSpacing: -1 }}>{name}</div>
          <div style={{ marginTop: 18, fontSize: 28, lineHeight: 1.35, color: '#6b5c4d' }}>{line}</div>
          <div style={{ marginTop: 34, fontSize: 28, color: '#1f4d2b' }}>Order now at qmsfoods.in</div>
        </div>
      </div>
    ),
    size,
  )
}
