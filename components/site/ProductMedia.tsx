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
          className={`relative h-[72px] w-[72px] shrink-0 overflow-hidden rounded-[12px] border-2 bg-[#fff3d4] transition-shadow ${selected === index ? 'border-[#22170f] shadow-[3px_3px_0_#22170f]' : 'border-[#22170f33] hover:border-[#22170f]'}`}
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
    <div className="mt-4 overflow-hidden rounded-[18px] border-2 border-[#22170f] bg-black shadow-[4px_4px_0_#22170f]">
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
        <a href={videoUrl} target="_blank" rel="noopener noreferrer" className="block bg-[#fff3d4] p-4 text-sm font-semibold text-[#9e3313] underline-offset-4 hover:underline">Watch the {name} video ↗</a>
      )}
    </div>
  )
}
