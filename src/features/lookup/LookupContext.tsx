'use client'

import { createContext, useContext, useState } from 'react'
import type { ReactNode } from 'react'
import type { MemberCard } from './lookup-fn'

/**
 * The committed result of an Address Lookup: the address that produced reps
 * plus the resolved Member Selection (1 House + 2 Senate cards).
 */
export interface LookupSelection {
  address: string
  members: MemberCard[]
}

interface LookupContextValue {
  selection: LookupSelection | null
  setSelection: (selection: LookupSelection) => void
}

const LookupContext = createContext<LookupContextValue | null>(null)

/**
 * Holds the last successful Member Selection in memory so back-navigation from
 * a Member Dashboard restores it without re-entering the address. Mounted in
 * __root so it survives the / ↔ /member/$id transition; cleared on page reload.
 * See CONTEXT.md → "Member Selection".
 */
export function LookupProvider({ children }: { children: ReactNode }) {
  const [selection, setSelection] = useState<LookupSelection | null>(null)
  return (
    <LookupContext.Provider value={{ selection, setSelection }}>
      {children}
    </LookupContext.Provider>
  )
}

export function useLookupSelection(): LookupContextValue {
  const ctx = useContext(LookupContext)
  if (!ctx) {
    throw new Error('useLookupSelection must be used within a LookupProvider')
  }
  return ctx
}
