/** Seven-segment digits like the ones on the gym scoreboard. */
const SEGMENTS = {
  a: 'M1.9 0H10.1L7.7 3.2H4.3Z',
  b: 'M10.9 .7V10L9.4 11L7.7 9.4V4.4Z',
  c: 'M9.4 11L10.9 12V21.3L7.7 17.6V12.6Z',
  d: 'M4.3 18.8H7.7L10.1 22H1.9Z',
  e: 'M2.6 11L4.3 12.6V17.6L1.1 21.3V12Z',
  f: 'M1.1 .7L4.3 4.4V9.4L2.6 11L1.1 10Z',
  g: 'M3.2 11L4.8 9.4H7.2L8.8 11L7.2 12.6H4.8Z',
}
const DIGIT: Record<string, string> = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abcf', 8: 'abcdefg', 9: 'abcdfg', ' ': '' }

/**
 * Numbers lit up on a scoreboard. Screen readers get the plain text. `slots`
 * keeps dark digits in front of a short number, the way a real board does.
 */
export function Led({ children, slots = 0, tone = 'red', className = '' }: { children: string | number; slots?: number; tone?: 'red' | 'amber' | 'white'; className?: string }) {
  const text = String(children)
  const marks = [...text.padStart(slots, ' ')]
  let x = 0
  const cells = marks.map((mark) => {
    const width = /[\d ]/.test(mark) ? 14 : mark === '–' || mark === '-' ? 11 : 5
    const cell = { mark, x }
    x += width
    return cell
  })
  return (
    <span className={`led led--${tone} ${className}`}>
      <span className="sr-only">{text}</span>
      <svg viewBox={`-1 0 ${x + 2} 22`} aria-hidden="true" focusable="false">
        <g transform="skewX(-5) translate(1.6 0)">
          {cells.map(({ mark, x: left }, index) => (
            <g key={index} transform={`translate(${left} 0)`}>
              {DIGIT[mark] !== undefined && Object.entries(SEGMENTS).map(([name, d]) => <path key={name} d={d} className={DIGIT[mark].includes(name) ? undefined : 'led-off'} />)}
              {(mark === '–' || mark === '-') && <path d="M1.5 9.4H8.5V12.6H1.5Z" />}
              {mark === ':' && <path d="M1 6H3.4V8.4H1ZM1 13.6H3.4V16H1Z" />}
              {mark === ',' && <path d="M1 18.6H3.6V21L1.6 23.4H.6L1.4 21H1Z" />}
            </g>
          ))}
        </g>
      </svg>
    </span>
  )
}
