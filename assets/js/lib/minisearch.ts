/**
 * MiniSearch integration for FixIt.
 *
 * Responsibilities:
 * - Import ESM minisearch.mjs and expose window.MiniSearch for search module.
 */
import MiniSearch from '../../lib/minisearch/minisearch.mjs'

window.MiniSearch = MiniSearch
