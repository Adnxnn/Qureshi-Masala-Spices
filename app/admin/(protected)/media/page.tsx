'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import toast from 'react-hot-toast'
import { Copy, Loader2, Trash2, Upload } from 'lucide-react'
import { adminDeleteMedia, adminListMedia, type MediaFile, type MediaFolder } from '@/lib/media-actions'
import { uploadImage } from '@/components/admin/MediaPicker'

const FOLDERS: Array<{ value: MediaFolder; label: string }> = [
  { value: 'media', label: 'All pictures' },
  { value: 'banners', label: 'Banner pictures' },
  { value: 'products', label: 'Product pictures' },
  { value: 'recipes', label: 'Recipe pictures' },
]

export default function MediaLibraryPage() {
  const [folder, setFolder] = useState<MediaFolder>('media')
  const [files, setFiles] = useState<MediaFile[] | null>(null)
  const [uploading, setUploading] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  const load = useCallback(async (target: MediaFolder) => {
    setFiles(null)
    try {
      setFiles(await adminListMedia(target))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not load the pictures.')
      setFiles([])
    }
  }, [])

  useEffect(() => {
    void load(folder)
  }, [folder, load])

  async function upload(list: FileList | null) {
    if (!list?.length) return
    setUploading(true)
    let done = 0
    for (const file of Array.from(list)) {
      try {
        await uploadImage(file, folder === 'banners' ? 'banners' : 'media')
        done += 1
      } catch (error) {
        toast.error(`${file.name}: ${error instanceof Error ? error.message : 'the picture did not upload'}`)
      }
    }
    setUploading(false)
    if (done) toast.success(`${done} picture${done > 1 ? 's' : ''} added.`)
    if (input.current) input.current.value = ''
    await load(folder === 'banners' ? 'banners' : 'media')
    if (folder !== 'banners' && folder !== 'media') setFolder('media')
  }

  async function remove(file: MediaFile) {
    if (!window.confirm('Delete this picture for good? If a banner or page still uses it, that spot will look empty.')) return
    try {
      await adminDeleteMedia(file.path)
      setFiles((current) => current?.filter((item) => item.path !== file.path) ?? null)
      toast.success('Picture deleted.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not delete the picture.')
    }
  }

  return (
    <div className="max-w-5xl">
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="royal-title">Pictures</h1>
          <p className="mt-2 text-base text-white/60">Add a picture once, then use it again on banners, popups, pages and the menu.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="media-folder">Which pictures to show</label>
          <select id="media-folder" value={folder} onChange={(event) => setFolder(event.target.value as MediaFolder)} className="min-h-11 rounded-xl border border-[#cfc4b4] bg-white px-3 text-base text-[#1f1a14]">
            {FOLDERS.map((entry) => <option key={entry.value} value={entry.value}>{entry.label}</option>)}
          </select>
          <input ref={input} type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={(event) => void upload(event.target.files)} />
          <button type="button" disabled={uploading} onClick={() => input.current?.click()} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-gold px-5 text-sm font-semibold text-black hover:bg-white disabled:opacity-50">
            {uploading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} Upload images
          </button>
        </div>
      </div>

      {!files ? (
        <p className="py-16 text-center text-base text-white/55"><Loader2 size={16} className="mr-2 inline animate-spin" />Loading…</p>
      ) : files.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[#cfc4b4] py-16 text-center text-base text-white/55">No pictures here yet. Tap ?Add pictures? to add some.</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {files.map((file) => (
            <li key={file.path} className="overflow-hidden rounded-xl border border-white/10 bg-dark">
              <span className="relative block aspect-square bg-[#f5f1ea]">
                <Image src={file.url} alt="" fill sizes="220px" className="object-cover" />
              </span>
              <div className="flex items-center justify-between gap-1 px-2 py-1">
                <span className="truncate text-xs text-white/55">{file.size ? `${Math.round(file.size / 1024)} KB` : ''} {file.created_at ? new Date(file.created_at).toLocaleDateString('en-IN') : ''}</span>
                <span className="flex shrink-0">
                  <button type="button" aria-label="Copy the picture link" onClick={() => { void navigator.clipboard.writeText(file.url); toast.success('Link copied.') }} className="flex h-11 w-11 items-center justify-center text-white/60 hover:text-white"><Copy size={14} /></button>
                  {(file.folder === 'media' || file.folder === 'banners') && (
                    <button type="button" aria-label="Delete this picture for good" onClick={() => void remove(file)} className="flex h-11 w-11 items-center justify-center text-white/60 hover:text-red-300"><Trash2 size={14} /></button>
                  )}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
