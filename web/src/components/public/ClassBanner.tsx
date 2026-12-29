import { useId } from 'react'
import { bannerFoot, type ClassLegacy } from '../../lib/classLegacy'
import { ARC, ARMHOLES, BANNER, COLORS, DIGIT_GAP, DIGIT_WIDTH, DIGITS, footLines, JERSEY, NECKLINE, NUMBER_BOX } from './bannerArt'

/**
 * A class banner in the style of the jersey banners in the gym: maroon cloth,
 * gold trim, the class number on a gold jersey. Decorative; the same facts are
 * in the text beside it. A `small` one, for rows of banners, says only how many
 * titles, in type that still reads at a third of a phone's width.
 */
export function ClassBanner({ legacy, className = '', small = false }: { legacy: ClassLegacy; className?: string; small?: boolean }) {
  const id = useId().replace(/:/g, '')
  const { width, height } = BANNER
  const foot = bannerFoot(legacy)
  const lines = small ? smallFoot(foot.headline) : footLines(foot)
  const digits = legacy.key.split('')

  return (
    <svg className={`class-banner ${className}`} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`${id}-cloth`} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#5f0f24" />
          <stop offset=".12" stopColor="#7f1732" />
          <stop offset=".34" stopColor="#741430" />
          <stop offset=".56" stopColor="#86193a" />
          <stop offset=".8" stopColor="#721430" />
          <stop offset="1" stopColor="#5c0e22" />
        </linearGradient>
        <linearGradient id={`${id}-gold`} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#e9a90f" />
          <stop offset=".4" stopColor="#f8c02c" />
          <stop offset="1" stopColor="#eaa910" />
        </linearGradient>
        <path id={`${id}-arc`} d={`M${ARC.x0} ${ARC.y0}Q${(ARC.x0 + ARC.x1) / 2} ${ARC.yc} ${ARC.x1} ${ARC.y0}`} />
      </defs>
      <rect width={width} height={height} fill={`url(#${id}-gold)`} />
      <rect x="11" y="11" width={width - 22} height={height - 22} fill={`url(#${id}-cloth)`} />
      <g className="class-banner-type" textAnchor="middle">
        <text x={width / 2} y="57" fontSize="30" fill={COLORS.gold}>Class of {legacy.year}</text>
      </g>
      <path d={JERSEY} fill={`url(#${id}-gold)`} />
      <path d={`M56 312H244`} stroke={COLORS.cloth} strokeWidth="5" />
      <g fill="none" strokeLinecap="butt">
        {[NECKLINE, ...ARMHOLES].map((d) => (
          <g key={d}>
            <path d={d} stroke={COLORS.cloth} strokeWidth="13" />
            <path d={d} stroke={COLORS.white} strokeWidth="5" />
          </g>
        ))}
      </g>
      <text className="class-banner-arc" fontSize="21" fill={COLORS.cloth} textAnchor="middle">
        <textPath href={`#${id}-arc`} startOffset="50%">FD ALUMNI</textPath>
      </text>
      <g transform={`translate(${NUMBER_BOX.x} ${NUMBER_BOX.y}) scale(${NUMBER_BOX.scale})`} fill="none" strokeLinejoin="miter">
        {digits.map((digit, index) => (
          <g key={index} transform={`translate(${index * (DIGIT_WIDTH + DIGIT_GAP)} 6)`}>
            <path d={DIGITS[digit]} stroke={COLORS.cloth} strokeWidth="27" strokeLinecap="square" />
            <path d={DIGITS[digit]} stroke={COLORS.white} strokeWidth="16" strokeLinecap="square" />
          </g>
        ))}
      </g>
      <g textAnchor="middle">
        {lines.map((line) => (
          <text key={line.text} className={line.kind === 'headline' ? 'class-banner-type' : 'class-banner-years'} x={width / 2} y={line.y} fontSize={line.size}
            fill={line.kind === 'headline' ? COLORS.gold : '#fff'} {...fit(line.text, line.size, line.kind === 'headline')}>
            {line.text}
          </text>
        ))}
      </g>
    </svg>
  )
}

function smallFoot(headline: string) {
  const [count, ...rest] = headline.split(' ')
  return [
    { text: count, kind: 'headline' as const, size: 38, y: 386 },
    { text: rest.join(' '), kind: 'headline' as const, size: 38, y: 426 },
  ].filter(({ text }) => text)
}

/** Squeezes a long line so it never runs off the cloth. */
function fit(text: string, size: number, wide: boolean) {
  return text.length * size * (wide ? 0.6 : 0.42) > 258 ? { textLength: 258, lengthAdjust: 'spacingAndGlyphs' as const } : {}
}
