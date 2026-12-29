/**
 * The floor of The Jungle, drawn from the tournament photos: maroon all the way
 * across, white lines, a gold three-point arc, and the block FD at center court.
 * One drawing serves the fundraiser floor and the large shapes behind sections.
 */
const F = 'M0 0H62V26H50V16H33V38H42V31H53V62H42V54H33V84H44V100H0V84H11V16H0Z'
const D = 'M0 0H44L66 20V80L44 100H0V84H10V16H0ZM30 17V83H38L46 75V25L38 17Z'

/** The FD at center court, in its own 140 x 140 box. */
export function FdMark({ line = '#f3ecdf', floor = '#6f1430', x = 0, y = 0, size = 140 }: { line?: string; floor?: string; x?: number; y?: number; size?: number }) {
  const letters = [{ d: F, at: 'translate(9 9)' }, { d: D, at: 'translate(62 31)' }]
  return (
    <g transform={`translate(${x} ${y}) scale(${size / 140})`} fillRule="evenodd" strokeLinejoin="miter">
      {letters.map(({ d, at }) => <path key={at} d={d} transform={at} fill={line} stroke={line} strokeWidth="14" />)}
      {letters.map(({ d, at }) => (
        <g key={at} transform={at}>
          <path d={d} fill="none" stroke={floor} strokeWidth="9" />
          <path d={d} fill={line} />
        </g>
      ))}
    </g>
  )
}

const ARC_LINE = 'M8 62H60A188 188 0 0 1 60 438H8'

function End({ line, gold, floor }: { line: string; gold: string; floor: string }) {
  return (
    <>
      <path d={ARC_LINE} fill="none" stroke={gold} strokeWidth="6" />
      <path d="M8 190H190V310H8" fill={floor} stroke={line} strokeWidth="6" />
      <path d="M8 178H190V202H8ZM8 298H190V322H8Z" fill={line} />
      <path d="M62 178V202M98 178V202M134 178V202M62 298V322M98 298V322M134 298V322" stroke={floor} strokeWidth="5" />
      <circle cx="190" cy="250" r="60" fill="none" stroke={line} strokeWidth="6" />
      <path d="M44 222V278" stroke={line} strokeWidth="7" />
      <circle cx="58" cy="250" r="9" fill="none" stroke={gold} strokeWidth="5" />
    </>
  )
}

/** The whole floor from above, 840 x 500, edge to edge. */
export function CourtFloor({ line = '#f3ecdf', gold = '#f5b81c', floor = '#6f1430', className }: { line?: string; gold?: string; floor?: string; className?: string }) {
  const colors = { line, gold, floor }
  return (
    <svg className={className} viewBox="0 0 840 500" aria-hidden="true" focusable="false" preserveAspectRatio="xMidYMid slice">
      <path d="M0 0H840V500H0Z" fill={floor} />
      <path d="M8 8H832V492H8ZM420 8V492" fill="none" stroke={line} strokeWidth="8" />
      <End {...colors} />
      <g transform="translate(840 500) rotate(180)"><End {...colors} /></g>
      <circle cx="420" cy="250" r="86" fill={floor} stroke={line} strokeWidth="6" />
      <FdMark line={line} floor={floor} x={346} y={176} size={150} />
    </svg>
  )
}

/** The baseline and three-point arc as a big shape. A photo sits where the lane would be. */
export function CourtEnd({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 270 500" aria-hidden="true" focusable="false" preserveAspectRatio="xMinYMid slice">
      <path d="M4 0V500" stroke="#f3ecdf" strokeWidth="8" />
      <path d={ARC_LINE} fill="none" stroke="#f5b81c" strokeWidth="6" />
    </svg>
  )
}

/** Center court as a big shape. */
export function CenterCourt({ className, line = '#f3ecdf', floor = '#6f1430' }: { className?: string; line?: string; floor?: string }) {
  return (
    <svg className={className} viewBox="0 0 200 200" aria-hidden="true" focusable="false">
      <path d="M100 -400V600" stroke={line} strokeWidth="5" />
      <circle cx="100" cy="100" r="92" fill={floor} stroke={line} strokeWidth="5" />
      <FdMark line={line} floor={floor} x={20} y={20} size={160} />
    </svg>
  )
}
