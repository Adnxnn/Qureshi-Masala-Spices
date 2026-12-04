'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import toast from 'react-hot-toast'
import { Copy, Loader2, Trash2, Upload } from 'lucide-react'
import { adminDeleteMedia, adminListMedia, type MediaFile, type MediaFolder } from '@/lib/media-actions'
import { uploadImage } from '@/components/admin/MediaPicker'

const FOLDERS: Array<{ value: MediaFolder; label: string }> = [
  { value: 'media', label: 'Media library' },
  { value: 'banners', label: 'Banners' },
  { value: 'products', label: 'Products' },
  { value: 'recipes', label: 'Recipes' },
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
      toast.error(error instanceof Error ? error.message : 'Could not load images.')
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
        toast.error(`${file.name}: ${error instanceof Error ? error.message : 'upload failed'}`)
      }
    }
    setUploading(false)
    if (done) toast.success(`${done} image${done > 1 ? 's' : ''} uploaded.`)
    if (input.current) input.current.value = ''
    await load(folder === 'banners' ? 'banners' : 'media')
    if (folder !== 'banners' && folder !== 'media') setFolder('media')
  }

  async function remove(file: MediaFile) {
    if (!window.confirm('Delete this image? Anything still using it will show a broken image.')) return
    try {
      await adminDeleteMedia(file.path)
      setFiles((current) => current?.filter((item) => item.path !== file.path) ?? null)
      toast.success('Image deleted.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not delete.')
    }
  }

  return (
    <div className="max-w-5xl">
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="royal-title text-5xl sm:text-6xl">Media Library</h1>
          <p className="mt-2 text-sm text-white/50">Upload images once and reuse them in banners, popups, pages and the menu.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="media-folder">Folder</label>
          <select id="media-folder" value={folder} onChange={(event) => setFolder(event.target.value as MediaFolder)} className="min-h-11 rounded-[2px] border border-white/10 bg-black px-3 text-sm text-white">
            {FOLDERS.map((entry) => <option key={entry.value} value={entry.value}>{entry.label}</option>)}
          </select>
          <input ref={input} type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={(event) => void upload(event.target.files)} />
          <button type="button" disabled={uploading} onClick={() => input.current?.click()} className="inline-flex min-h-11 items-center gap-2 rounded-[2px] bg-gold px-4 text-xs font-bold uppercase tracking-wider text-black hover:bg-white disabled:opacity-50">
            {uploading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} Upload images
          </button>
        </div>
      </div>

      {!files ? (
        <p className="py-16 text-center text-sm text-white/40"><Loader2 size={16} className="mr-2 inline animate-spin" />Loading…</p>
      ) : files.length === 0 ? (
        <p className="rounded-[2px] border border-dashed border-white/10 py-16 text-center text-sm text-white/40">No images in this folder yet.</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {files.map((file) => (
            <li key={file.path} className="overflow-hidden rounded-[2px] border border-white/10 bg-dark">
              <span className="relative block aspect-square bg-black">
                <Image src={file.url} alt="" fill sizes="220px" className="object-cover" />
              </span>
              <div className="flex items-center justify-between gap-1 px-2 py-1.5">
                <span className="truncate text-[11px] text-white/45">{file.size ? `${Math.round(file.size / 1024)} KB` : ''} {file.created_at ? new Date(file.created_at).toLocaleDateString('en-IN') : ''}</span>
                <span className="flex shrink-0">
                  <button type="button" aria-label="Copy image link" onClick={() => { void navigator.clipboard.writeText(file.url); toast.success('Link copied.') }} className="flex h-8 w-8 items-center justify-center text-white/50 hover:text-white"><Copy size={14} /></button>
                  {(file.folder === 'media' || file.folder === 'banners') && (
                    <button type="button" aria-label="Delete image" onClick={() => void remove(file)} className="flex h-8 w-8 items-center justify-center text-white/40 hover:text-red-300"><Trash2 size={14} /></button>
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
