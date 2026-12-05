import ConfigPage from '@/components/admin/ConfigPage'

export default function SiteSettingsPage() {
  return (
    <ConfigPage
      section="business"
      title="Shop settings"
      intro="Your shop rules, phone and contact details, and on/off switches. Save draft = customers cannot see it yet. Preview = look at it on the website first. Publish = customers see it now. Older versions can be brought back."
    />
  )
}
