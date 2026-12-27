import type { SearchConfig, SearchEngine, SearchResult } from '../types'
import { HTMLEscape } from '../../../utils'

/** One section of a page in the search JSON (home.search.json). */
interface Entry {
  uri: string
  title: string
  date: string
  content: string
  heading?: string
  tags?: string[]
  categories?: string[]
  collections?: string[]
}

interface Token {
  term: string
  start: number
  end: number
}

/** A word can hold a few symbols (`C++`, `D&D`, `don't`, `Hyper-V`) but doesn't start with one. */
const WORD = /[\p{L}\p{N}](?:[\p{L}\p{N}\p{M}+#&'’._-]*[\p{L}\p{N}\p{M}+#])?/gu
const WORD_PART = /[\p{L}\p{N}\p{M}+#'’]+/gu
const INNER_CAPITAL = /(\p{Ll})\p{Lu}/gu

const PLAIN_WORD = /^[a-z0-9]+$/

/** Ignore case, accents and apostrophes, so `lets` finds `Let's`. */
const normalize = (text: string) => text.normalize('NFD').replace(/[\p{M}'’]/gu, '').toLowerCase()

const pageOf = (uri: string) => uri.split('#')[0]

/**
 * Split text into words. A word with punctuation inside also counts as its parts: `Hyper-V`
 * is also `Hyper` and `V`.
 * @param text - The text to split.
 * @param splitCapitals - Whether to add what follows a capital inside a word, so `nerf`
 *   finds `HybridNeRF`. That's for the pages, not for the query.
 * @returns The words, in the form they're compared in, with their places in the text.
 */
function tokenize(text: string, splitCapitals = true): Token[] {
  const tokens: Token[] = []
  for (const { 0: word, index } of text.matchAll(WORD)) {
    // Most words have nothing to split or change, and skipping that work makes building the
    // index much faster.
    if (PLAIN_WORD.test(word)) {
      tokens.push({ term: word, start: index, end: index + word.length })
      continue
    }
    const add = (part: string, start: number) => {
      tokens.push({ term: normalize(part), start, end: start + part.length })
      if (splitCapitals) {
        for (const { 1: before, index: at } of part.matchAll(INNER_CAPITAL)) {
          const capital = at + before.length
          tokens.push({ term: normalize(part.slice(capital)), start: start + capital, end: start + part.length })
        }
      }
    }
    add(word, index)
    const parts = [...word.matchAll(WORD_PART)]
    if (parts.length > 1)
      parts.forEach(part => add(part[0], index + part.index))
  }
  return tokens
}

/**
 * Escape the text and wrap the given terms in highlight tags. In a compound word that only
 * partly matches, like `cuda-fedora41.repo` for `cuda`, that's just the matching part.
 */
function highlight(text: string, terms: Set<string>, queryTerms: Set<string>, tag: string): string {
  const tokens = tokenize(text).filter(({ term }) => terms.has(term))
  const hasMatchInside = ({ start, end }: Token) => tokens.some(inner =>
    inner.start >= start && inner.end <= end && inner.end - inner.start < end - start)
  let html = ''
  let end = 0
  for (const token of tokens) {
    // Skip tokens inside one that's already highlighted.
    if (token.start < end || (!queryTerms.has(token.term) && hasMatchInside(token)))
      continue
    html += `${HTMLEscape(text.slice(end, token.start))}<${tag}>${HTMLEscape(text.slice(token.start, token.end))}</${tag}>`
    end = token.end
  }
  return html + HTMLEscape(text.slice(end))
}

/** Cut the text down to the stretch with the most different terms, starting a few words before them. */
function excerpt(text: string, terms: Set<string>, length: number): string {
  const words = [...text.matchAll(/\S+/g)].map(({ 0: word, index }) => ({
    start: index,
    end: index + word.length,
    terms: tokenize(word).map(({ term }) => term).filter(term => terms.has(term)),
  }))
  let first = 0
  let most = 0
  words.forEach((word, i) => {
    if (!word.terms.length)
      return
    const found = new Set(words.slice(i, i + length - 5).flatMap(({ terms }) => terms)).size
    if (found > most) {
      first = i
      most = found
    }
  })
  const from = Math.max(0, first - 5)
  const shown = words.slice(from, from + length)
  if (!shown.length)
    return ''
  return `${from ? '… ' : ''}${text.slice(shown[0].start, shown[shown.length - 1].end)}${from + length < words.length ? ' …' : ''}`
}

/**
 * Create a MiniSearch search engine instance.
 *
 * It finds pages with every word of the query, also as the start of a word or with a small
 * typo, and shows each page once: at its best section, or at the top if its title matches.
 * @param searchConfig - The search configuration.
 * @returns A SearchEngine instance for MiniSearch.
 */
export function createMiniSearchEngine(searchConfig: SearchConfig): SearchEngine {
  const highlightTag = searchConfig.highlightTag ?? 'em'
  const snippetLength = searchConfig.snippetLength ?? 30
  let entries: Entry[] = []
  let index: Promise<any> | undefined

  async function build() {
    const response = await fetch(searchConfig.indexURL!)
    if (!response.ok)
      throw new Error(`[FixIt] Failed to load the search index: ${response.status}`)
    entries = await response.json()
    for (const entry of entries) {
      // A section's text starts with its heading, which is shown and searched on its own.
      if (entry.heading && entry.content.trimStart().startsWith(entry.heading))
        entry.content = entry.content.trimStart().slice(entry.heading.length)
    }
    const terms = (tokens: Token[]) => tokens.map(({ term }) => term)
    const miniSearch = new window.MiniSearch!({
      fields: ['title', 'heading', 'content'],
      tokenize: (text: string) => terms(tokenize(text)),
      processTerm: (term: string) => term,
      searchOptions: {
        tokenize: (text: string) => terms(tokenize(text, false)),
        boost: { title: 5, heading: 3 },
        prefix: (term: string) => term.length > 1,
        fuzzy: (term: string) => term.length > 4 ? 0.2 : false,
      },
    })
    // In chunks, so typing stays smooth on slow phones.
    await miniSearch.addAllAsync(entries.map((entry, id) => ({ ...entry, id })), { chunkSize: 10 })
    return miniSearch
  }

  function load() {
    index ??= build().catch((error) => {
      // Let the next search try again, e.g. once the connection is back.
      index = undefined
      throw error
    })
    return index
  }

  return {
    async preload() {
      await load()
    },

    async search(query: string, maxResultLength: number): Promise<SearchResult[]> {
      let miniSearch: any
      try {
        miniSearch = await load()
      }
      catch (error) {
        console.error(error)
        return []
      }

      // Sections with any of the words, best first, grouped by page
      const pages = new Map<string, any[]>()
      for (const match of miniSearch.search(query)) {
        const page = pageOf(entries[match.id].uri)
        pages.set(page, [...pages.get(page) ?? [], match])
      }

      // A page needs every word, but they can be in different sections.
      const words = [...query.matchAll(WORD)].map(([word]) => tokenize(word, false).map(({ term }) => term))
      const queryTerms = new Set(words.flat())
      const hasEveryWord = (matches: any[]) => {
        const found = new Set(matches.flatMap(({ queryTerms }) => queryTerms))
        // `Hyper-V` can also match as `Hyper V`, but `D&D` isn't just any two single letters.
        return words.every(([word, ...parts]) => found.has(word)
          || (parts.some(part => part.length > 1) && parts.every(part => found.has(part))))
      }
      const titleMatches = new Set(miniSearch.search(query, { fields: ['title'], combineWith: 'AND', fuzzy: false })
        .map(({ id }: any) => pageOf(entries[id].uri)))
      const results = [...pages].filter(([, matches]) => hasEveryWord(matches))
      // Pages with the whole query in their title go first.
      results.sort(([a], [b]) => Number(titleMatches.has(b)) - Number(titleMatches.has(a)))

      return results.slice(0, maxResultLength).map(([page, matches]) => {
        const terms = new Set<string>(matches.flatMap(({ terms }) => terms))
        // The first entry is the page's description, or its first section if it has none.
        const entry = titleMatches.has(page) ? entries.find(({ uri }) => pageOf(uri) === page)! : entries[matches[0].id]
        const { title, heading, content, date, tags, categories, collections } = entry
        return {
          uri: titleMatches.has(page) || !heading ? page : entry.uri,
          title: highlight(title, terms, queryTerms, highlightTag),
          date,
          context: highlight(excerpt(content, terms, snippetLength), terms, queryTerms, highlightTag),
          heading: heading && !titleMatches.has(page) ? highlight(heading, terms, queryTerms, highlightTag) : undefined,
          tags,
          categories,
          collections,
        }
      })
    },
  }
}
