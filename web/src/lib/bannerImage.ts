import { ARC, ARMHOLES, BANNER, COLORS, DIGIT_GAP, DIGIT_WIDTH, DIGITS, footLines, JERSEY, NECKLINE, NUMBER_BOX } from '../components/public/bannerArt'
import { bannerFoot, type ClassLegacy } from './classLegacy'

export type BannerImageResult = 'shared' | 'downloaded' | 'cancelled' | 'unavailable'

const DISPLAY = "'Besley', Georgia, serif"
const FIGURES = "'Barlow Condensed', 'Arial Narrow', sans-serif"

/**
 * Draws the class banner on a 1080 x 1350 card. The class, its titles and the
 * site's address all sit inside the middle 1080 square, which is what chat apps
 * keep when they crop a picture for a preview.
 */
export function renderBannerCanvas(legacy: ClassLegacy): HTMLCanvasElement | null {
  const canvas = document.createElement('canvas')
  canvas.width = 1080
  canvas.height = 1350
  const ctx = canvas.getContext('2d')
  if (!ctx || typeof Path2D === 'undefined') return null

  ctx.fillStyle = '#f3f0ed'
  ctx.fillRect(0, 0, 1080, 1350)
  ctx.fillStyle = '#4d0b1b'
  ctx.fillRect(0, 0, 1080, 150)
  ctx.fillStyle = '#6f1430'
  ctx.fillRect(0, 1080, 1080, 270)

  const scale = 1.98
  const top = 150
  const left = (1080 - BANNER.width * scale) / 2
  ctx.save()
  ctx.translate(left, top)
  ctx.scale(scale, scale)
  ctx.shadowColor = 'rgba(40, 8, 16, .35)'
  ctx.shadowBlur = 40
  ctx.shadowOffsetY = 18
  ctx.fillStyle = COLORS.gold
  ctx.fillRect(0, 0, BANNER.width, BANNER.height)
  ctx.shadowColor = 'transparent'
  ctx.fillStyle = COLORS.cloth
  ctx.fillRect(11, 11, BANNER.width - 22, BANNER.height - 22)

  ctx.textAlign = 'center'
  ctx.fillStyle = COLORS.gold
  ctx.font = `800 30px ${DISPLAY}`
  ctx.fillText(`Class of ${legacy.year}`, 150, 57, 262)

  ctx.fill(new Path2D(JERSEY))
  ctx.strokeStyle = COLORS.cloth
  ctx.lineWidth = 5
  ctx.stroke(new Path2D('M56 312H244'))
  for (const line of [NECKLINE, ...ARMHOLES]) {
    ctx.strokeStyle = COLORS.cloth
    ctx.lineWidth = 13
    ctx.stroke(new Path2D(line))
    ctx.strokeStyle = COLORS.white
    ctx.lineWidth = 5
    ctx.stroke(new Path2D(line))
  }
  ctx.fillStyle = COLORS.cloth
  ctx.font = `700 21px ${FIGURES}`
  arcText(ctx, 'FD ALUMNI')

  ctx.save()
  ctx.translate(NUMBER_BOX.x, NUMBER_BOX.y)
  ctx.scale(NUMBER_BOX.scale, NUMBER_BOX.scale)
  ctx.lineCap = 'square'
  ctx.lineJoin = 'miter'
  legacy.key.split('').forEach((digit, index) => {
    ctx.save()
    ctx.translate(index * (DIGIT_WIDTH + DIGIT_GAP), 6)
    const path = new Path2D(DIGITS[digit])
    ctx.strokeStyle = COLORS.cloth
    ctx.lineWidth = 27
    ctx.stroke(path)
    ctx.strokeStyle = COLORS.white
    ctx.lineWidth = 16
    ctx.stroke(path)
    ctx.restore()
  })
  ctx.restore()

  footLines(bannerFoot(legacy)).forEach((line) => {
    ctx.fillStyle = line.kind === 'headline' ? COLORS.gold : COLORS.white
    ctx.font = line.kind === 'headline' ? `800 ${line.size}px ${DISPLAY}` : `700 ${line.size}px ${FIGURES}`
    ctx.fillText(line.text, 150, line.y, 258)
  })
  ctx.restore()

  ctx.textAlign = 'center'
  ctx.fillStyle = COLORS.white
  ctx.font = `700 46px ${FIGURES}`
  ctx.fillText('Find your class at', 540, 1142, 960)
  ctx.fillStyle = COLORS.gold
  ctx.font = `700 56px ${FIGURES}`
  ctx.fillText(siteHost(), 540, 1200, 960)
  return canvas
}

/** Canvas has no text on a path, so each letter is turned to sit on the same curve the drawn banner uses. */
function arcText(ctx: CanvasRenderingContext2D, text: string) {
  const [x0, y0, bend, x1] = [ARC.x0, ARC.y0, ARC.y0 - ARC.yc, ARC.x1]
  const spacing = 1.26
  const widths = [...text].map((letter) => ctx.measureText(letter).width + spacing)
  let x = (x0 + x1) / 2 - (widths.reduce((sum, width) => sum + width, 0) - spacing) / 2
  ;[...text].forEach((letter, index) => {
    const middle = x + (widths[index] - spacing) / 2
    const t = (middle - x0) / (x1 - x0)
    ctx.save()
    ctx.translate(middle, y0 - 2 * bend * t * (1 - t))
    ctx.rotate(Math.atan((-2 * bend * (1 - 2 * t)) / (x1 - x0)))
    ctx.fillText(letter, 0, 0)
    ctx.restore()
    x += widths[index]
  })
}

/** The address people should type, even when the picture is made on a preview. */
function siteHost() {
  const site = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href
  try { return new URL(site || window.location.href).host } catch { return window.location.host }
}

function toPng(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    if (typeof canvas.toBlob !== 'function') resolve(null)
    else canvas.toBlob((blob) => resolve(blob), 'image/png')
  })
}

export async function bannerBlob(legacy: ClassLegacy) {
  try {
    if (document.fonts?.load) {
      await Promise.all([document.fonts.load(`800 30px ${DISPLAY}`), document.fonts.load(`700 21px ${FIGURES}`)])
    }
  } catch {
    // The card still draws in the fallback faces.
  }
  const canvas = renderBannerCanvas(legacy)
  return canvas ? toPng(canvas) : null
}

/** Opens the phone's share sheet with the picture, or downloads it. */
export async function shareBannerImage(blob: Blob, year: number, text: string): Promise<BannerImageResult> {
  const name = `fd-class-of-${year}-banner.png`
  const file = new File([blob], name, { type: 'image/png' })
  if (typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: `FD Class of ${year}`, text })
      return 'shared'
    } catch (error) {
      if ((error as { name?: string } | null)?.name === 'AbortError') return 'cancelled'
    }
  }
  if (typeof URL.createObjectURL !== 'function') return 'unavailable'
  const href = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = href
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(href), 1000)
  return 'downloaded'
}
