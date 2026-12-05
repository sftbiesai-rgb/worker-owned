// Server-only (uses node:v8; the browser bundle must not import this).
//
// Saves the product search index as a binary V8 snapshot instead of JSON.
// MiniSearch.loadJSON rebuilds its whole term tree on load (~4.5s for ~200K
// products); deserializing the snapshot restores the tree as-is (~1.6s), which
// is most of a cold start on /api/search.
//
// This reaches into MiniSearch's private fields, so it is tied to one
// MiniSearch version (package.json pins it). A snapshot written by any other
// version, or one that fails to load, is rejected, and the caller falls back to
// the JSON index.
import v8 from 'node:v8'
import { readFileSync } from 'node:fs'
import MiniSearch from 'minisearch'
import { loadProductIndex } from './search.js'

const MINISEARCH_VERSION = JSON.parse(
  readFileSync(new URL('../../node_modules/minisearch/package.json', import.meta.url), 'utf8')
).version

export function serializeProductIndex(ms) {
  // _options holds functions (stemming etc.), which V8 can't serialize; they are
  // restored from INDEX_OPTIONS on load.
  // eslint-disable-next-line no-unused-vars
  const { _options, _index, ...rest } = ms
  return v8.serialize({
    minisearch: MINISEARCH_VERSION,
    state: rest,
    tree: _index._tree,
    prefix: _index._prefix,
  })
}

// Returns a MiniSearch instance, or null if the snapshot can't be used.
export function deserializeProductIndex(buf) {
  try {
    const snap = v8.deserialize(buf)
    if (snap.minisearch !== MINISEARCH_VERSION) return null
    // An empty index loaded through the normal path gives correctly built
    // _options and a real SearchableMap to graft the saved state onto.
    const ms = loadProductIndex(JSON.stringify(new MiniSearch({ fields: ['title', 'tagsText'] })))
    Object.assign(ms, snap.state)
    ms._index._tree = snap.tree
    ms._index._prefix = snap.prefix
    ms._index._size = undefined // recomputed lazily from the tree
    return ms
  } catch {
    return null
  }
}
