import ConfigPage from '@/components/admin/ConfigPage'

export default function StorefrontPage() {
  return (
    <ConfigPage
      section="storefront"
      title="Website look"
      intro="Change how your website looks: the top message, banners, popup, menu and bottom of the page. Save draft = customers cannot see it yet. Preview = look at it on the website first. Publish = customers see it now."
    />
  )
}
