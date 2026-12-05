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
  if (!response.ok || !result?.success) throw new Error(result?.error || 'The picture did not upload. Please try again.')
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
      toast.error(error instanceof Error ? error.message : 'Could not load the pictures.')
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
      toast.success('Picture added.')
      onSelect(url)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'The picture did not upload. Please try again.')
    } finally {
      setUploading(false)
    }
  }

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onClick={(event) => { if (event.target === event.currentTarget) dialog.current?.close() }}
      className="m-auto w-[min(860px,calc(100%-24px))] rounded-2xl border border-[#e4dccf] bg-white p-0 text-[#1f1a14] backdrop:bg-black/75"
      aria-labelledby="media-picker-title"
    >
      <div className="flex items-center justify-between border-b border-[#e4dccf] px-4 py-3">
        <h2 id="media-picker-title" className="text-lg font-semibold">Choose a picture</h2>
        <button type="button" aria-label="Close" onClick={() => dialog.current?.close()} className="flex h-11 w-11 items-center justify-center text-white/60 hover:text-white"><X size={18} /></button>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-b border-[#e4dccf] px-4 py-3">
        <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={(event) => void handleUpload(event.target.files?.[0])} />
        <button type="button" disabled={uploading} onClick={() => fileInput.current?.click()} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-gold px-5 text-sm font-semibold text-black hover:bg-white disabled:opacity-50">
          {uploading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} Upload new
        </button>
        <span className="text-sm text-white/55">JPG, PNG, WebP or GIF. Up to 5 MB</span>
        <label className="ml-auto text-sm text-white/60">
          <span className="sr-only">Which pictures to show</span>
          <select value={libraryFolder} onChange={(event) => setLibraryFolder(event.target.value as MediaFolder)} className="min-h-11 rounded-xl border border-[#cfc4b4] bg-white px-2 text-base text-[#1f1a14]">
            <option value="media">All pictures</option>
            <option value="banners">Banner pictures</option>
            <option value="products">Product pictures</option>
            <option value="recipes">Recipe pictures</option>
          </select>
        </label>
      </div>
      <div className="max-h-[60vh] overflow-y-auto p-4">
        {!files ? (
          <p className="py-10 text-center text-base text-white/55"><Loader2 size={16} className="mr-2 inline animate-spin" />Loading…</p>
        ) : files.length === 0 ? (
          <p className="py-10 text-center text-base text-white/55">No pictures here yet. Tap ?Upload a new picture? above.</p>
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {files.map((file) => (
              <li key={file.path}>
                <button type="button" onClick={() => onSelect(file.url)} className="group block w-full overflow-hidden rounded-xl border border-[#e4dccf] bg-white text-left hover:border-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold">
                  <span className="relative block aspect-square">
                    <Image src={file.url} alt="" fill sizes="200px" className="object-cover" />
                  </span>
                  <span className="block truncate px-2 py-1 text-xs text-white/55">{file.created_at ? new Date(file.created_at).toLocaleDateString('en-IN') : file.name}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </dialog>
  )
}
