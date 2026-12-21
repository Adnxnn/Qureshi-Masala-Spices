import assert from 'node:assert/strict'
import { AVAILABILITY_LABEL, OUT_OF_STOCK_VALUE, comboRemaining, isMarkedOutOfStock, isSoldOut, remainingStock, variantStock } from '../lib/stock'
import { calculateDiscount, calculateOrderTotal } from '../lib/utils'
import { formatOrderNumber } from '../lib/order-number'
import { comboHasFish, comboSlugs, isCombo } from '../lib/combos'

let pass = 0
const t = (name: string, fn: () => void) => { fn(); pass++; console.log('ok -', name) }

const variant = (grams: number, stock = 0, price = 100) => ({ weight_grams: grams, price, stock_qty: stock }) as any
const product = (over: Record<string, unknown> = {}): any => ({
  id: 'p1', name: 'Chicken Masala', slug: 'chicken-masala', is_active: true, stock_mode: 'shared', stock_qty: 10,
  variants: [variant(100), variant(200)], attributes: [], tags: [], category_ids: [], ...over,
})
const line = (p: any, v: any, quantity: number): any => ({ product: p, variant: v, quantity })
const outOfStock = [{ label: AVAILABILITY_LABEL, value: OUT_OF_STOCK_VALUE }]

// ---- Stock and the In stock / Out of stock switch ----
t('product is sellable by default', () => { assert.equal(isMarkedOutOfStock(product()), false); assert.equal(isSoldOut(product()), false) })
t('the admin switch marks a product out of stock without touching stock numbers', () => {
  const p = product({ attributes: outOfStock })
  assert.equal(isMarkedOutOfStock(p), true); assert.equal(isSoldOut(p), true)
  assert.equal(variantStock(p, p.variants[0]), 0); assert.equal(p.stock_qty, 10)
})
t('the switch is case and spacing tolerant', () => {
  assert.equal(isMarkedOutOfStock(product({ attributes: [{ label: ' availability ', value: ' OUT_OF_STOCK ' }] })), true)
  assert.equal(isMarkedOutOfStock(product({ attributes: [{ label: 'Availability', value: 'in_stock' }] })), false)
})
t('stock reaching 0 also counts as sold out; inactive products are sold out', () => {
  assert.equal(isSoldOut(product({ stock_qty: 0 })), true)
  assert.equal(isSoldOut(product({ is_active: false })), true)
  assert.equal(isSoldOut(product({ variants: [] })), true)
})
t('shared stock: items in the cart reduce what can still be added', () => {
  const p = product({ stock_qty: 5 })
  assert.equal(remainingStock([line(p, p.variants[0], 2), line(p, p.variants[1], 1)], p, p.variants[0]), 2)
  assert.equal(remainingStock([], p, p.variants[0]), 5)
})
t('per-variant stock is counted per pack size', () => {
  const p = product({ stock_mode: 'per_variant', variants: [variant(100, 3), variant(200, 0)] })
  assert.equal(variantStock(p, p.variants[0]), 3); assert.equal(variantStock(p, p.variants[1]), 0)
  assert.equal(isSoldOut(p), false)
  assert.equal(isSoldOut(product({ stock_mode: 'per_variant', variants: [variant(100, 0), variant(200, 0)] })), true)
  assert.equal(remainingStock([line(p, p.variants[0], 2)], p, p.variants[0]), 1)
})

// ---- Combos ----
const pack = (id: string, stock: number) => ({ id, name: id, slug: id, stock })
const combo = (over: Record<string, unknown> = {}): any => product({
  id: 'c1', slug: 'murgh-mania-combo', tags: ['combo'], stock_qty: 50, variants: [variant(1, 0, 129)],
  bundle: [pack('a', 5), pack('b', 3), pack('c', 8), pack('d', 8)],
  attributes: [{ label: 'Combo packs', value: 'a, b, c, d' }], ...over,
})
t('combo is limited by its scarcest pack', () => assert.equal(comboRemaining([], combo()), 3))
t('combos in the cart share pack stock', () => {
  const c = combo(); assert.equal(comboRemaining([line(c, c.variants[0], 2)], c), 1)
})
t('a combo with an out-of-stock switch cannot be bought', () => assert.equal(comboRemaining([], combo({ attributes: [...outOfStock, { label: 'Combo packs', value: 'a, b' }] })), 0))
t('combo detection and pack slugs', () => {
  assert.equal(isCombo(combo()), true); assert.equal(isCombo(product()), false)
  assert.deepEqual(comboSlugs(combo()), ['a', 'b', 'c', 'd'])
  assert.equal(typeof comboHasFish(combo()), 'boolean')
})

// ---- Pricing and order numbers ----
t('percentage and fixed promo codes', () => {
  assert.equal(calculateDiscount(500, { type: 'percentage', discount: 10 } as any), 50)
  assert.equal(calculateDiscount(500, { type: 'fixed', discount: 100 } as any), 100)
  assert.equal(calculateDiscount(80, { type: 'fixed', discount: 100 } as any), 80)
  assert.equal(calculateDiscount(500, null), 0)
})
t('order total never goes below zero and has no delivery line', () => {
  assert.equal(calculateOrderTotal(579).total, 579); assert.equal(calculateOrderTotal(100, { type: 'percentage', discount: 100 } as any).total, 0)
  assert.equal(calculateOrderTotal(579).deliveryCharge, 0)
})
t('order numbers read QMS-1041, older orders fall back to the id', () => {
  assert.equal(formatOrderNumber({ order_number: 1041, id: 'abcdef12-0000' }), 'QMS-1041')
  assert.equal(formatOrderNumber({ order_number: null, id: 'abcdef12-0000' }), '#ABCDEF12')
})
console.log(`\n${pass} tests passed`)
