'use client'

import { createContext, useContext } from 'react'
import { defaultConfigValues, type ConfigValues } from './config-registry'

const SiteConfigContext = createContext<ConfigValues>(defaultConfigValues())

export function SiteConfigProvider({ value, children }: { value: ConfigValues; children: React.ReactNode }) {
  return <SiteConfigContext.Provider value={value}>{children}</SiteConfigContext.Provider>
}

// Published site settings (or drafts in admin preview mode).
export function useSiteConfig() {
  return useContext(SiteConfigContext)
}
