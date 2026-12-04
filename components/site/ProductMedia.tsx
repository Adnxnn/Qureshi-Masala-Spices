'use client'

import Image from 'next/image'

// Thumbnail strip for the product gallery (main image + extra images).
export function ProductThumbnails({ images, selected, onSelect, name }: { images: string[]; selected: number; onSelect: (index: number) => void; name: string }) {
  if (images.length < 2) return null
  return (
    <div className="mt-3 flex gap-2 overflow-x-auto pb-1" role="group" aria-label={`${name} photos`}>
      {images.map((src, index) => (
        <button
          key={`${src}-${index}`}
          type="button"
          onClick={() => onSelect(index)}
          aria-pressed={selected === index}
          aria-label={`Show photo ${index + 1} of ${images.length}`}
          className={`relative h-16 w-16 shrink-0 overflow-hidden rounded-[10px] border bg-black/20 ${selected === index ? 'border-[#d9ba79]' : 'border-white/15 hover:border-white/40'}`}
        >
          <Image src={src} alt="" fill sizes="64px" className="object-contain p-1" />
        </button>
      ))}
    </div>
  )
}

function youTubeId(url: string) {
  const match = url.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/)
  return match?.[1] ?? null
}

// Product video: YouTube links are embedded; direct .mp4/.webm files play inline.
export default function ProductMedia({ videoUrl, name }: { videoUrl?: string | null; name: string }) {
  if (!videoUrl) return null
  const id = youTubeId(videoUrl)
  return (
    <div className="mt-4 overflow-hidden rounded-[14px] border border-white/10 bg-black">
      {id ? (
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${id}`}
          title={`${name} video`}
          loading="lazy"
          allow="accelerometer; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
          className="aspect-video w-full"
        />
      ) : /\.(mp4|webm)(\?|$)/i.test(videoUrl) ? (
        <video src={videoUrl} controls preload="metadata" className="aspect-video w-full" aria-label={`${name} video`} />
      ) : (
        <a href={videoUrl} target="_blank" rel="noopener noreferrer" className="block p-4 text-sm text-[#e2c78d] underline-offset-4 hover:underline">Watch the {name} video ↗</a>
      )}
    </div>
  )
}
