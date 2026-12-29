// Block numerals and jersey for the class banner, drawn for this site after the
// gold-on-maroon jersey banners that hang in the gym. Digits are center lines on
// a 50 x 90 box; drawing them twice (wide, then narrow) gives the outline.
export const DIGITS: Record<string, string> = {
  0: 'M14 0H36L50 14V76L36 90H14L0 76V14Z',
  1: 'M8 16L26 0V90M8 90H44',
  2: 'M0 22V14L14 0H36L50 14V32L0 78V90H50',
  3: 'M0 18V14L14 0H36L50 14V33L38 44H20M38 44L50 55V76L36 90H14L0 76V72',
  4: 'M38 90V0L0 58V66H52',
  5: 'M48 0H2V38H36L50 52V76L36 90H14L0 76V71',
  6: 'M50 18V14L36 0H14L0 14V76L14 90H36L50 76V54L36 40H0',
  7: 'M0 16V0H50V12L22 90',
  8: 'M14 0H36L50 14V32L38 44L50 56V76L36 90H14L0 76V56L12 44L0 32V14ZM12 44H38',
  9: 'M0 72V76L14 90H36L50 76V14L36 0H14L0 14V36L14 50H50',
}

export const DIGIT_WIDTH = 50
export const DIGIT_GAP = 30

export const BANNER = { width: 300, height: 474 }

type Foot = { headline: string; years: number[][]; notes: string[] }

/** Small lines stay readable (12px) when the banner hangs on a 360px phone. */
export const NOTE_SIZE = 19
const CLOTH = 258

/** The lines under the jersey, stacked and centered in the cloth that is left. */
export function footLines({ headline, years, notes }: Foot) {
  const lines = [
    { text: headline, kind: 'headline' as const, size: 25, gap: 0 },
    ...years.map((line, index) => ({ text: line.join(' · '), kind: 'years' as const, size: 22, gap: index ? 4 : 11 })),
    // A note that would have to be squeezed is left to the list beside the banner.
    ...notes.filter((text) => text.length * NOTE_SIZE * 0.42 <= CLOTH).map((text) => ({ text, kind: 'note' as const, size: NOTE_SIZE, gap: 7 })),
  ]
  const cap = 0.72
  const total = lines.reduce((sum, line) => sum + line.size * cap + line.gap, 0)
  let y = 333 + (459 - 333 - total) / 2
  return lines.map((line) => {
    y += line.gap + line.size * cap
    return { ...line, y: Math.round(y * 10) / 10 }
  })
}
export const JERSEY = 'M92 84L118 84C122 116 178 116 182 84L208 84C210 118 222 138 244 150V330H56V150C78 138 90 118 92 84Z'
export const NECKLINE = 'M118 84C122 116 178 116 182 84'
export const ARMHOLES = ['M92 84C90 118 78 138 56 150', 'M208 84C210 118 222 138 244 150']
/** The curve under FD ALUMNI: ends at y0, control point at yc. */
export const ARC = { x0: 92, x1: 208, y0: 168, yc: 142 }
export const NUMBER_BOX = { x: 86, y: 188, scale: 1.02 }

export const COLORS = {
  cloth: '#7c1530',
  clothDark: '#64102599',
  gold: '#f5b81c',
  goldDeep: '#d99a08',
  white: '#ffffff',
  ink: '#4d0b1b',
}
