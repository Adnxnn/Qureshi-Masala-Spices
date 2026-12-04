import ConfigPage from '@/components/admin/ConfigPage'

export default function OrderSettingsPage() {
  return (
    <ConfigPage
      section="orders"
      title="Order Settings"
      intro="Order stages and their emails, auto-confirmation, invoice details and the returns policy."
    />
  )
}
