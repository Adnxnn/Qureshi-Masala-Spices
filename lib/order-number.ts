// "QMS-1042". Falls back to the first characters of the id for any order
// created before order numbers existed.
export function formatOrderNumber(order: { order_number?: number | string | null; id: string }) {
  return order.order_number ? `QMS-${order.order_number}` : `#${order.id.slice(0, 8).toUpperCase()}`
}
