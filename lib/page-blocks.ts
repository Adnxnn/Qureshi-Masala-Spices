// Building blocks for custom pages. Each block type lists its fields with
// the same field definitions as the settings registry, so the admin editor
// and validation are shared. To add a block type, add it here and render
// it in components/site/PageBlocks.tsx.

import { cleanScalar, type ScalarField } from './config-registry'

export const BLOCK_TYPES = {
  heading: {
    label: 'Heading',
    fields: [
      { name: 'eyebrow', label: 'Small text above (optional)', type: 'text', maxLength: 60 },
      { name: 'text', label: 'Heading', type: 'text', maxLength: 140, required: true },
      { name: 'highlight', label: 'Highlighted second line (optional)', type: 'text', maxLength: 140 },
      { name: 'align', label: 'Alignment', type: 'select', options: [{ value: 'left', label: 'Left' }, { value: 'center', label: 'Centre' }] },
    ],
  },
  text: {
    label: 'Text',
    fields: [
      { name: 'text', label: 'Text (leave a blank line between paragraphs)', type: 'textarea', maxLength: 4000, required: true },
      { name: 'align', label: 'Alignment', type: 'select', options: [{ value: 'left', label: 'Left' }, { value: 'center', label: 'Centre' }] },
    ],
  },
  image: {
    label: 'Image',
    fields: [
      { name: 'image', label: 'Image', type: 'image', folder: 'media' },
      { name: 'alt', label: 'Image description (for screen readers)', type: 'text', maxLength: 160, required: true },
      { name: 'caption', label: 'Caption (optional)', type: 'text', maxLength: 160 },
      { name: 'link', label: 'Link (optional)', type: 'link', maxLength: 300 },
    ],
  },
  banner: {
    label: 'Banner',
    fields: [
      { name: 'image_desktop', label: 'Desktop image', type: 'image', folder: 'banners' },
      { name: 'image_mobile', label: 'Mobile image (optional)', type: 'image', folder: 'banners' },
      { name: 'alt', label: 'Image description', type: 'text', maxLength: 160, required: true },
      { name: 'link', label: 'Link (optional)', type: 'link', maxLength: 300 },
      { name: 'countdown_ends_at', label: 'Countdown to (optional)', type: 'datetime' },
    ],
  },
  button: {
    label: 'Button',
    fields: [
      { name: 'label', label: 'Button text', type: 'text', maxLength: 40, required: true },
      { name: 'link', label: 'Link', type: 'link', maxLength: 300, required: true },
      { name: 'style', label: 'Style', type: 'select', options: [{ value: 'primary', label: 'Filled' }, { value: 'outline', label: 'Outline' }] },
      { name: 'align', label: 'Alignment', type: 'select', options: [{ value: 'left', label: 'Left' }, { value: 'center', label: 'Centre' }] },
    ],
  },
  products: {
    label: 'Products',
    fields: [
      { name: 'title', label: 'Title (optional)', type: 'text', maxLength: 80 },
      { name: 'source', label: 'Which products', type: 'select', options: [{ value: 'bestsellers', label: 'Bestsellers' }, { value: 'all', label: 'All products' }, { value: 'picked', label: 'Products I choose' }] },
      { name: 'slugs', label: 'Chosen products (product links, comma-separated, e.g. biryani-masala, kebab-masala)', type: 'textarea', maxLength: 1000, help: 'Only used for “Products I choose”.' },
      { name: 'limit', label: 'How many to show', type: 'number', min: 1, max: 24, step: 1 },
    ],
  },
  spacer: {
    label: 'Space',
    fields: [
      { name: 'size', label: 'Size', type: 'select', options: [{ value: 'small', label: 'Small' }, { value: 'medium', label: 'Medium' }, { value: 'large', label: 'Large' }] },
    ],
  },
} as const satisfies Record<string, { label: string; fields: readonly ScalarField[] }>

export type BlockType = keyof typeof BLOCK_TYPES
export type PageBlock = { type: BlockType } & Record<string, unknown>

export const MAX_BLOCKS = 40

export function blankBlock(type: BlockType): PageBlock {
  const fields = BLOCK_TYPES[type].fields as readonly ScalarField[]
  return {
    type,
    ...Object.fromEntries(
      fields.map((field) => [field.name, field.type === 'select' ? field.options[0].value : field.type === 'number' ? 8 : field.type === 'boolean' ? false : '']),
    ),
  }
}

// Validate blocks; errors keyed "index.field".
export function validateBlocks(input: unknown): { blocks: PageBlock[]; errors: Record<string, string> } {
  const list = Array.isArray(input) ? input.slice(0, MAX_BLOCKS) : []
  const errors: Record<string, string> = {}
  const blocks: PageBlock[] = []

  list.forEach((raw, index) => {
    const source = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
    const type = source.type as BlockType
    const definition = BLOCK_TYPES[type]
    if (!definition) return
    const block: PageBlock = { type }
    for (const field of definition.fields as readonly ScalarField[]) {
      const { value, error } = cleanScalar(field, source[field.name], field.type === 'select' ? field.options[0].value : undefined)
      block[field.name] = value
      if (error) errors[`${blocks.length}.${field.name}`] = error
    }
    if ((type === 'image' && !block.image) || (type === 'banner' && !block.image_desktop)) {
      errors[`${blocks.length}.${type === 'image' ? 'image' : 'image_desktop'}`] = 'Add an image.'
    }
    blocks.push(block)
  })

  return { blocks, errors }
}

export function slugify(text: string) {
  return text
    .toLowerCase()
    .trim()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
}
