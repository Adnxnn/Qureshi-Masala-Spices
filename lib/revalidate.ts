import { revalidatePath as nextRevalidatePath, revalidateTag } from 'next/cache'
import { CATALOG_TAG } from './public-data'

// Same as next/cache's revalidatePath, and it also refreshes the cached shop data,
// so every existing "page changed" call keeps products, stock and prices fresh.
export function revalidatePath(path: string, type?: 'page' | 'layout') {
  revalidateTag(CATALOG_TAG)
  if (type) nextRevalidatePath(path, type)
  else nextRevalidatePath(path)
}
