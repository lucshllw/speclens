import Link from "next/link"
import { ScanLine } from "lucide-react"
import ThemeButton from "./ThemeButton"

export default function Header({ landing = false }: { landing?: boolean }) {
  return <header className={`masthead ${landing ? "masthead-landing" : ""}`}>
    <div className="masthead-inner">
      <Link href="/" aria-label="SpecLens, início" className="brand">
        <span className="brand-icon"><ScanLine size={16} strokeWidth={1.5} aria-hidden="true" /></span>
        <span>SpecLens</span>
      </Link>
      <nav aria-label="Navegação do SpecLens">
        {landing && <div className="masthead-links"><a href="#demonstracoes">Demonstrações</a><a href="#cli">CLI</a></div>}
        <ThemeButton />
      </nav>
    </div>
  </header>
}
