import Header from "./components/Header"
import Scanner from "./components/Scanner"
import { fetchDemos } from "./lib/api"

export default async function Home({ searchParams }: { searchParams: Promise<{ url?: string | string[] }> }) {
  const [demos, { url }] = await Promise.all([fetchDemos(), searchParams])
  const initialUrl = typeof url === "string" ? url.slice(0, 2048) : ""
  return <><Header landing /><Scanner demos={demos} initialUrl={initialUrl} /></>
}
