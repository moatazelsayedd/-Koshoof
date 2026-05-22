// src/context/LangContext.tsx
// Provides language state (en/ar) and RTL direction to the whole app.

import { createContext, useContext, useState, useEffect, type ReactNode } from 'react'
import { T, type Lang, type TKey } from '../i18n'
import { mapBackendErrorToKey } from '../utils/errors'

interface LangContextType {
  lang:       Lang
  isRTL:      boolean
  toggleLang: () => void
  t:          (key: TKey) => string
  te:         (detail: string | Record<string, any> | null | undefined) => string // New: Translate Error helper
}

const LangContext = createContext<LangContextType | null>(null)

export function LangProvider({ children }: { children: ReactNode }) {
  const lang: Lang = 'ar'
  const isRTL = true

  // Apply RTL direction to the whole document when Arabic is selected
  useEffect(() => {
    document.documentElement.dir  = 'rtl'
    document.documentElement.lang = 'ar'
    localStorage.setItem('lang', 'ar')
  }, [])

  const toggleLang = () => {}

  // Translation helper — returns the string for the current language
  const t = (key: TKey): string => T.ar[key] as string

  /**
   * Translate Error helper
   * Takes a raw 'detail' string from the backend and returns the translated message
   */
  const te = (detail: string | Record<string, any> | null | undefined): string => {
    const keyOrMsg = mapBackendErrorToKey(detail);
    // If it's a valid key in our translation file, translate it
    if (keyOrMsg in T.ar) {
      return t(keyOrMsg as TKey);
    }
    // Otherwise return the raw message (already translated by backend or generic)
    return keyOrMsg;
  };

  return (
    <LangContext.Provider value={{ lang, isRTL, toggleLang, t, te }}>
      {children}
    </LangContext.Provider>
  )
}

export function useLang() {
  const ctx = useContext(LangContext)
  if (!ctx) throw new Error('useLang must be used inside LangProvider')
  return ctx
}