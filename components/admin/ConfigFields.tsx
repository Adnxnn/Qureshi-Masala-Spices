'use client'

import { useState } from 'react'
import Image from 'next/image'
import { ArrowDown, ArrowUp, ChevronDown, GripVertical, ImageIcon, Plus, Trash2 } from 'lucide-react'
import MediaPicker from './MediaPicker'
import type { ConfigField, ListField, ScalarField } from '@/lib/config-registry'

export const inputClass =
  'min-h-11 w-full rounded-xl border border-[#cfc4b4] bg-white px-3 py-2.5 text-base text-[#1f1a14] placeholder:text-[#6b5c4d]/60 focus:border-[#c4431c] focus:outline-none aria-[invalid=true]:border-red-500'

// <input type="datetime-local"> uses the admin's local time; values are stored as ISO.
function toLocalInput(iso: unknown) {
  if (!iso) return ''
  const date = new Date(String(iso))
  if (Number.isNaN(date.getTime())) return ''
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

export function ScalarInput({ field, value, error, onChange, idPrefix }: { field: ScalarField; value: unknown; error?: string; onChange: (value: unknown) => void; idPrefix: string }) {
  const [picking, setPicking] = useState(false)
  const id = `${idPrefix}-${field.name}`
  const describedBy = error ? `${id}-error` : field.help ? `${id}-help` : undefined

  if (field.type === 'boolean') {
    return (
      <label htmlFor={id} className="flex min-h-11 cursor-pointer items-start justify-between gap-4 py-2">
        <span>
          <span className="text-base text-white/90">{field.label}</span>
          {field.help && <span className="mt-0.5 block text-sm text-white/55">{field.help}</span>}
        </span>
        <input id={id} type="checkbox" className="mt-0.5 h-6 w-6 shrink-0 accent-[#c4431c]" checked={value === true} onChange={(event) => onChange(event.target.checked)} />
      </label>
    )
  }

  let control: React.ReactNode
  switch (field.type) {
    case 'textarea':
      control = <textarea id={id} rows={3} maxLength={field.maxLength} className={inputClass} aria-invalid={Boolean(error)} aria-describedby={describedBy} value={String(value ?? '')} onChange={(event) => onChange(event.target.value)} placeholder={field.placeholder} />
      break
    case 'select':
      control = (
        <select id={id} className={inputClass} value={String(value ?? '')} onChange={(event) => onChange(event.target.value)}>
          {field.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      )
      break
    case 'color':
      control = (
        <div className="flex items-center gap-2">
          <input id={id} type="color" className="h-11 w-14 cursor-pointer rounded-xl border border-[#cfc4b4] bg-white" value={String(value || '#000000')} onChange={(event) => onChange(event.target.value)} />
          <input aria-label={`${field.label} colour code`} className={inputClass} value={String(value ?? '')} onChange={(event) => onChange(event.target.value)} maxLength={7} />
        </div>
      )
      break
    case 'datetime':
      control = (
        <div className="flex gap-2">
          <input id={id} type="datetime-local" className={inputClass} aria-invalid={Boolean(error)} value={toLocalInput(value)} onChange={(event) => onChange(event.target.value ? new Date(event.target.value).toISOString() : '')} />
          {value ? <button type="button" onClick={() => onChange('')} className="min-h-11 shrink-0 rounded-xl border border-[#cfc4b4] px-4 text-sm font-semibold text-white/70 hover:text-white">Clear date</button> : null}
        </div>
      )
      break
    case 'image':
      control = (
        <div className="flex items-center gap-3">
          <span className="relative flex h-16 w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#cfc4b4] bg-white">
            {value ? <Image src={String(value)} alt="" fill sizes="96px" className="object-cover" /> : <ImageIcon size={20} className="text-white/25" aria-hidden="true" />}
          </span>
          <div className="flex flex-wrap gap-2">
            <button id={id} type="button" onClick={() => setPicking(true)} className="min-h-11 rounded-xl border border-[#cfc4b4] px-5 text-sm font-semibold text-white/80 hover:border-gold/50">
              {value ? 'Change picture' : 'Choose a picture'}
            </button>
            {value ? <button type="button" onClick={() => onChange('')} className="min-h-11 rounded-xl border border-[#cfc4b4] px-5 text-sm font-semibold text-white/60 hover:text-red-300">Remove picture</button> : null}
          </div>
          {picking && <MediaPicker folder={field.folder} onClose={() => setPicking(false)} onSelect={(url) => { onChange(url); setPicking(false) }} />}
        </div>
      )
      break
    default:
      control = (
        <input
          id={id}
          type={field.type === 'number' ? 'number' : field.type === 'email' ? 'email' : field.type === 'url' ? 'url' : field.type === 'phone' ? 'tel' : 'text'}
          inputMode={field.type === 'phone' || field.type === 'number' ? 'numeric' : undefined}
          min={field.type === 'number' ? field.min : undefined}
          max={field.type === 'number' ? field.max : undefined}
          step={field.type === 'number' ? field.step : undefined}
          maxLength={'maxLength' in field ? field.maxLength : undefined}
          placeholder={'placeholder' in field ? field.placeholder : undefined}
          className={inputClass}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
          value={value === undefined || value === null ? '' : String(value)}
          onChange={(event) => onChange(event.target.value)}
        />
      )
  }

  return (
    <div className="py-2">
      <label htmlFor={id} className="mb-1.5 block text-base font-medium text-white/90">{field.label}</label>
      {control}
      {field.help && !error && <p id={`${id}-help`} className="mt-1 text-sm text-white/55">{field.help}</p>}
      {error && <p id={`${id}-error`} role="alert" className="mt-1 text-sm text-red-300">{error}</p>}
    </div>
  )
}

function itemTitle(field: ListField, item: Record<string, unknown>, index: number) {
  const first = field.itemFields[0]
  if (first?.type === 'select') {
    const option = first.options.find((entry) => entry.value === item[first.name])
    if (option) return option.label
  }
  const text = field.itemFields.map((itemField) => item[itemField.name]).find((value) => typeof value === 'string' && value && !String(value).startsWith('http'))
  return text ? String(text) : `${field.itemLabel[0].toUpperCase()}${field.itemLabel.slice(1)} ${index + 1}`
}

// Editable list: drag (or use the arrows) to reorder, open an item to edit it.
export function ListEditor({ field, value, errors, onChange }: { field: ListField; value: unknown; errors: Record<string, string>; onChange: (value: Record<string, unknown>[]) => void }) {
  const items = (Array.isArray(value) ? value : []) as Record<string, unknown>[]
  const [open, setOpen] = useState<number | null>(null)
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  // Fixed lists whose fields are only switches/dropdowns show on one line.
  const compact = field.fixedItems && field.itemFields.slice(1).every((itemField) => itemField.type === 'boolean' || itemField.type === 'select')

  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length || from === to) return
    const next = [...items]
    const [moved] = next.splice(from, 1)
    next.splice(to, 0, moved)
    onChange(next)
    if (open === from) setOpen(to)
  }
  const update = (index: number, name: string, fieldValue: unknown) => onChange(items.map((item, i) => (i === index ? { ...item, [name]: fieldValue } : item)))
  const blank = () => Object.fromEntries(field.itemFields.map((itemField) => [itemField.name, itemField.type === 'boolean' ? true : itemField.type === 'select' ? itemField.options[0].value : '']))

  return (
    <div className="py-2">
      <p className="mb-2 text-base font-medium text-white/90">{field.label}</p>
      <ol className="space-y-2">
        {items.map((item, index) => {
          const hasError = Object.keys(errors).some((key) => key.startsWith(`${field.name}.${index}.`))
          const title = itemTitle(field, item, index)
          return (
            <li
              key={index}
              draggable={!field.noReorder}
              onDragStart={() => setDragIndex(index)}
              onDragOver={(event) => event.preventDefault()}
              onDrop={() => { if (dragIndex !== null) move(dragIndex, index); setDragIndex(null) }}
              onDragEnd={() => setDragIndex(null)}
              className={`rounded-xl border bg-[#fbf8f2] ${hasError ? 'border-red-400/50' : dragIndex === index ? 'border-gold' : 'border-white/10'}`}
            >
              <div className="flex items-center gap-1 px-2 py-1">
                <GripVertical size={16} className="shrink-0 cursor-grab text-white/30" aria-hidden="true" />
                {compact ? (
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1">
                    <span className="min-w-0 flex-1 truncate text-base text-white/85">{title}</span>
                    {field.itemFields.slice(1).map((itemField) =>
                      itemField.type === 'boolean' ? (
                        <label key={itemField.name} className="flex min-h-11 items-center gap-2 text-sm text-white/70">
                          <input type="checkbox" className="h-5 w-5 accent-[#c4431c]" checked={item[itemField.name] === true} onChange={(event) => update(index, itemField.name, event.target.checked)} /> {itemField.label}
                        </label>
                      ) : itemField.type === 'select' ? (
                        <select key={itemField.name} aria-label={`${itemField.label} for ${title}`} className="min-h-11 rounded-xl border border-[#cfc4b4] bg-white px-2 text-sm text-[#1f1a14]" value={String(item[itemField.name] ?? '')} onChange={(event) => update(index, itemField.name, event.target.value)}>
                          {itemField.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                        </select>
                      ) : null,
                    )}
                  </div>
                ) : (
                  <button type="button" onClick={() => setOpen(open === index ? null : index)} aria-expanded={open === index} className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left text-base text-white/85">
                    <span className="truncate">{title}</span>
                    {'enabled' in item && item.enabled === false && <span className="shrink-0 text-sm text-white/50">(off)</span>}
                    <ChevronDown size={14} className={`ml-auto shrink-0 text-white/40 transition-transform ${open === index ? 'rotate-180' : ''}`} aria-hidden="true" />
                  </button>
                )}
                {!field.noReorder && <><button type="button" aria-label={`Move ${title} up`} disabled={index === 0} onClick={() => move(index, index - 1)} className="flex h-11 w-11 items-center justify-center text-white/55 hover:text-white disabled:opacity-25"><ArrowUp size={15} /></button>
                <button type="button" aria-label={`Move ${title} down`} disabled={index === items.length - 1} onClick={() => move(index, index + 1)} className="flex h-11 w-11 items-center justify-center text-white/55 hover:text-white disabled:opacity-25"><ArrowDown size={15} /></button></>}
                {!field.fixedItems && (
                  <button type="button" aria-label={`Remove ${title}`} onClick={() => { onChange(items.filter((_, i) => i !== index)); setOpen(null) }} className="flex h-11 w-11 items-center justify-center text-white/55 hover:text-red-300"><Trash2 size={15} /></button>
                )}
              </div>
              {!compact && open === index && (
                <div className="border-t border-white/5 px-3 pb-3">
                  {field.itemFields.map((itemField) => (
                    <ScalarInput
                      key={itemField.name}
                      idPrefix={`${field.name}-${index}`}
                      field={itemField}
                      value={item[itemField.name]}
                      error={errors[`${field.name}.${index}.${itemField.name}`]}
                      onChange={(fieldValue) => update(index, itemField.name, fieldValue)}
                    />
                  ))}
                </div>
              )}
            </li>
          )
        })}
      </ol>
      {!field.fixedItems && items.length < field.maxItems && (
        <button type="button" onClick={() => { onChange([...items, blank()]); setOpen(items.length) }} className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-xl border border-dashed border-[#b8ab97] px-5 text-sm font-semibold text-white/70 hover:border-gold/50 hover:text-white">
          <Plus size={14} /> Add {field.itemLabel}
        </button>
      )}
    </div>
  )
}

export function FieldInput({ field, value, errors, onChange }: { field: ConfigField; value: unknown; errors: Record<string, string>; onChange: (value: unknown) => void }) {
  if (field.type === 'list') return <ListEditor field={field} value={value} errors={errors} onChange={onChange} />
  return <ScalarInput idPrefix="field" field={field} value={value} error={errors[field.name]} onChange={onChange} />
}
