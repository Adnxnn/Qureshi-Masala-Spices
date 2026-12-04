import Link from 'next/link'
import { adminSearch } from '@/lib/team-actions'
import { formatOrderNumber } from '@/lib/order-number'

export const dynamic = 'force-dynamic'

function Group({ title, children, empty }: { title: string; children: React.ReactNode; empty: boolean }) {
  if (empty) return null
  return (
    <section className="rounded-[2px] border border-white/10 bg-dark">
      <h2 className="border-b border-white/10 px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-white/50">{title}</h2>
      <ul className="divide-y divide-white/5">{children}</ul>
    </section>
  )
}

export default async function AdminSearchPage({ searchParams }: { searchParams: { q?: string } }) {
  const q = (searchParams.q ?? '').trim()
  const results = await adminSearch(q)
  const total = results.orders.length + results.products.length + results.customers.length + results.pages.length

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <h1 className="royal-title text-5xl sm:text-6xl">Search</h1>
        <form action="/admin/search" className="mt-4" role="search">
          <label htmlFor="search-page-q" className="sr-only">Search</label>
          <input id="search-page-q" name="q" type="search" defaultValue={q} autoFocus placeholder="Order number, customer name, phone, email or product" className="min-h-12 w-full rounded-[2px] border border-white/10 bg-black px-4 text-base text-white placeholder:text-white/30 focus:border-gold focus:outline-none" />
        </form>
        {q.length >= 2 && <p className="mt-3 text-sm text-white/45">{total} result{total === 1 ? '' : 's'} for “{q}”</p>}
        {q.length > 0 && q.length < 2 && <p className="mt-3 text-sm text-white/45">Type at least 2 characters.</p>}
      </div>

      <Group title="Admin pages" empty={!results.pages.length}>
        {results.pages.map((page) => <li key={page.href}><Link href={page.href} className="block px-4 py-3 text-sm text-white/85 hover:bg-white/5">{page.label}</Link></li>)}
      </Group>

      <Group title="Orders" empty={!results.orders.length}>
        {results.orders.map((order) => (
          <li key={order.id}>
            <Link href={`/admin/orders?q=${encodeURIComponent(order.order_number ? String(order.order_number) : order.customer_phone || order.customer_name)}`} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm hover:bg-white/5">
              <span><span className="font-mono text-gold">{formatOrderNumber(order)}</span> <span className="text-white/85">{order.customer_name}</span> <span className="text-white/40">· {order.customer_phone}</span></span>
              <span className="text-xs text-white/50">₹{Number(order.total_amount).toLocaleString('en-IN')} · {order.status.replace('_', ' ')} · {new Date(order.created_at).toLocaleDateString('en-IN')}</span>
            </Link>
          </li>
        ))}
      </Group>

      <Group title="Customers" empty={!results.customers.length}>
        {results.customers.map((customer) => (
          <li key={customer.id}>
            <Link href={`/admin/orders?q=${encodeURIComponent(customer.email || customer.phone || customer.full_name)}`} className="block px-4 py-3 text-sm hover:bg-white/5">
              <span className="text-white/85">{customer.full_name}</span> <span className="text-white/40">· {customer.email} · {customer.phone}</span>
            </Link>
          </li>
        ))}
      </Group>

      <Group title="Products" empty={!results.products.length}>
        {results.products.map((product) => (
          <li key={product.id}>
            <Link href="/admin/products" className="flex justify-between px-4 py-3 text-sm hover:bg-white/5">
              <span className="text-white/85">{product.name}{!product.is_active && <span className="text-white/40"> · hidden</span>}</span>
              <span className="text-xs text-white/50">{product.stock_qty} in stock</span>
            </Link>
          </li>
        ))}
      </Group>
    </div>
  )
}
