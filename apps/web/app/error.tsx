"use client"

import Link from "next/link"

export default function ErrorPage({ reset }: { reset: () => void }) {
  return <main className="message-page">
    <Link href="/">SpecLens</Link>
    <h1>O relatório está indisponível</h1>
    <p>Tente carregar novamente em alguns instantes.</p>
    <button type="button" className="action" onClick={reset}>Tentar novamente</button>
  </main>
}
