"use client"

import { useSyncExternalStore } from "react"
import { Moon, Sun } from "lucide-react"

const subscribe = (listener: () => void) => {
  document.addEventListener("speclens-theme", listener)
  return () => document.removeEventListener("speclens-theme", listener)
}
const isLight = () => document.documentElement.dataset.theme === "light"
const initial = () => false

export default function ThemeButton() {
  const light = useSyncExternalStore(subscribe, isLight, initial)
  function toggle() {
    const theme = isLight() ? "dark" : "light"
    document.documentElement.dataset.theme = theme
    document.cookie = `speclens-theme=${theme}; Path=/; Max-Age=31536000; SameSite=Lax`
    document.dispatchEvent(new Event("speclens-theme"))
  }
  return <button type="button" className="theme-button" onClick={toggle} aria-label={light ? "Alternar para tema escuro" : "Alternar para tema claro"}>
    {light ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
  </button>
}
