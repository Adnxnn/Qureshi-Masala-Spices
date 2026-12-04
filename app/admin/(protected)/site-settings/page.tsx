import ConfigPage from '@/components/admin/ConfigPage'

export default function SiteSettingsPage() {
  return (
    <ConfigPage
      section="business"
      title="Site Settings"
      intro="Business rules, contact details and feature switches. Save a draft, preview it, then publish. Every published version can be restored."
    />
  )
}
