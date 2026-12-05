import Image from 'next/image'
import { Heart, MapPin, PackageCheck, Zap } from 'lucide-react'

// Brand panel beside the sign-in, password and recovery forms.
// Desktop: a turmeric column on the left. Mobile: a short banner on top.
const PERKS = [
  { icon: PackageCheck, text: 'Track every order, step by step' },
  { icon: MapPin, text: 'Your address saved for quick checkout' },
  { icon: Heart, text: 'Keep your favourite blends in one place' },
  { icon: Zap, text: 'No password needed: sign in with a code' },
]

export default function AuthBackdrop() {
  return (
    <aside className="qms-auth-brand" aria-label="Why sign in">
      <p className="qms-auth-kicker">QMS kitchen club</p>
      <p className="qms-auth-headline">Your spice cupboard, <em>saved.</em></p>
      <ul className="qms-auth-perks">
        {PERKS.map(({ icon: Icon, text }) => (
          <li key={text}><span><Icon size={18} aria-hidden="true" /></span>{text}</li>
        ))}
      </ul>
      <div className="qms-auth-packs" aria-hidden="true">
        <div><Image src="/images/Biryani Masala.png" alt="" width={360} height={360} sizes="(max-width: 1023px) 0px, 220px" /></div>
        <div><Image src="/images/Chicken Tandoor Masala.png" alt="" width={360} height={360} sizes="(max-width: 1023px) 0px, 220px" /></div>
      </div>
    </aside>
  )
}
