// Registry of admin-editable setting groups. Each group is stored as one
// JSON value in site_config (published) / site_config_drafts (draft) and
// gets version history and rollback automatically. To add a new group,
// add an entry here and read it with getSiteConfig(key) on the server or
// useSiteConfig() in the browser. The admin editor is generated from it.

export type ConfigField =
  | { name: string; label: string; type: 'boolean'; help?: string }
  | { name: string; label: string; type: 'number'; min: number; max: number; step?: number; help?: string }
  | { name: string; label: string; type: 'text' | 'textarea' | 'email' | 'url' | 'phone'; maxLength: number; required?: boolean; help?: string; placeholder?: string }

export type ConfigGroup = {
  key: string
  label: string
  description: string
  fields: ConfigField[]
  defaults: Record<string, unknown>
}

export const CONFIG_GROUPS = [
  {
    key: 'features',
    label: 'Feature switches',
    description: 'Turn website sections and features on or off.',
    fields: [
      { name: 'show_deal_section', label: 'Deal of the day on homepage', type: 'boolean' },
      { name: 'show_bestsellers_section', label: 'Bestsellers / product strip on homepage', type: 'boolean' },
      { name: 'show_spice_finder', label: 'Spice finder on homepage', type: 'boolean' },
      { name: 'show_process_section', label: '“How we make it” on homepage', type: 'boolean', help: 'Also needs steps written in Admin → Homepage.' },
      { name: 'show_reviews_section', label: 'Customer reviews on homepage', type: 'boolean', help: 'Also needs at least one published review.' },
      { name: 'show_recipes', label: 'Recipes in the menu and on the homepage', type: 'boolean' },
      { name: 'show_favorites', label: 'Favourites (wishlist) heart in the header', type: 'boolean' },
    ],
    defaults: {
      show_deal_section: true,
      show_bestsellers_section: true,
      show_spice_finder: true,
      show_process_section: true,
      show_reviews_section: true,
      show_recipes: true,
      show_favorites: true,
    },
  },
  {
    key: 'business',
    label: 'Business rules & contact',
    description: 'Order rules and the contact details shown across the website.',
    fields: [
      { name: 'minimum_order_amount', label: 'Minimum order amount (₹, after discounts)', type: 'number', min: 0, max: 100000, step: 1 },
      { name: 'payment_window_minutes', label: 'Time to complete online payment (minutes)', type: 'number', min: 15, max: 120, step: 1, help: 'Unpaid orders are cancelled and their stock released after this.' },
      { name: 'whatsapp_number', label: 'WhatsApp number', type: 'phone', maxLength: 15, required: true, help: 'Country code and number, digits only, e.g. 918762117816.' },
      { name: 'contact_email', label: 'Contact email', type: 'email', maxLength: 120, required: true },
      { name: 'instagram_url', label: 'Instagram link', type: 'url', maxLength: 200 },
    ],
    defaults: {
      minimum_order_amount: 299,
      payment_window_minutes: 30,
      whatsapp_number: '918762117816',
      contact_email: 'Connect@qureshismasalaspices.com',
      instagram_url: 'https://www.instagram.com/qureshis_masala',
    },
  },
] as const satisfies readonly ConfigGroup[]

export type ConfigKey = (typeof CONFIG_GROUPS)[number]['key']

export type FeaturesConfig = { [K in keyof (typeof CONFIG_GROUPS)[0]['defaults']]: boolean }
export type BusinessConfig = {
  minimum_order_amount: number
  payment_window_minutes: number
  whatsapp_number: string
  contact_email: string
  instagram_url: string
}
export type ConfigValues = { features: FeaturesConfig; business: BusinessConfig }

export function getConfigGroup(key: string): ConfigGroup | undefined {
  return (CONFIG_GROUPS as readonly ConfigGroup[]).find((group) => group.key === key)
}

// Fill missing fields from defaults; drop unknown fields.
export function withDefaults(group: ConfigGroup, value: unknown): Record<string, unknown> {
  const source = value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
  return Object.fromEntries(group.fields.map((field) => [field.name, source[field.name] ?? group.defaults[field.name]]))
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// Validate and clean a submitted value. Returns errors by field name.
export function validateConfig(group: ConfigGroup, value: unknown): { value: Record<string, unknown>; errors: Record<string, string> } {
  const input = withDefaults(group, value)
  const cleaned: Record<string, unknown> = {}
  const errors: Record<string, string> = {}

  for (const field of group.fields) {
    const raw = input[field.name]
    switch (field.type) {
      case 'boolean':
        cleaned[field.name] = raw === true || raw === 'true'
        break
      case 'number': {
        const number = Number(raw)
        if (!Number.isFinite(number) || number < field.min || number > field.max) {
          errors[field.name] = `Enter a number from ${field.min} to ${field.max}.`
        }
        cleaned[field.name] = Number.isFinite(number) ? number : group.defaults[field.name]
        break
      }
      default: {
        const text = String(raw ?? '').trim().slice(0, field.maxLength)
        if (field.required && !text) errors[field.name] = 'This is required.'
        else if (text && field.type === 'email' && !EMAIL.test(text)) errors[field.name] = 'Enter a valid email address.'
        else if (text && field.type === 'url' && !/^https:\/\/\S+$/.test(text)) errors[field.name] = 'Enter a full link starting with https://'
        else if (text && field.type === 'phone' && !/^\d{10,15}$/.test(text)) errors[field.name] = 'Digits only, with country code (10–15 digits).'
        cleaned[field.name] = text
      }
    }
  }

  return { value: cleaned, errors }
}

export function defaultConfigValues(): ConfigValues {
  return Object.fromEntries((CONFIG_GROUPS as readonly ConfigGroup[]).map((group) => [group.key, { ...group.defaults }])) as ConfigValues
}
