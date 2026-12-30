import aliasData from '../../../data/historical/fd-class-aliases.json'

type Alias = { label: string; aliases?: string[]; classes: string[] }

const known = (aliasData.aliases as Alias[]).filter(({ classes }) => classes.length > 0)
const plain = (name: string) => name.toLowerCase().replace(/class(?:es)?(?:\s+of)?/g, '').replace(/[^a-z0-9]/g, '')
const byName = new Map(known.flatMap(({ label, aliases = [], classes }) => [label, ...aliases].map((name) => [plain(name), classes] as const)))

/** "430-5" is the team of 1990, 1993, 1994 and 1995, so a known name is looked up before its digits are read as years. */
export function classesForTeamName(name?: string | null) {
  return (name && byName.get(plain(name))) || null
}

/**
 * Names that only ever mean the team when a story prints them. "8/15" is also a
 * date, and "12 Pack" hosted alone in 2022 but plays with 2017 now, so neither
 * is read out of a headline.
 */
const inStories = known.flatMap(({ label, aliases = [], classes }) => [label, ...aliases]
  .filter((name) => (/[a-z]/i.test(name) && !/pack/i.test(name)) || name === '430-5' || name === '4:30/5')
  // "4:30/5 p.m." and "4:30/5:30" are times. Only a name that ends in a number can be one, and only before the whole word.
  .map((name) => [new RegExp(`(^|[^\\w])${name}(?!\\w${name === '4:30/5' ? '|:\\d' : ''}${/\d$/.test(name) ? '|\\s*[aApP]\\.?[mM](?!\\w)' : ''})`, 'g'), ` Class of ${classes.join('/')} `] as const))

const fourThirtyFive = ` Class of ${(classesForTeamName('4:30/5') || []).join('/')} `
const scored = "(?:[a-z]\\w*|\\d{3,4}|['’]?\\d{2}(?:/['’]?\\d{2})+|['’]\\d{2}):\\d{2,3}"
const scoredBefore = new RegExp(`(?:^|[^\\w])${scored}\\s*(?:[,;–-]|vs\\.?|and)\\s*$`, 'i')
const scoredAfter = new RegExp(`^\\s*(?:[,;–-]|vs\\.?|and)\\s*(?:\\w+\\s)?${scored}(?!\\d)`, 'i')

/**
 * "4:30/5:72, AD7:68" is that team's score, and "Doors 4:30/5:30" is a time. It
 * is a score when no clock could say it, or when another team's score is beside it.
 */
function spellOutScores(text: string) {
  return text.replace(/(^|[^\w])4:30\/5(:(\d{2,3}))(?!\d|\s*[ap]\.?m(?!\w))/gi, (all: string, before: string, points: string, value: string, at: number) => (
    Number(value) >= 60 || scoredBefore.test(text.slice(0, at + before.length)) || scoredAfter.test(text.slice(at + all.length)) ? `${before}${fourThirtyFive}${points}` : all
  ))
}

/** The same text with team names written out as their classes. */
export function spellOutTeamNames(text: string) {
  return inStories.reduce((result, [name, classes]) => result.replace(name, `$1${classes}`), spellOutScores(text))
}
