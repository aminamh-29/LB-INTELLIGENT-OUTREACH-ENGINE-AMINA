import { useCallback, useEffect, useRef, useState } from 'react'
const cache = new Map<string, unknown>()
/** Unsaved form edits, kept while you look at another page. */
export const stash = new Map<string, unknown>()
export const clearCache = () => { cache.clear(); stash.clear() }

/** Pass `key` to show the previous result immediately while it refreshes. */
export function usePoll<T>(fn: () => Promise<T>, deps: unknown[], active: (d: T) => boolean = () => false, key?: string) {
  const [data, setData] = useState<T | null>(() => (key ? (cache.get(key) as T | undefined) ?? null : null)), [error, setError] = useState<string>()
  const ref = useRef(fn); ref.current = fn
  const load = useCallback(async () => {
    try { const d = await ref.current(); if (key) cache.set(key, d); setData(d); setError(undefined); return d } catch (e) { setError((e as Error).message) }
  }, [])
  useEffect(() => {
    let stop = false, t: ReturnType<typeof setTimeout>
    const tick = async () => { const d = await load(); if (!stop) t = setTimeout(tick, d && active(d) ? 2000 : 8000) }
    tick()
    return () => { stop = true; clearTimeout(t) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  return { data, error, reload: load }
}
