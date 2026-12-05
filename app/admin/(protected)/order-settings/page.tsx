import ConfigPage from '@/components/admin/ConfigPage'

export default function OrderSettingsPage() {
  return (
    <ConfigPage
      section="orders"
      title="Order steps & invoice"
      intro="Choose the steps an order goes through and the emails customers get. Also set bill details and the rules for returns."
    />
  )
}
