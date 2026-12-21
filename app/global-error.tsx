'use client'

// Last-resort page if the whole layout fails. It has to bring its own html and body.
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <html lang="en">
    <body style={{ margin: 0, background: '#fbf5ea', color: '#22170f', fontFamily: 'system-ui, sans-serif', display: 'grid', placeItems: 'center', minHeight: '100vh', textAlign: 'center', padding: 24 }}>
      <div style={{ maxWidth: 480 }}>
        <h1 style={{ fontSize: 34, margin: '0 0 12px' }}>QMS will be right back</h1>
        <p style={{ fontSize: 17, lineHeight: 1.6, color: '#5d4a3b' }}>Something went wrong on our side. Please try again in a moment.</p>
        <button type="button" onClick={() => reset()} style={{ marginTop: 20, minHeight: 48, padding: '0 24px', borderRadius: 999, border: '2px solid #22170f', background: '#c4431c', color: '#fff4e0', fontWeight: 800, fontSize: 16, cursor: 'pointer' }}>Try again</button>
      </div>
    </body>
  </html>
}
