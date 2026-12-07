import type { Metadata } from 'next'
import { pageMeta } from '@/lib/seo'

export const metadata: Metadata = pageMeta({ title: "Masala Recipes: Biryani, Kebab, Chicken & Fish", description: "Step-by-step recipes for biryani, kebabs, chicken curry and fish fry made with QMS masalas. Find the right blend for every dish.", path: '/recipes' })

export default function RecipesLayout({ children }: { children: React.ReactNode }) {
  return children
}
