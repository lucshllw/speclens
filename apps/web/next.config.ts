import type { NextConfig } from "next"

const config: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  turbopack: { root: new URL("../../", import.meta.url).pathname.replace(/^\/(\w:)/, "$1") },
}
export default config
