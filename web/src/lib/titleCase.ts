const KEEP_UPPER = new Set(['FD', 'FDMS', 'FDMSAA', 'FDAA', 'GSPN', 'GPDN', 'MVP', 'USA', 'II', 'III', 'IV', 'OT', 'CO', 'PDN', 'KUAM'])
const SMALL_WORDS = new Set(['a', 'an', 'and', 'as', 'at', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to', 'vs', 'with'])

/**
 * Imported headlines sometimes arrive in all caps. Show them in title case so
 * the page keeps its hierarchy; the words stay exactly the same.
 */
export function softenShoutedTitle(title: string): string {
  const letters = title.replace(/[^\p{L}]/gu, '')
  if (letters.length < 8 || letters !== letters.toUpperCase()) return title
  let first = true
  return title.replace(/\p{L}[\p{L}\p{M}'’]*/gu, (word, offset: number) => {
    const bare = word.replace(/['’].*$/, '')
    const isFirst = first
    first = false
    // Keep acronyms untouched.
    if (KEEP_UPPER.has(bare)) return word
    const lower = word.toLowerCase()
    // 4TH: letters right after a digit are an ending, not a word.
    if (/\d$/.test(title.slice(0, offset))) return lower
    if (!isFirst && SMALL_WORDS.has(lower) && !/[:\-–—]\s*$/.test(title.slice(0, offset))) return lower
    return lower.charAt(0).toUpperCase() + lower.slice(1)
  })
}
