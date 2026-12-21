// Registry of admin-editable setting groups. Each group is stored as one
// JSON value in site_config (published) / site_config_drafts (draft) and
// gets drafts, preview, approval, version history and rollback for free.
// To add a group: add an entry here, read it with getSiteConfig(key) on the
// server or useSiteConfig() in the browser. The admin editor is generated
// from the field definitions.

type BaseField = { name: string; label: string; help?: string }

export type ScalarField =
  | (BaseField & { type: 'boolean' })
  | (BaseField & { type: 'number'; min: number; max: number; step?: number })
  | (BaseField & { type: 'text' | 'textarea' | 'email' | 'url' | 'link' | 'phone'; maxLength: number; required?: boolean; placeholder?: string })
  | (BaseField & { type: 'select'; options: ReadonlyArray<{ value: string; label: string }> })
  | (BaseField & { type: 'color' })
  | (BaseField & { type: 'datetime' })
  | (BaseField & { type: 'image'; folder: 'media' | 'banners' })

export type ListField = BaseField & {
  type: 'list'
  itemLabel: string
  maxItems: number
  itemFields: readonly ScalarField[]
  // Lists with fixed items (e.g. homepage sections) can be reordered and
  // edited but not added to or removed from.
  fixedItems?: boolean
  noReorder?: boolean
}

export type ConfigField = ScalarField | ListField

export type ConfigGroup = {
  key: string
  label: string
  description: string
  // 'customers' and 'inventory' groups are edited on their own admin pages.
  section: 'storefront' | 'business' | 'orders' | 'customers' | 'inventory'
  fields: readonly ConfigField[]
  defaults: Record<string, unknown>
}

export const HOMEPAGE_SECTIONS = [
  { value: 'hero', label: 'Hero (headline and product carousel)' },
  { value: 'service_bar', label: 'Three-step service bar' },
  { value: 'banners_top', label: 'Banners: top slot' },
  { value: 'deal', label: 'Deal of the day' },
  { value: 'spice_finder', label: 'Spice finder' },
  { value: 'collection', label: 'Collection categories' },
  { value: 'bestsellers', label: 'Bestsellers / product strip' },
  { value: 'banners_middle', label: 'Banners: middle slot' },
  { value: 'spice_to_supper', label: 'Spice to supper' },
  { value: 'process', label: 'How we make it' },
  { value: 'story', label: 'Our story' },
  { value: 'reviews', label: 'Customer reviews' },
  { value: 'recipes', label: 'Recipes' },
  { value: 'banners_bottom', label: 'Banners: bottom slot' },
  { value: 'closing', label: 'Closing section (heritage, retailers, how to order)' },
] as const

export type HomepageSectionId = (typeof HOMEPAGE_SECTIONS)[number]['value']

export const ORDER_STAGES = [
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'packed', label: 'Packed' },
  { value: 'shipped', label: 'Shipped' },
  { value: 'in_transit', label: 'In transit' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'cancelled', label: 'Cancelled' },
] as const

const DEVICE_OPTIONS = [
  { value: 'all', label: 'Phones and computers' },
  { value: 'desktop', label: 'Computers only' },
  { value: 'mobile', label: 'Phones only' },
] as const

const BANNER_PLACEMENTS = [
  { value: 'home_top', label: 'Homepage: top' },
  { value: 'home_middle', label: 'Homepage: middle' },
  { value: 'home_bottom', label: 'Homepage: bottom' },
  { value: 'shop_top', label: 'Shop page: top' },
] as const

export const CONFIG_GROUPS = [
  {
    key: 'homepage_layout',
    label: 'Homepage sections',
    description: 'Drag a part up or down to move it. Switch parts on or off. Choose phones, computers or both.',
    section: 'storefront',
    fields: [
      {
        name: 'sections',
        label: 'Sections',
        type: 'list',
        itemLabel: 'section',
        maxItems: HOMEPAGE_SECTIONS.length,
        fixedItems: true,
        itemFields: [
          { name: 'id', label: 'Section', type: 'select', options: HOMEPAGE_SECTIONS },
          { name: 'visible', label: 'Show', type: 'boolean' },
          { name: 'devices', label: 'Show on', type: 'select', options: DEVICE_OPTIONS },
        ],
      },
    ],
    defaults: {
      sections: HOMEPAGE_SECTIONS.map((section) => ({ id: section.value, visible: true, devices: 'all' })),
    },
  },
  {
    key: 'announcement',
    label: 'Announcement bar',
    description: 'A thin bar at the very top of every page. If you add many messages, they take turns.',
    section: 'storefront',
    fields: [
      { name: 'enabled', label: 'Show the announcement bar', type: 'boolean' },
      {
        name: 'messages',
        label: 'Messages',
        type: 'list',
        itemLabel: 'message',
        maxItems: 6,
        itemFields: [
          { name: 'text', label: 'Message', type: 'text', maxLength: 140, required: true },
          { name: 'link', label: 'Where it goes when tapped (optional)', type: 'link', maxLength: 300, placeholder: '/shop or https://…' },
        ],
      },
      { name: 'countdown_ends_at', label: 'Countdown to (optional)', type: 'datetime', help: 'Shows “ends in 2d 4h 10m” next to the message until this time.' },
      { name: 'background', label: 'Background colour', type: 'color' },
      { name: 'text_color', label: 'Text colour', type: 'color' },
      { name: 'starts_at', label: 'Show from (optional)', type: 'datetime' },
      { name: 'ends_at', label: 'Show until (optional)', type: 'datetime' },
    ],
    defaults: { enabled: false, messages: [], countdown_ends_at: '', background: '#d9ba79', text_color: '#17130d', starts_at: '', ends_at: '' },
  },
  {
    key: 'banners',
    label: 'Banners',
    description: 'Promotional images with separate desktop and mobile versions. Add the banner slots to the homepage in “Homepage sections”.',
    section: 'storefront',
    fields: [
      {
        name: 'items',
        label: 'Banners',
        type: 'list',
        itemLabel: 'banner',
        maxItems: 20,
        itemFields: [
          { name: 'enabled', label: 'Show this banner', type: 'boolean' },
          { name: 'placement', label: 'Where it shows', type: 'select', options: BANNER_PLACEMENTS },
          { name: 'image_desktop', label: 'Desktop image (wide, e.g. 1600×500)', type: 'image', folder: 'banners' },
          { name: 'image_mobile', label: 'Mobile image (e.g. 800×800). Leave empty to use the desktop image', type: 'image', folder: 'banners' },
          { name: 'alt', label: 'Say in words what the picture shows', type: 'text', maxLength: 160, required: true },
          { name: 'link', label: 'Where it goes when tapped (optional)', type: 'link', maxLength: 300, placeholder: '/shop or /p/diwali-offers' },
          { name: 'countdown_ends_at', label: 'Countdown until (optional)', type: 'datetime' },
          { name: 'starts_at', label: 'Show from (optional)', type: 'datetime' },
          { name: 'ends_at', label: 'Show until (optional)', type: 'datetime' },
        ],
      },
    ],
    defaults: { items: [] },
  },
  {
    key: 'popup',
    label: 'Popup',
    description: 'A small window that pops up for visitors. They can close it. It waits a while before showing again.',
    section: 'storefront',
    fields: [
      { name: 'enabled', label: 'Show the popup', type: 'boolean' },
      { name: 'title', label: 'Title', type: 'text', maxLength: 80 },
      { name: 'text', label: 'Words in the popup', type: 'textarea', maxLength: 300 },
      { name: 'image', label: 'Picture (optional)', type: 'image', folder: 'media' },
      { name: 'button_label', label: 'Button text', type: 'text', maxLength: 40, placeholder: 'Shop now' },
      { name: 'button_link', label: 'Where the button goes', type: 'link', maxLength: 300, placeholder: '/shop' },
      { name: 'pages', label: 'Which pages', type: 'select', options: [{ value: 'home', label: 'Homepage only' }, { value: 'all', label: 'Every page' }] },
      { name: 'delay_seconds', label: 'Wait this long before showing (seconds)', type: 'number', min: 0, max: 120, step: 1 },
      { name: 'frequency_days', label: 'Show again after (days)', type: 'number', min: 0, max: 365, step: 1, help: 'Type 0 to show it on every visit.' },
      { name: 'starts_at', label: 'Show from (optional)', type: 'datetime' },
      { name: 'ends_at', label: 'Show until (optional)', type: 'datetime' },
    ],
    defaults: { enabled: false, title: '', text: '', image: '', button_label: '', button_link: '', pages: 'home', delay_seconds: 4, frequency_days: 3, starts_at: '', ends_at: '' },
  },
  {
    key: 'campaign_popup',
    label: 'Campaign popup (Combo Mania)',
    description: 'A campaign popup that each visitor sees only once per campaign. Changing "Campaign name" shows it again to everyone.',
    section: 'storefront',
    fields: [
      { name: 'enabled', label: 'Show the campaign popup', type: 'boolean' },
      { name: 'campaign_id', label: 'Campaign name', type: 'text', maxLength: 40, required: true, help: 'Change this (e.g. combo-mania-2) to start a new campaign; every visitor will see the popup once again.' },
      { name: 'heading', label: 'Heading', type: 'text', maxLength: 60 },
      { name: 'subheading', label: 'Subheading', type: 'text', maxLength: 80 },
      { name: 'text', label: 'Words in the popup', type: 'textarea', maxLength: 300 },
      { name: 'price_label', label: 'Price badge (shown as "Starting at …")', type: 'text', maxLength: 20, help: 'Leave empty to hide the badge.' },
      { name: 'image', label: 'Picture', type: 'image', folder: 'banners' },
      { name: 'button_label', label: 'Button text', type: 'text', maxLength: 30 },
      { name: 'button_link', label: 'Where the button goes', type: 'link', maxLength: 200, placeholder: '/combo-mania' },
      { name: 'delay_seconds', label: 'Wait this long before showing (seconds)', type: 'number', min: 0, max: 120, step: 1 },
      { name: 'starts_at', label: 'Show from (optional)', type: 'datetime' },
      { name: 'ends_at', label: 'Show until (optional)', type: 'datetime' },
    ],
    defaults: {
      enabled: true,
      campaign_id: 'combo-mania-2026',
      heading: 'COMBO MANIA!',
      subheading: 'Four Favourites. One Delicious Deal.',
      text: 'Your favourite chicken and fish masalas are now available together in exciting combo packs. Explore our special combinations starting at ₹129!',
      price_label: '₹129',
      image: '/images/combos/combo-mania-hero.png',
      button_label: 'EXPLORE COMBOS',
      button_link: '/combo-mania',
      delay_seconds: 8,
      starts_at: '',
      ends_at: '',
    },
  },
  {
    key: 'header',
    label: 'Top of the page and menu',
    description: 'The logo and the menu links at the top of every page.',
    section: 'storefront',
    fields: [
      { name: 'logo_url', label: 'Logo picture (optional)', type: 'image', folder: 'media', help: 'Leave empty to use the normal QMS logo.' },
      {
        name: 'menu',
        label: 'Menu links',
        type: 'list',
        itemLabel: 'link',
        maxItems: 10,
        itemFields: [
          { name: 'label', label: 'Words to show', type: 'text', maxLength: 30, required: true },
          { name: 'href', label: 'Where it goes', type: 'link', maxLength: 300, placeholder: '/shop' },
        ],
      },
    ],
    defaults: {
      logo_url: '',
      menu: [
        { label: 'Shop spices', href: '/shop' },
        { label: 'Combo Mania', href: '/combo-mania' },
        { label: 'Recipes', href: '/recipes' },
        { label: 'Our story', href: '/our-story' },
        { label: 'Our heritage', href: '/our-heritage' },
        { label: 'For retailers', href: '/stock-our-products' },
        { label: 'Contact', href: '/contact' },
      ],
    },
  },
  {
    key: 'footer',
    label: 'Bottom of the page',
    description: 'The words and links at the very bottom of every page. Links with the same column name sit together.',
    section: 'storefront',
    fields: [
      { name: 'signoff_title', label: 'Big closing line', type: 'text', maxLength: 60 },
      { name: 'signoff_highlight', label: 'Closing line, slanted part', type: 'text', maxLength: 60 },
      { name: 'signoff_sub', label: 'Closing line, small text', type: 'text', maxLength: 80 },
      { name: 'intro', label: 'Text under the logo', type: 'textarea', maxLength: 200 },
      {
        name: 'links',
        label: 'Links at the bottom',
        type: 'list',
        itemLabel: 'link',
        maxItems: 24,
        itemFields: [
          { name: 'column', label: 'Column name', type: 'text', maxLength: 30, required: true },
          { name: 'label', label: 'Words to show', type: 'text', maxLength: 40, required: true },
          { name: 'href', label: 'Where it goes', type: 'link', maxLength: 300 },
        ],
      },
      { name: 'copyright', label: 'Name for the copyright line', type: 'text', maxLength: 60 },
    ],
    defaults: {
      signoff_title: 'A little spice.',
      signoff_highlight: 'Endless possibilities.',
      signoff_sub: 'Make something worth sharing.',
      intro: "For the meals you grew up with.\nAnd the ones you'll make your own.",
      links: [
        { column: 'Explore', label: 'All spices', href: '/shop' },
        { column: 'Explore', label: 'Your favorites', href: '/favorites' },
        { column: 'Explore', label: 'Recipes', href: '/recipes' },
        { column: 'Explore', label: 'Our story', href: '/our-story' },
        { column: 'Explore', label: 'Our heritage', href: '/our-heritage' },
        { column: 'Here to help', label: 'My account', href: '/account' },
        { column: 'Here to help', label: 'Your cart', href: '/order' },
        { column: 'Here to help', label: 'Common questions', href: '/faq' },
        { column: 'Here to help', label: 'Delivery & returns', href: '/terms#delivery' },
        { column: 'Here to help', label: 'Contact us', href: '/contact' },
        { column: "Let's connect", label: 'Stock our products', href: '/stock-our-products' },
      ],
      copyright: 'QMS',
    },
  },
  {
    key: 'order_flow',
    label: 'Order steps and emails',
    description: 'Rename the steps an order goes through, switch steps off, choose which steps send an email to the customer, and confirm orders by themselves.',
    section: 'orders',
    fields: [
      { name: 'auto_confirm_paid', label: 'Auto-confirm orders when online payment succeeds', type: 'boolean', help: 'Paid orders go straight to “Confirmed” and the customer gets the confirmation email.' },
      { name: 'auto_confirm_pay_later', label: 'Confirm orders without online payment by themselves', type: 'boolean' },
      {
        name: 'steps',
        label: 'Order steps',
        type: 'list',
        itemLabel: 'stage',
        maxItems: ORDER_STAGES.length,
        fixedItems: true,
        noReorder: true,
        itemFields: [
          { name: 'id', label: 'Step', type: 'select', options: ORDER_STAGES },
          { name: 'enabled', label: 'Use this step', type: 'boolean' },
          { name: 'label', label: 'Name you and customers see', type: 'text', maxLength: 30, required: true },
          { name: 'send_email', label: 'Send the customer an email at this step', type: 'boolean' },
          { name: 'email_message', label: 'What the email says', type: 'textarea', maxLength: 400 },
        ],
      },
    ],
    defaults: {
      auto_confirm_paid: false,
      auto_confirm_pay_later: false,
      steps: [
        { id: 'confirmed', enabled: true, label: 'Confirmed', send_email: true, email_message: 'Good news! We have confirmed your order and will start preparing it shortly.' },
        { id: 'packed', enabled: true, label: 'Packed', send_email: true, email_message: 'Your spices are freshly packed and ready to leave our kitchen.' },
        { id: 'shipped', enabled: true, label: 'Shipped', send_email: true, email_message: 'Your order has been handed over for delivery.' },
        { id: 'in_transit', enabled: true, label: 'In transit', send_email: true, email_message: 'Your order is in transit and will reach you soon.' },
        { id: 'delivered', enabled: true, label: 'Delivered', send_email: true, email_message: 'Your order has been delivered. We hope you enjoy cooking with QMS!' },
        { id: 'cancelled', enabled: true, label: 'Cancelled', send_email: true, email_message: 'Your order has been cancelled. If you did not expect this, please reply to this email or message us on WhatsApp.' },
      ],
    },
  },
  {
    key: 'invoice',
    label: 'Invoice details',
    description: 'Your shop details. They are printed on every bill (invoice).',
    section: 'orders',
    fields: [
      { name: 'legal_name', label: 'Shop name', type: 'text', maxLength: 120, required: true },
      { name: 'address', label: 'Shop address', type: 'textarea', maxLength: 300 },
      { name: 'gstin', label: 'GSTIN (optional)', type: 'text', maxLength: 20 },
      { name: 'fssai', label: 'FSSAI licence number (optional)', type: 'text', maxLength: 20 },
      { name: 'phone', label: 'Phone number on the bill', type: 'text', maxLength: 20 },
      { name: 'email', label: 'Email on the bill', type: 'email', maxLength: 120 },
      { name: 'tax_note', label: 'Tax note', type: 'text', maxLength: 160, help: 'For example “Prices include all applicable taxes.” Check the correct wording with your accountant.' },
      { name: 'footer_note', label: 'Thank-you note', type: 'text', maxLength: 200 },
    ],
    defaults: {
      legal_name: 'QMS',
      address: 'Kodagu, Karnataka',
      gstin: '',
      fssai: '',
      phone: '',
      email: 'connect@qmsfoods.in',
      tax_note: 'Prices include all applicable taxes.',
      footer_note: 'Thank you for cooking with QMS.',
    },
  },
  {
    key: 'returns',
    label: 'Returns & exchanges',
    description: 'Let customers ask to send something back or swap it. They do this from their account.',
    section: 'orders',
    fields: [
      { name: 'enabled', label: 'Customers can ask to return or swap', type: 'boolean' },
      { name: 'allow_exchange', label: 'Allow swaps as well as returns', type: 'boolean' },
      { name: 'window_days', label: 'How many days after delivery they can ask', type: 'number', min: 1, max: 90, step: 1 },
      { name: 'policy', label: 'Rules customers see on the form', type: 'textarea', maxLength: 800 },
    ],
    defaults: {
      enabled: false,
      allow_exchange: true,
      window_days: 7,
      policy: 'Tell us what went wrong and we will get back to you within 2 working days. Opened food products can only be returned if they arrived damaged or incorrect.',
    },
  },
  {
    key: 'customer_segments',
    label: 'Customer groups',
    description: 'How customers are grouped as New, Regular or VIP, and when they count as inactive. Cancelled and unpaid orders don’t count.',
    section: 'customers',
    fields: [
      { name: 'regular_min_orders', label: 'Regular customer: at least this many orders', type: 'number', min: 2, max: 100, step: 1 },
      { name: 'vip_min_orders', label: 'VIP customer: at least this many orders', type: 'number', min: 2, max: 500, step: 1 },
      { name: 'vip_min_spend', label: 'VIP: or at least this much spent (₹)', type: 'number', min: 0, max: 10000000, step: 1, help: 'Set 0 to use the order count only.' },
      { name: 'inactive_days', label: 'Gone quiet after this many days with no order', type: 'number', min: 7, max: 730, step: 1 },
    ],
    defaults: { regular_min_orders: 2, vip_min_orders: 5, vip_min_spend: 5000, inactive_days: 90 },
  },
  {
    key: 'inventory',
    label: 'Low stock warnings',
    description: 'When a pack counts as ?running low?. You can set a different number for any product on the Inventory page.',
    section: 'inventory',
    fields: [
      { name: 'low_stock_default', label: 'Running low when stock is this number or less', type: 'number', min: 0, max: 100000, step: 1 },
      { name: 'email_alerts', label: 'Email me when a pack runs low', type: 'boolean', help: 'The email goes to the contact email in Shop Settings.' },
    ],
    defaults: { low_stock_default: 10, email_alerts: true },
  },
  {
    key: 'features',
    label: 'Feature switches',
    description: 'Turn site-wide features on or off. Homepage sections are managed in “Homepage sections”.',
    section: 'business',
    fields: [
      { name: 'show_recipes', label: 'Show Recipes in the menu and at the bottom', type: 'boolean' },
      { name: 'show_favorites', label: 'Show the heart (saved favourites) at the top', type: 'boolean' },
    ],
    defaults: { show_recipes: true, show_favorites: true },
  },
  {
    key: 'business',
    label: 'Shop rules and contact',
    description: 'Rules for orders and the contact details shown on the website.',
    section: 'business',
    fields: [
      { name: 'minimum_order_amount', label: 'Minimum order amount (₹, after discounts)', type: 'number', min: 0, max: 100000, step: 1 },
      { name: 'payment_window_minutes', label: 'Minutes a customer has to pay online', type: 'number', min: 15, max: 120, step: 1, help: 'If they do not pay in time, the order is cancelled and the stock is freed.' },
      { name: 'whatsapp_number', label: 'WhatsApp number', type: 'phone', maxLength: 15, required: true, help: 'Start with the country code. Use only numbers, like 918762117816.' },
      { name: 'contact_email', label: 'Email customers can write to', type: 'email', maxLength: 120, required: true },
      { name: 'instagram_url', label: 'Instagram page link', type: 'url', maxLength: 200 },
    ],
    defaults: {
      minimum_order_amount: 299,
      payment_window_minutes: 30,
      whatsapp_number: '918762117816',
      contact_email: 'connect@qmsfoods.in',
      instagram_url: 'https://www.instagram.com/qmsfoods/',
    },
  },
] as const satisfies readonly ConfigGroup[]

export type ConfigKey = (typeof CONFIG_GROUPS)[number]['key']

export type LinkItem = { label: string; href: string }
export type HomepageSectionConfig = { id: HomepageSectionId; visible: boolean; devices: 'all' | 'desktop' | 'mobile' }
export type BannerItem = {
  enabled: boolean
  placement: 'home_top' | 'home_middle' | 'home_bottom' | 'shop_top'
  image_desktop: string
  image_mobile: string
  alt: string
  link: string
  countdown_ends_at: string
  starts_at: string
  ends_at: string
}

export type OrderStage = { id: (typeof ORDER_STAGES)[number]['value']; enabled: boolean; label: string; send_email: boolean; email_message: string }

export type ConfigValues = {
  order_flow: { auto_confirm_paid: boolean; auto_confirm_pay_later: boolean; steps: OrderStage[] }
  invoice: { legal_name: string; address: string; gstin: string; fssai: string; phone: string; email: string; tax_note: string; footer_note: string }
  returns: { enabled: boolean; allow_exchange: boolean; window_days: number; policy: string }
  homepage_layout: { sections: HomepageSectionConfig[] }
  announcement: { enabled: boolean; messages: Array<{ text: string; link: string }>; countdown_ends_at: string; background: string; text_color: string; starts_at: string; ends_at: string }
  banners: { items: BannerItem[] }
  popup: { enabled: boolean; title: string; text: string; image: string; button_label: string; button_link: string; pages: 'home' | 'all'; delay_seconds: number; frequency_days: number; starts_at: string; ends_at: string }
  campaign_popup: { enabled: boolean; campaign_id: string; heading: string; subheading: string; text: string; price_label: string; image: string; button_label: string; button_link: string; delay_seconds: number; starts_at: string; ends_at: string }
  header: { logo_url: string; menu: LinkItem[] }
  footer: { signoff_title: string; signoff_highlight: string; signoff_sub: string; intro: string; links: Array<LinkItem & { column: string }>; copyright: string }
  customer_segments: { regular_min_orders: number; vip_min_orders: number; vip_min_spend: number; inactive_days: number }
  inventory: { low_stock_default: number; email_alerts: boolean }
  features: { show_recipes: boolean; show_favorites: boolean }
  business: { minimum_order_amount: number; payment_window_minutes: number; whatsapp_number: string; contact_email: string; instagram_url: string }
}

export function getConfigGroup(key: string): ConfigGroup | undefined {
  return (CONFIG_GROUPS as readonly ConfigGroup[]).find((group) => group.key === key)
}

// Fill missing fields from defaults; drop unknown fields. Fixed lists
// (homepage sections) always contain every known item exactly once.
// The old contact address (before the move to qmsfoods.in). Any setting still
// saved with it shows the new address instead.
const OLD_CONTACT_EMAIL = /^connect@qureshismasalaspices\.com$/i
// The old Instagram page; a saved setting with it shows the new page instead.
const OLD_INSTAGRAM = /^https?:\/\/(www\.)?instagram\.com\/qureshis_masala\/?$/i

export function withDefaults(group: ConfigGroup, value: unknown): Record<string, unknown> {
  const source = value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
  const result: Record<string, unknown> = {}
  for (const field of group.fields) {
    const raw = source[field.name] ?? group.defaults[field.name]
    if (field.type === 'list') {
      const list = Array.isArray(raw) ? raw : []
      result[field.name] = field.fixedItems ? completeFixedList(list, group.defaults[field.name] as any[]) : list
    } else {
      result[field.name] = typeof raw === 'string' && OLD_CONTACT_EMAIL.test(raw.trim()) ? 'connect@qmsfoods.in'
        : typeof raw === 'string' && OLD_INSTAGRAM.test(raw.trim()) ? 'https://www.instagram.com/qmsfoods/'
        : raw
    }
  }
  return result
}

function completeFixedList(list: any[], defaults: any[]) {
  const known = new Map(defaults.map((item) => [item.id, item]))
  const seen = new Set<string>()
  const ordered = list.filter((item) => item && known.has(item.id) && !seen.has(item.id) && seen.add(item.id))
  const missing = defaults.filter((item) => !seen.has(item.id)).map((item) => ({ ...item, visible: false }))
  return [...ordered.map((item) => ({ ...known.get(item.id), ...item })), ...missing]
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const COLOR = /^#[0-9a-f]{6}$/i
// Site-relative path ("/shop", "/p/offer", "#section") or https URL.
const LINK = /^(\/(?!\/)\S*|#\S+|https:\/\/\S+)$/
// Uploaded images (Supabase storage) or images shipped with the site
// (/images/..., file names may contain spaces).
const IMAGE = /^https:\/\/[a-z0-9]{20}\.supabase\.co\/storage\/v1\/object\/public\/\S+$|^\/images\/[^"<>\\]+$/

export function cleanScalar(field: ScalarField, raw: unknown, fallback: unknown): { value: unknown; error?: string } {
  switch (field.type) {
    case 'boolean':
      return { value: raw === true || raw === 'true' }
    case 'number': {
      const number = Number(raw)
      if (!Number.isFinite(number) || number < field.min || number > field.max) {
        return { value: Number.isFinite(number) ? number : fallback, error: `Enter a number from ${field.min} to ${field.max}.` }
      }
      return { value: number }
    }
    case 'select': {
      const text = String(raw ?? '')
      return field.options.some((option) => option.value === text) ? { value: text } : { value: fallback ?? field.options[0].value }
    }
    case 'color': {
      const text = String(raw ?? '').trim()
      return COLOR.test(text) ? { value: text.toLowerCase() } : { value: fallback, error: 'Pick a colour.' }
    }
    case 'datetime': {
      const text = String(raw ?? '').trim()
      if (!text) return { value: '' }
      const date = new Date(text)
      return Number.isNaN(date.getTime()) ? { value: '', error: 'Enter a valid date and time.' } : { value: date.toISOString() }
    }
    case 'image': {
      const text = String(raw ?? '').trim()
      if (!text) return { value: '' }
      return IMAGE.test(text) ? { value: text } : { value: '', error: 'Upload the image or pick one from the media library.' }
    }
    default: {
      const text = String(raw ?? '').trim().slice(0, field.maxLength)
      if (field.required && !text) return { value: text, error: 'This is required.' }
      if (text && field.type === 'email' && !EMAIL.test(text)) return { value: text, error: 'Enter a valid email address.' }
      if (text && field.type === 'url' && !/^https:\/\/\S+$/.test(text)) return { value: text, error: 'Enter a full link starting with https://' }
      if (text && field.type === 'link' && !LINK.test(text)) return { value: text, error: 'Use a page path like /shop or a link starting with https://' }
      if (text && field.type === 'phone' && !/^\d{10,15}$/.test(text)) return { value: text, error: 'Digits only, with country code (10–15 digits).' }
      return { value: text }
    }
  }
}

// Validate and clean a submitted value. Errors are keyed by field name,
// or "list.index.field" for list items.
export function validateConfig(group: ConfigGroup, value: unknown): { value: Record<string, unknown>; errors: Record<string, string> } {
  const input = withDefaults(group, value)
  const cleaned: Record<string, unknown> = {}
  const errors: Record<string, string> = {}

  for (const field of group.fields) {
    if (field.type === 'list') {
      const items = (input[field.name] as unknown[]).slice(0, field.maxItems)
      cleaned[field.name] = items.map((item, index) => {
        const source = item && typeof item === 'object' ? (item as Record<string, unknown>) : {}
        const row: Record<string, unknown> = {}
        for (const itemField of field.itemFields) {
          const { value: itemValue, error } = cleanScalar(itemField, source[itemField.name], undefined)
          row[itemField.name] = itemValue
          if (error) errors[`${field.name}.${index}.${itemField.name}`] = error
        }
        return row
      })
      if (field.name === 'items' && group.key === 'banners') {
        ;(cleaned[field.name] as Record<string, unknown>[]).forEach((row, index) => {
          if (!row.image_desktop) errors[`items.${index}.image_desktop`] = 'Add a desktop image.'
        })
      }
    } else {
      const { value: fieldValue, error } = cleanScalar(field, input[field.name], group.defaults[field.name])
      cleaned[field.name] = fieldValue
      if (error) errors[field.name] = error
    }
  }

  return { value: cleaned, errors }
}

export function defaultConfigValues(): ConfigValues {
  return Object.fromEntries(
    (CONFIG_GROUPS as readonly ConfigGroup[]).map((group) => [group.key, withDefaults(group, undefined)]),
  ) as unknown as ConfigValues
}

// Shared by banners, popups and the announcement bar.
export function isWithinSchedule(item: { starts_at?: string; ends_at?: string }, now = Date.now()) {
  if (item.starts_at && new Date(item.starts_at).getTime() > now) return false
  if (item.ends_at && new Date(item.ends_at).getTime() <= now) return false
  return true
}
