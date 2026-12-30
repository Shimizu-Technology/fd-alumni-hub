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

/** The same text with team names written out as their classes. */
export function spellOutTeamNames(text: string) {
  return inStories.reduce((result, [name, classes]) => result.replace(name, `$1${classes}`), text)
}
