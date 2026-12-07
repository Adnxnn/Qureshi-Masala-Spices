'use client'
import { useEffect, useRef } from 'react'
import { ArrowUpRight } from 'lucide-react'
import styles from './SpiceJourney.module.css'

// "Stone to pouch": a scroll-driven scene. Whole spices leave a winnowing tray,
// pass through a turning grinding stone, flow out as four coloured powders and
// fill a QMS pouch layer by layer, which then blends and gets its label.

const W = 1200
const H = 560
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2)
const seg = (p: number, start: number, length: number) => ease(clamp((p - start) / length))
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

type Kind = 'chilli' | 'cardamom' | 'pepper' | 'cinnamon' | 'anise' | 'coriander' | 'clove' | 'turmeric'
const KINDS: Kind[] = ['chilli', 'cardamom', 'pepper', 'cinnamon', 'anise', 'coriander', 'clove', 'turmeric']
const INK = '#22170f'

const SPICES = Array.from({ length: 24 }, (_, i) => {
  const row = i % 3
  const col = Math.floor(i / 3)
  return {
    kind: KINDS[(i * 5) % KINDS.length],
    x: 128 + col * 30 + row * 12,
    y: 402 - row * 17 - (col > 1 && col < 6 ? 8 : 0),
    rot: (i * 47) % 360,
    lift: 70 + (i % 4) * 26,
    delay: 0.02 + ((i * 7) % 24) * 0.0105,
  }
})

const HOPPER = { x: 600, y: 246 }
const BANDS = [
  { color: '#e8a21c', dy: -24 },
  { color: '#c4431c', dy: -8 },
  { color: '#8f7a3a', dy: 8 },
  { color: '#5a2e1a', dy: 24 },
]
const bandPath = (dy: number) => `M738 347 C 790 ${347 + dy * 0.2}, 822 ${328 + dy * 1.6}, 880 ${328 + dy * 1.6} S 1000 ${280 + dy * 0.6}, ${1072 + dy * 0.6} 262`
const LAYER_H = 46
const POUCH = 'M1010 256 H1150 L1160 470 Q1080 492 1000 470 Z'
// Where the camera looks on narrow screens, by scroll progress.
const FOCUS: Array<[number, number]> = [[0, 250], [0.24, 300], [0.4, 600], [0.6, 860], [0.8, 1080], [1, 1080]]

const STEPS = [
  { title: 'Whole spices', text: 'Chilli, cardamom, pepper, cinnamon, star anise and more, picked for colour and aroma.' },
  { title: 'Ground with care', text: 'The whole spices are ground into a fresh, fragrant powder.' },
  { title: 'Blended in balance', text: 'Each spice goes in by the family recipe, so every pack tastes the way it should.' },
  { title: 'Packed in Coorg', text: 'Every QMS masala is blended in small batches in Kodagu (Coorg), Karnataka, then packed for your kitchen.' },
]

function Spice({ kind }: { kind: Kind }) {
  const s = { stroke: INK, strokeWidth: 2 }
  switch (kind) {
    case 'chilli': return <g><path d="M-22 -3 C-10 -14 12 -12 21 -3 C12 3 -6 8 -22 -3Z" fill="#c4431c" {...s} /><path d="M-14 -6 C-4 -10 6 -10 14 -6" stroke="#f08a5d" strokeWidth="2" fill="none" strokeLinecap="round" /><path d="M21 -3 q6 -1 9 -8" stroke="#2e4a2e" strokeWidth="3.5" fill="none" strokeLinecap="round" /></g>
    case 'cardamom': return <g><ellipse rx="13" ry="8" fill="#8fa35a" {...s} /><path d="M-9 -2 Q0 -5 9 -2 M-9 3 Q0 1 9 3" stroke="#56702f" strokeWidth="1.6" fill="none" /><path d="M13 0 l4 0" stroke={INK} strokeWidth="2" strokeLinecap="round" /></g>
    case 'pepper': return <g><circle r="6.5" fill="#2b211b" {...s} /><circle cx="-2" cy="-2" r="2" fill="#7a6656" /></g>
    case 'cinnamon': return <g><rect x="-22" y="-6" width="44" height="12" rx="4" fill="#a3602f" {...s} /><path d="M-14 -6 V6 M2 -6 V6" stroke="#7a3f1c" strokeWidth="1.5" /><ellipse cx="22" rx="3.5" ry="6" fill="#6e3a1e" {...s} /></g>
    case 'anise': return <g><path d="M0 -15 L4 -5 L14 -8 L7 0 L14 8 L4 5 L0 15 L-4 5 L-14 8 L-7 0 L-14 -8 L-4 -5Z" fill="#7a3e22" {...s} strokeLinejoin="round" /><circle r="3" fill="#c98b4a" /></g>
    case 'coriander': return <g><circle r="7.5" fill="#cfa564" {...s} /><path d="M0 -7 V7 M-5 -5 Q0 0 -5 5 M5 -5 Q0 0 5 5" stroke="#9a7438" strokeWidth="1.3" fill="none" /></g>
    case 'clove': return <g><path d="M0 -4 L0 16" stroke="#4a2a1c" strokeWidth="5" strokeLinecap="round" /><circle cy="-8" r="6" fill="#5a3322" {...s} /><path d="M-4 -12 L0 -6 L4 -12" stroke="#2b1a10" strokeWidth="1.5" fill="none" /></g>
    case 'turmeric': return <g><path d="M-18 2 C-18 -8 -6 -8 -2 -4 C2 -12 14 -10 16 -2 C20 4 12 10 4 6 C-2 10 -18 12 -18 2Z" fill="#d98b2b" {...s} /><path d="M-10 0 h4 M4 0 h5" stroke="#a3601d" strokeWidth="1.6" strokeLinecap="round" /></g>
  }
}

export default function SpiceJourney({ askHref }: { askHref: string }) {
  const sectionRef = useRef<HTMLElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const spiceRefs = useRef<Array<SVGGElement | null>>([])
  const bandRefs = useRef<Array<SVGPathElement | null>>([])
  const layerRefs = useRef<Array<SVGGElement | null>>([])
  const markRefs = useRef<Array<SVGPathElement | null>>([])
  const handleFront = useRef<SVGGElement>(null)
  const handleBack = useRef<SVGGElement>(null)
  const blendRef = useRef<SVGGElement>(null)
  const labelRef = useRef<SVGGElement>(null)
  const sunRef = useRef<SVGCircleElement>(null)
  const pileRef = useRef<SVGPathElement>(null)
  const sealRef = useRef<SVGRectElement>(null)
  const stepRefs = useRef<Array<HTMLLIElement | null>>([])
  const railRef = useRef<HTMLSpanElement>(null)
  const wordRef = useRef<HTMLParagraphElement>(null)
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const section = sectionRef.current
    const stage = stageRef.current
    const svg = svgRef.current
    if (!section || !stage || !svg) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
    let frame = 0

    function draw(p: number) {
      // Spices fly from the tray into the stone's hopper.
      SPICES.forEach((spice, i) => {
        const el = spiceRefs.current[i]
        if (!el) return
        const t = seg(p, spice.delay, 0.17)
        const cx = (spice.x + HOPPER.x) / 2
        const cy = HOPPER.y - spice.lift - 40
        const x = (1 - t) * (1 - t) * spice.x + 2 * (1 - t) * t * cx + t * t * HOPPER.x
        const y = (1 - t) * (1 - t) * spice.y + 2 * (1 - t) * t * cy + t * t * HOPPER.y
        el.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${(spice.rot + t * 300).toFixed(0)}) scale(${(1 - 0.55 * t).toFixed(3)})`)
        el.style.opacity = t > 0.9 ? String((1 - t) / 0.1) : '1'
      })
      // The top stone turns with the scroll: handle orbits, chisel marks slide past.
      const angle = p * Math.PI * 7
      const hx = 600 + Math.cos(angle) * 68
      const hy = 252 + Math.sin(angle) * 13
      const front = Math.sin(angle) >= 0
      for (const [ref, show] of [[handleFront, front], [handleBack, !front]] as const) {
        ref.current?.setAttribute('transform', `translate(${hx.toFixed(1)} ${hy.toFixed(1)})`)
        if (ref.current) ref.current.style.opacity = show ? '1' : '0'
      }
      markRefs.current.forEach((mark, k) => {
        if (!mark) return
        const a = angle + (k * Math.PI * 2) / markRefs.current.length
        const x = 600 + Math.cos(a) * 82
        mark.setAttribute('transform', `translate(${x.toFixed(1)} 0)`)
        mark.style.opacity = Math.sin(a) > 0 ? String(0.25 + Math.sin(a) * 0.5) : '0'
      })
      // A small mound of powder grows under the spout.
      pileRef.current?.setAttribute('transform', `translate(745 392) scale(${seg(p, 0.3, 0.12).toFixed(3)})`)
      // Four powders flow to the pouch.
      BANDS.forEach((_, k) => {
        const el = bandRefs.current[k]
        if (el) el.style.strokeDashoffset = String(1 - seg(p, 0.34 + k * 0.035, 0.24))
      })
      // The pouch fills in coloured layers, bottom first.
      layerRefs.current.forEach((layer, k) => {
        if (!layer) return
        const t = seg(p, 0.56 + k * 0.06, 0.1)
        const bottom = 476 - k * LAYER_H
        layer.setAttribute('transform', `translate(0 ${bottom}) scale(1 ${Math.max(t, 0.0001).toFixed(4)}) translate(0 ${-bottom})`)
      })
      if (blendRef.current) blendRef.current.style.opacity = String(seg(p, 0.83, 0.08))
      // Once blended, the pouch is sealed.
      const sealed = seg(p, 0.84, 0.05)
      if (sealRef.current) sealRef.current.style.opacity = String(sealed)
      const label = seg(p, 0.88, 0.08)
      if (labelRef.current) {
        labelRef.current.style.opacity = String(label)
        labelRef.current.setAttribute('transform', `translate(1080 362) rotate(${(-8 * (1 - label)).toFixed(2)}) scale(${(0.6 + 0.4 * label).toFixed(3)})`)
      }
      // The sun crosses the sky over the whole journey.
      sunRef.current?.setAttribute('transform', `translate(${(140 + p * 920).toFixed(1)} ${(120 - Math.sin(p * Math.PI) * 50).toFixed(1)})`)
      // Text, rail and the big background word.
      const active = p < 0.3 ? 0 : p < 0.55 ? 1 : p < 0.82 ? 2 : 3
      stepRefs.current.forEach((step, k) => step?.toggleAttribute('data-active', k === active))
      if (railRef.current) railRef.current.style.transform = `scaleX(${p.toFixed(4)})`
      if (wordRef.current) wordRef.current.style.transform = `translateX(${(-p * 40).toFixed(2)}%)`
      if (endRef.current) {
        const end = seg(p, 0.92, 0.06)
        endRef.current.style.opacity = String(end)
        endRef.current.style.transform = `translateY(${((1 - end) * 16).toFixed(1)}px)`
        endRef.current.style.pointerEvents = end > 0.5 ? 'auto' : 'none'
      }
      // Narrow screens: show part of the scene and pan to follow the action.
      const box = svg!.getBoundingClientRect()
      const visible = box.height > 0 ? Math.min(W, (H * box.width) / box.height) : W
      let focus = FOCUS[FOCUS.length - 1][1]
      for (let k = 1; k < FOCUS.length; k++) {
        if (p <= FOCUS[k][0]) { focus = lerp(FOCUS[k - 1][1], FOCUS[k][1], ease((p - FOCUS[k - 1][0]) / (FOCUS[k][0] - FOCUS[k - 1][0]))); break }
      }
      const x = clamp(focus - visible / 2, 0, W - visible)
      svg!.setAttribute('viewBox', `${x.toFixed(1)} 0 ${visible.toFixed(1)} ${H}`)
    }

    function progress() {
      if (reduce.matches) return 1
      const rect = section!.getBoundingClientRect()
      const top = parseFloat(getComputedStyle(stage!).top) || 0
      const travel = section!.offsetHeight - stage!.offsetHeight
      return travel > 0 ? clamp((top - rect.top) / travel) : 1
    }
    function schedule() {
      if (frame) return
      frame = requestAnimationFrame(() => { frame = 0; draw(progress()) })
    }
    function onMotionChange() { section!.toggleAttribute('data-static', reduce.matches); schedule() }

    onMotionChange()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    reduce.addEventListener('change', onMotionChange)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      reduce.removeEventListener('change', onMotionChange)
    }
  }, [])

  return <section ref={sectionRef} className={styles.journey} aria-labelledby="journey-title">
    <div ref={stageRef} className={styles.stage}>
      <p ref={wordRef} className={styles.word} aria-hidden="true">Coorg · Masala · Kitchen · Coorg · Masala</p>
      <div className={styles.top}>
        <div className={styles.titleBlock}>
          <p className={styles.chip}>Where it&apos;s made</p>
          <h2 id="journey-title">From whole spice <em>to your kitchen.</em></h2>
        </div>
        <ol className={styles.steps}>
          {STEPS.map((step, k) => <li key={step.title} ref={el => { stepRefs.current[k] = el }} data-active={k === 0 ? '' : undefined}>
            <span className={styles.stepNo}>0{k + 1}</span>
            <div><strong>{step.title}</strong><p>{step.text}</p></div>
          </li>)}
        </ol>
      </div>

      <svg ref={svgRef} className={styles.scene} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
        <defs>
          <clipPath id="sj-pouch"><path d={POUCH} /></clipPath>
          <linearGradient id="sj-blend" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#a8481d" /><stop offset="1" stopColor="#5e2414" /></linearGradient>
          <linearGradient id="sj-stone" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#7d7468" /><stop offset=".45" stopColor="#a69d8f" /><stop offset="1" stopColor="#6f665b" /></linearGradient>
          <pattern id="sj-grain" width="14" height="14" patternUnits="userSpaceOnUse"><circle cx="3" cy="4" r="1" fill="#22170f" opacity=".18" /><circle cx="10" cy="10" r=".8" fill="#fff" opacity=".25" /></pattern>
        </defs>

        <circle ref={sunRef} r="38" fill="#f2b53a" opacity=".85" transform="translate(140 120)" />
        <path d="M-900 300 C-600 250 -300 320 0 330 C120 250 220 280 320 300 S520 230 640 270 S860 240 980 280 S1140 250 1200 262 C1500 240 1800 300 2100 290 V1200 H-900Z" fill="#eadcc0" />
        <path d="M-900 370 C-600 340 -300 390 0 380 C140 330 260 350 380 362 S600 320 760 350 S1020 330 1200 352 C1500 340 1800 380 2100 360 V1200 H-900Z" fill="#dccaa6" />
        <path d="M-900 424 H2100" stroke={INK} strokeWidth="2" opacity=".2" strokeDasharray="2 10" strokeLinecap="round" />

        {/* Winnowing tray */}
        <ellipse cx="245" cy="420" rx="160" ry="26" fill="#22170f" opacity=".12" />
        <path d="M88 404 Q245 452 402 404 L392 418 Q245 466 98 418Z" fill="#b9874b" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
        <ellipse cx="245" cy="404" rx="157" ry="22" fill="#d6a865" stroke={INK} strokeWidth="2.5" />
        <path d="M120 404 Q245 420 370 404 M150 396 Q245 410 340 396" stroke="#a87a40" strokeWidth="1.5" fill="none" />

        {/* Grinding stone */}
        <ellipse cx="600" cy="394" rx="138" ry="14" fill="#22170f" opacity=".15" />
        <path d="M500 302 V378 A100 22 0 0 0 700 378 V302 Z" fill="url(#sj-stone)" stroke={INK} strokeWidth="3" />
        <path d="M500 302 V378 A100 22 0 0 0 700 378 V302 Z" fill="url(#sj-grain)" />
        <ellipse cx="600" cy="302" rx="100" ry="22" fill="#b3aa9c" stroke={INK} strokeWidth="3" />
        <path d="M694 330 L740 341 L740 353 L698 352 Z" fill="#8d8478" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
        <g ref={handleBack}><rect x="-6" y="-54" width="12" height="56" rx="6" fill="#7a4d2b" stroke={INK} strokeWidth="2.5" /></g>
        <path d="M515 254 V298 A85 18 0 0 0 685 298 V254 Z" fill="url(#sj-stone)" stroke={INK} strokeWidth="3" />
        <path d="M515 254 V298 A85 18 0 0 0 685 298 V254 Z" fill="url(#sj-grain)" />
        {Array.from({ length: 8 }, (_, k) => <path key={k} ref={el => { markRefs.current[k] = el }} d="M0 262 V292" stroke={INK} strokeWidth="2" strokeLinecap="round" opacity="0" />)}
        <ellipse cx="600" cy="254" rx="85" ry="18" fill="#bfb6a8" stroke={INK} strokeWidth="3" />
        <ellipse cx="600" cy="254" rx="17" ry="6" fill="#3a3129" />
        <g ref={handleFront}><rect x="-6" y="-54" width="12" height="56" rx="6" fill="#8a5a33" stroke={INK} strokeWidth="2.5" /><rect x="-3" y="-48" width="3" height="40" rx="1.5" fill="#b07a4a" /></g>
        <path ref={pileRef} d="M-26 0 Q-14 -18 0 -20 Q14 -18 26 0Z" fill="#b3561f" stroke={INK} strokeWidth="2" transform="translate(745 392) scale(0)" />

        {/* Spices */}
        {SPICES.map((spice, i) => <g key={i} ref={el => { spiceRefs.current[i] = el }} transform={`translate(${spice.x} ${spice.y}) rotate(${spice.rot})`}><Spice kind={spice.kind} /></g>)}

        {/* Powder streams */}
        {BANDS.map((band, k) => <path key={k} ref={el => { bandRefs.current[k] = el }} d={bandPath(band.dy)} pathLength={1} fill="none" stroke={band.color} strokeWidth="13" strokeLinecap="round" strokeDasharray="1 1" style={{ strokeDashoffset: 1 }} />)}

        {/* Pouch */}
        <ellipse cx="1080" cy="486" rx="92" ry="10" fill="#22170f" opacity=".15" />
        <path d={POUCH} fill="#fff8ea" />
        <g clipPath="url(#sj-pouch)">
          {BANDS.map((band, k) => {
            const y = 476 - (k + 1) * LAYER_H
            return <g key={k} ref={el => { layerRefs.current[k] = el }} transform={`translate(0 ${476 - k * LAYER_H}) scale(1 0.0001) translate(0 ${-(476 - k * LAYER_H)})`}>
              <path d={`M990 ${y + 6} q22 -9 44 0 t44 0 t44 0 t44 0 V${k === 0 ? 500 : y + LAYER_H + 8} H990Z`} fill={band.color} />
            </g>
          })}
          <g ref={blendRef} style={{ opacity: 0 }}>
            <rect x="990" y="250" width="190" height="250" fill="url(#sj-blend)" />
            <rect x="990" y="250" width="190" height="250" fill="url(#sj-grain)" />
          </g>
        </g>
        <rect ref={sealRef} x="1008" y="256" width="144" height="16" fill={INK} style={{ opacity: 0 }} />
        <path d={POUCH} fill="none" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
        <g ref={labelRef} style={{ opacity: 0 }} transform="translate(1080 362) scale(.6)">
          <rect x="-60" y="-42" width="120" height="86" rx="12" fill="#fffaf0" stroke={INK} strokeWidth="2.5" />
          <image href="/images/qms-logo-tradition.png" x="-50" y="-34" width="100" height="47" />
          <text y="30" textAnchor="middle" fontSize="10" fontWeight="800" letterSpacing="1.6" fill={INK}>MADE IN COORG</text>
        </g>
      </svg>

      <div className={styles.bottom}>
        <div className={styles.rail} aria-hidden="true"><span ref={railRef} /></div>
        <p className={styles.hint} aria-hidden="true">Keep scrolling</p>
        <div ref={endRef} className={styles.end}><p>Questions about any masala?</p><a href={askHref} target="_blank" rel="noopener noreferrer">Ask the kitchen <ArrowUpRight size={16} /></a></div>
      </div>
    </div>
  </section>
}
