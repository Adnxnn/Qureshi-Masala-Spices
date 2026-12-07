import { getPublicRecipes } from '@/lib/actions'
import RecipesClient from './RecipesClient'
import type { Metadata } from 'next'
import { pageMeta } from '@/lib/seo'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = pageMeta({ title: "Masala Recipes: Biryani, Kebab, Chicken & Fish", description: "Step-by-step recipes for biryani, kebabs, chicken curry and fish fry made with QMS masalas. Find the right blend for every dish.", path: '/recipes' })

export default async function RecipesPage() {
  const recipes = await getPublicRecipes()
  return <RecipesClient allRecipes={recipes} />
}
