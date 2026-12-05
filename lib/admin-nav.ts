// Admin menu in plain words, grouped, with a short hint and a small
// "how to" for each page. Shared by the sidebar, the page help box and the
// dashboard so they always say the same thing.
import type { Permission } from './permissions'

export type AdminIconName =
  | 'dashboard' | 'products' | 'recipes' | 'orders' | 'promos' | 'homepage' | 'settings' | 'site'
  | 'team' | 'activity' | 'storefront' | 'pages' | 'media' | 'categories' | 'returns' | 'reports'
  | 'ordersettings' | 'customers' | 'inventory' | 'whatsapp'

export type AdminNavItem = {
  href: string
  label: string
  hint: string
  icon: AdminIconName
  permission: Permission
  group: string
  steps?: string[]          // shown in the help box at the top of the page
}

export const ADMIN_GROUPS = ['Start here', 'Orders & customers', 'Products', 'Website', 'Settings'] as const

export const ADMIN_NAV: AdminNavItem[] = [
  { group: 'Start here', href: '/admin', label: 'Home', hint: 'Today at a glance', icon: 'dashboard', permission: 'dashboard' },

  { group: 'Orders & customers', href: '/admin/orders', label: 'Orders', hint: 'See and update orders', icon: 'orders', permission: 'orders',
    steps: ['Click an order to open it.', 'Press the next status button (for example "Packed") when you finish a step. The customer gets an email.', 'Use the search box to find an order by number, name or phone.'] },
  { group: 'Orders & customers', href: '/admin/customers', label: 'Customers', hint: 'Who buys from you', icon: 'customers', permission: 'customers',
    steps: ['Click a name to see their orders.', 'Add a private note or tag (only your team sees it).', 'Use "Export" to download the list.'] },
  { group: 'Orders & customers', href: '/admin/returns', label: 'Returns', hint: 'Return and exchange requests', icon: 'returns', permission: 'orders',
    steps: ['New requests appear at the top.', 'Press Approve or Reject.', 'When the parcel comes back, press Received to put the stock back.'] },
  { group: 'Orders & customers', href: '/admin/reports', label: 'Sales numbers', hint: 'Money in, best sellers', icon: 'reports', permission: 'orders',
    steps: ['Pick a date range at the top.', 'Download the orders as a spreadsheet with "Orders CSV".'] },

  { group: 'Products', href: '/admin/products', label: 'Products', hint: 'Add or edit spices, prices, photos', icon: 'products', permission: 'products',
    steps: ['Use the add button at the top for a new spice, or press Edit on a product to change it.', 'Change the name, photo, pack sizes or prices, then press Save.', 'To hide a product from the shop, change it in the Visibility box.'] },
  { group: 'Products', href: '/admin/inventory', label: 'Stock', hint: 'How many packs are left', icon: 'inventory', permission: 'products',
    steps: ['Find the product and press "Adjust".', 'Choose Add, Remove or Set to, type the number and press Save.', 'Items running low show at the top of Home.'] },
  { group: 'Products', href: '/admin/promotions', label: 'Offers & coupons', hint: 'Discounts and coupon codes', icon: 'promos', permission: 'promos',
    steps: ['Press "New offer".', 'Choose the type (for example 10% off), type a coupon code if you want one, and press Save.', 'Switch an offer off to stop it.'] },
  { group: 'Products', href: '/admin/categories', label: 'Categories', hint: 'Groups like Chicken or Veg', icon: 'categories', permission: 'products',
    steps: ['Type a name and add the category.', 'Put products in a category from the product page (Categories box).'] },
  { group: 'Products', href: '/admin/recipes', label: 'Recipes', hint: 'Cooking ideas on the website', icon: 'recipes', permission: 'recipes',
    steps: ['Press "New Recipe", or open a recipe to edit it.', 'Add a photo, ingredients and steps, then press Save.'] },

  { group: 'Website', href: '/admin/storefront', label: 'Website look', hint: 'Homepage, banners, menu, popup', icon: 'storefront', permission: 'site_config',
    steps: ['Open a section, change the words or picture.', 'Press "Save draft". Press "Preview my drafts" to see it on the website.', 'Press "Publish" to make it live for customers.'] },
  { group: 'Website', href: '/admin/homepage', label: 'Deal of the day & reviews', hint: 'Daily offer and customer reviews', icon: 'homepage', permission: 'homepage',
    steps: ['Pick a product and a discount for the deal of the day.', 'Add customer reviews to show on the homepage.'] },
  { group: 'Website', href: '/admin/pages', label: 'Extra pages', hint: 'Make your own pages', icon: 'pages', permission: 'homepage',
    steps: ['Type a page title and create the page, then add blocks of text and pictures.', 'Publish it, then add the link to the menu in Website look.'] },
  { group: 'Website', href: '/admin/media', label: 'Pictures', hint: 'All your uploaded pictures', icon: 'media', permission: 'homepage',
    steps: ['Press Upload to add pictures.', 'Copy a picture link to use it anywhere.'] },

  { group: 'Settings', href: '/admin/settings', label: 'Shop controls', hint: 'Open or close shop, pack sizes', icon: 'settings', permission: 'store_settings',
    steps: ['Switch "Taking orders" off to pause the shop.', 'Switch pack sizes (200 g, 500 g, 1 kg) on or off.', 'Press Save at the bottom.'] },
  { group: 'Settings', href: '/admin/whatsapp', label: 'WhatsApp', hint: 'Order alerts on your phone', icon: 'whatsapp', permission: 'store_settings',
    steps: ['Press "Set up WhatsApp for me". The website connects itself to Meta.', 'Press "Send me a test order" and tap Confirm on your phone.', 'After that, every new order comes to your WhatsApp with Confirm and Reject buttons.'] },
  { group: 'Settings', href: '/admin/order-settings', label: 'Order steps & invoice', hint: 'Order emails, invoice details', icon: 'ordersettings', permission: 'site_config',
    steps: ['Change the order steps and the emails customers get.', 'Fill in your GST and FSSAI numbers for invoices.', 'Press "Save draft", then "Publish".'] },
  { group: 'Settings', href: '/admin/site-settings', label: 'Shop settings', hint: 'Phone, email, minimum order', icon: 'site', permission: 'site_config',
    steps: ['Change your WhatsApp number, email or Instagram link.', 'Press "Save draft", then "Publish".'] },
  { group: 'Settings', href: '/admin/team', label: 'My team', hint: 'Who can use this panel', icon: 'team', permission: 'team',
    steps: ['Type a person’s email and choose what they can do.', 'They must have signed up on the website first.'] },
  { group: 'Settings', href: '/admin/activity', label: 'What changed', hint: 'Who changed what, and when', icon: 'activity', permission: 'activity' },
]

export function findAdminNavItem(pathname: string) {
  return ADMIN_NAV.filter((item) => (item.href === '/admin' ? pathname === '/admin' : pathname.startsWith(item.href)))
    .sort((a, b) => b.href.length - a.href.length)[0]
}
