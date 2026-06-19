// Card lookup against the (keyless) Pokémon TCG API. This is the only part of
// the app that needs a network — it's a convenience for filling in the Add Card
// form. Everything it returns gets copied into localStorage, so once a card is
// added it works offline like the rest of the app.
const BASE_URL = 'https://api.pokemontcg.io/v2'

const escapeLucene = (s) => String(s).replace(/(["\\:()[\]{}^~*?])/g, '\\$1')

// Pull a representative market price out of the tcgplayer price block.
// Prices are keyed by finish (normal, holofoil, reverseHolofoil, ...); we take
// the highest available market/mid so the suggested ask isn't an undersell.
function marketPrice(card) {
  const prices = card?.tcgplayer?.prices
  if (!prices) return null
  let best = null
  for (const finish of Object.values(prices)) {
    const v = finish?.market ?? finish?.mid ?? finish?.high
    if (typeof v === 'number' && (best == null || v > best)) best = v
  }
  return best
}

// Shape the API card down to just what the form needs.
function adapt(card) {
  return {
    id: card.id,
    name: card.name,
    set: card.set?.name || '',
    number: card.number || '',
    image: card.images?.small || '',
    price: marketPrice(card),
  }
}

// All set names, fetched once and cached, so the parser can recognize a set
// name embedded in the search term. Best-effort: if the fetch fails (offline),
// we just skip set matching and still parse name + number.
let _setNames = null
async function getSetNames(signal) {
  if (_setNames) return _setNames
  try {
    const res = await fetch(`${BASE_URL}/sets?pageSize=300&select=name`, { signal })
    if (!res.ok) throw new Error()
    const data = await res.json()
    _setNames = [...new Set((data.data || []).map((s) => s.name).filter(Boolean))]
  } catch {
    return [] // don't cache failures — retry next search
  }
  return _setNames
}

// A card number is any whitespace-delimited token containing a digit, so it
// covers plain ("4", "199"), fraction ("199/165" -> "199") and modern
// alphanumeric numbers ("TG12", "SV107", "GG01", "H1", "SWSH284").
const NUMBER_TOKEN = /^[A-Za-z]*\d[A-Za-z0-9]*(?:\/[A-Za-z0-9]+)?$/

// Longest known set name that the text ends with (whole-word), or null.
function matchSetSuffix(text, setNames) {
  const lower = ' ' + text.toLowerCase()
  let best = null
  for (const name of setNames) {
    const n = name.toLowerCase()
    if (lower === ' ' + n || lower.endsWith(' ' + n)) {
      if (!best || name.length > best.length) best = name
    }
  }
  return best
}

// Split a free-text term into { name, number, set }. Order: an explicit "#"
// number wins, else pull a trailing card number, then a trailing set name,
// leaving the rest as the card name.
function parseTerm(term, setNames) {
  let tokens = term.trim().split(/\s+/)
  let number = null
  let set = null

  // 0. Explicit "#" prefix always forces card-number search. This is the escape
  //    hatch for numbers that are also set names — e.g. "charizard #151" finds
  //    card #151, whereas "charizard 151" searches the set named "151".
  const hashIdx = tokens.findIndex((t) => t.startsWith('#') && /\d/.test(t))
  if (hashIdx !== -1) {
    number = tokens[hashIdx].slice(1).split('/')[0]
    tokens = tokens.filter((_, i) => i !== hashIdx)
  }

  let rest = tokens.join(' ')

  // 1. Trailing card-number token — but not if it's actually a set name (e.g.
  //    the set literally named "151"); leave those for set matching.
  if (!number && tokens.length > 1) {
    const last = tokens[tokens.length - 1]
    const isSetName = setNames.some((n) => n.toLowerCase() === last.toLowerCase())
    if (NUMBER_TOKEN.test(last) && !isSetName) {
      number = last.split('/')[0]
      rest = tokens.slice(0, -1).join(' ')
    }
  }

  // 2. Trailing set name.
  const setMatch = matchSetSuffix(rest, setNames)
  if (setMatch) {
    set = setMatch
    rest = rest.slice(0, rest.length - setMatch.length).trim()
  }

  return { name: rest, number, set }
}

export async function searchCards(raw, { signal } = {}) {
  const term = raw.trim()
  if (!term) return []
  const setNames = await getSetNames(signal)
  const { name, number, set } = parseTerm(term, setNames)

  const parts = []
  if (name) parts.push(`name:"${escapeLucene(name)}*"`)
  if (number) parts.push(`number:"${escapeLucene(number)}"`)
  if (set) parts.push(`set.name:"${escapeLucene(set)}"`)
  // Guard against an all-empty query (e.g. term was only a set name).
  const q = parts.join(' ') || `name:"${escapeLucene(term)}*"`

  const url =
    `${BASE_URL}/cards?q=${encodeURIComponent(q)}` +
    `&page=1&pageSize=20&orderBy=-set.releaseDate` +
    `&select=id,name,number,set,images,tcgplayer`
  const res = await fetch(url, { signal })
  if (!res.ok) throw new Error(`Lookup failed (${res.status})`)
  const data = await res.json()
  return (data.data || []).map(adapt)
}
