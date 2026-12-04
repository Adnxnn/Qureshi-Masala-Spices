'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import toast from 'react-hot-toast'
import { Loader2, Upload, X } from 'lucide-react'
import { adminListMedia, type MediaFile, type MediaFolder } from '@/lib/media-actions'

export async function uploadImage(file: File, folder: MediaFolder): Promise<string> {
  const body = new FormData()
  body.append('file', file)
  body.append('folder', folder)
  const response = await fetch('/api/upload', { method: 'POST', body })
  const result = await response.json().catch(() => null)
  if (!response.ok || !result?.success) throw new Error(result?.error || 'Upload failed.')
  return result.imageUrl as string
}

// Upload a new image or pick one already in the library.
export default function MediaPicker({
  folder,
  onSelect,
  onClose,
}: {
  folder: MediaFolder
  onSelect: (url: string) => void
  onClose: () => void
}) {
  const [files, setFiles] = useState<MediaFile[] | null>(null)
  const [libraryFolder, setLibraryFolder] = useState<MediaFolder>(folder)
  const [uploading, setUploading] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)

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
    dialog.current?.showModal()
  }, [])

  useEffect(() => {
    void load(libraryFolder)
  }, [libraryFolder, load])

  async function handleUpload(file: File | undefined) {
    if (!file) return
    setUploading(true)
    try {
      const url = await uploadImage(file, folder)
      toast.success('Image uploaded.')
      onSelect(url)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Upload failed.')
    } finally {
      setUploading(false)
    }
  }

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onClick={(event) => { if (event.target === event.currentTarget) dialog.current?.close() }}
      className="m-auto w-[min(860px,calc(100%-24px))] rounded-[3px] border border-white/10 bg-[#0d0b09] p-0 text-white backdrop:bg-black/75"
      aria-labelledby="media-picker-title"
    >
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
        <h2 id="media-picker-title" className="text-sm font-semibold">Choose an image</h2>
        <button type="button" aria-label="Close" onClick={() => dialog.current?.close()} className="flex h-10 w-10 items-center justify-center text-white/60 hover:text-white"><X size={18} /></button>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-b border-white/10 px-4 py-3">
        <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={(event) => void handleUpload(event.target.files?.[0])} />
        <button type="button" disabled={uploading} onClick={() => fileInput.current?.click()} className="inline-flex min-h-10 items-center gap-2 rounded-[2px] bg-gold px-4 text-xs font-bold uppercase tracking-wider text-black hover:bg-white disabled:opacity-50">
          {uploading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} Upload new
        </button>
        <span className="text-xs text-white/40">JPG, PNG, WebP or GIF up to 5 MB</span>
        <label className="ml-auto text-xs text-white/50">
          <span className="sr-only">Folder</span>
          <select value={libraryFolder} onChange={(event) => setLibraryFolder(event.target.value as MediaFolder)} className="min-h-10 rounded-[2px] border border-white/10 bg-black px-2 text-sm text-white">
            <option value="media">Media library</option>
            <option value="banners">Banners</option>
            <option value="products">Products</option>
            <option value="recipes">Recipes</option>
          </select>
        </label>
      </div>
      <div className="max-h-[60vh] overflow-y-auto p-4">
        {!files ? (
          <p className="py-10 text-center text-sm text-white/40"><Loader2 size={16} className="mr-2 inline animate-spin" />Loading…</p>
        ) : files.length === 0 ? (
          <p className="py-10 text-center text-sm text-white/40">No images here yet. Upload one above.</p>
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {files.map((file) => (
              <li key={file.path}>
                <button type="button" onClick={() => onSelect(file.url)} className="group block w-full overflow-hidden rounded-[2px] border border-white/10 bg-black text-left hover:border-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold">
                  <span className="relative block aspect-square">
                    <Image src={file.url} alt="" fill sizes="200px" className="object-cover" />
                  </span>
                  <span className="block truncate px-2 py-1 text-[11px] text-white/45">{file.created_at ? new Date(file.created_at).toLocaleDateString('en-IN') : file.name}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </dialog>
  )
}
