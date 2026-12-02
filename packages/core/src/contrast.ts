type Rgb = readonly [number, number, number]
const luminanceByChannel = Array.from({ length: 256 }, (_, channel) => {
  const s = channel / 255
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
})
const weights = [0.2126, 0.7152, 0.0722] as const
const luminanceAt = (channel: number) => luminanceByChannel[channel]!

export function parseColor(value: string): Rgb | null {
  const hex = /^#([a-f\d]{3}|[a-f\d]{6})$/i.exec(value.trim())?.[1]
  if (hex) {
    const expanded = hex.length === 3 ? Array.from(hex, (letter) => letter.repeat(2)).join("") : hex
    return [0, 2, 4].map((index) => Number.parseInt(expanded.slice(index, index + 2), 16)) as unknown as Rgb
  }
  const rgb = /^rgb\(\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*\)$/i.exec(value.trim())
  if (rgb) {
    const values = [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])] as const
    if (values.every((channel) => channel <= 255)) return values
  }
  return null
}

function luminance(rgb: Rgb): number {
  return weights[0] * luminanceAt(rgb[0]) + weights[1] * luminanceAt(rgb[1]) + weights[2] * luminanceAt(rgb[2])
}

export function contrastRatio(foreground: string, background: string): number | null {
  const fg = parseColor(foreground)
  const bg = parseColor(background)
  if (!fg || !bg) return null
  const a = luminance(fg)
  const b = luminance(bg)
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

function greenFor(limit: number, preference: number, direction: "darken" | "lighten"): number | null {
  if (direction === "darken" && limit < 0) return null
  if (direction === "lighten" && limit > 1) return null
  let min = 0
  let max = 255
  while (min < max) {
    const mid = min + Math.floor((max - min) / 2)
    if (luminanceAt(mid) < limit) min = mid + 1
    else max = mid
  }
  if (direction === "lighten") return Math.max(min, preference)
  const largestValid = luminanceAt(min) <= limit ? min : min - 1
  return Math.min(largestValid, preference)
}

function hexColor(rgb: Rgb): string {
  return "#" + rgb.map((channel) => channel.toString(16).padStart(2, "0")).join("").toUpperCase()
}

export function suggestContrast(foreground: string, background: string, target = 4.5): string | null {
  const fg = parseColor(foreground)
  const bg = parseColor(background)
  if (!fg || !bg || !Number.isFinite(target) || target < 1 || target > 21) return null
  if ((contrastRatio(foreground, background) ?? 0) >= target) return hexColor(fg)
  const bgLum = luminance(bg)
  const maxDark = (bgLum + 0.05) / target - 0.05
  const minLight = (bgLum + 0.05) * target - 0.05
  let best: Rgb | null = null
  let distance = Infinity
  // For each red/blue pair the acceptable green interval follows from WCAG luminance monotonicity.
  for (let red = 0; red < 256; red++) {
    const redDistance = (red - fg[0]) ** 2
    if (redDistance > distance) continue
    for (let blue = 0; blue < 256; blue++) {
      const partialDistance = redDistance + (blue - fg[2]) ** 2
      if (partialDistance > distance) continue
      const partial = weights[0] * luminanceAt(red) + weights[2] * luminanceAt(blue)
      const candidates = [
        greenFor((maxDark - partial) / weights[1], fg[1], "darken"),
        greenFor((minLight - partial) / weights[1], fg[1], "lighten"),
      ]
      for (const green of candidates) {
        if (green === null || green < 0 || green > 255) continue
        const candidate: Rgb = [red, green, blue]
        const value = luminance(candidate)
        const ratio = (Math.max(value, bgLum) + 0.05) / (Math.min(value, bgLum) + 0.05)
        const candidateDistance = partialDistance + (green - fg[1]) ** 2
        if (ratio < target || candidateDistance >= distance) continue
        best = candidate
        distance = candidateDistance
      }
    }
  }
  return best && hexColor(best)
}
