import type { Metadata } from "next"
import { cookies } from "next/headers"
import "@fontsource-variable/inter"
import "@fontsource-variable/jetbrains-mono"
import "./globals.css"

import { siteOrigin } from "./lib/site"
export const metadata: Metadata = {
  metadataBase: siteOrigin(),
  title: { default: "SpecLens — Auditoria visual por URL", template: "%s | SpecLens" },
  description: "Encontre achados de acessibilidade, desempenho e layout responsivo diretamente na captura da página.",
  applicationName: "SpecLens",
  authors: [{ name: "Lucas Melo" }],
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const theme = (await cookies()).get("speclens-theme")?.value === "light" ? "light" : "dark"
  return <html lang="pt-BR" data-theme={theme}><body>{children}</body></html>
}
