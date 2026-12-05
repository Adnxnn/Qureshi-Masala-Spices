'use client'

import { create } from 'zustand'

// Opens and closes the "Your bag" drawer from anywhere (header, add-to-bag toast).
export const useCartDrawer = create<{ open: boolean; show: () => void; hide: () => void }>((set) => ({
  open: false,
  show: () => set({ open: true }),
  hide: () => set({ open: false }),
}))
