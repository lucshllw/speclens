import Link from "next/link"

export default function MissingReport() {
  return <main className="message-page">
    <h1>Relatório não encontrado</h1>
    <p>Confira o endereço ou inicie uma nova auditoria.</p>
    <Link className="action" href="/">Voltar à auditoria</Link>
  </main>
}
