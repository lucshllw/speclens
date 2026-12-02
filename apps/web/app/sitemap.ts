import type { MetadataRoute } from "next"
import { siteOrigin } from "./lib/site"
import { fetchDemos } from "./lib/api"

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = siteOrigin()
  const demos = await fetchDemos()
  return [{ url: origin.href }, ...demos.map((demo) => ({ url: new URL(demo.reportUrl, origin).href }))]
}
