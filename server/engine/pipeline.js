// Orchestrates one run at a time: queued → researching → analyzing → mapping → drafting → ready/needs review/failed.
import { runs, drafts } from './store.js'
import { forRun } from '../usage.js'
import { getKb } from './kb.js'
import { getPrompts } from './promptStore.js'
import { research } from './stages/research.js'
import { intelligence, mapping } from './stages/analyse.js'
import { write } from './stages/draft.js'
import { recordContacts, syncCompany } from './companies.js'

// A model call already under way cannot be recalled; the run stops at the next step and saves nothing more.
const cancelled = new Set()
class Stopped extends Error {}
const check = (id) => { if (cancelled.has(id)) throw new Stopped() }

export function cancelRun(id) {
  cancelled.add(id)
  runs.update(id, { status: 'cancelled', note: null, error: null })
}

async function execute(id) {
  const run = runs.get(id)
  if (!run || run.status === 'cancelled') return
  const kb = getKb(), started = Date.now()
  const step = (status, note) => { check(id); runs.update(id, { status, note }) }
  try {
    step('researching', 'Fetching the website')
    run.research = await research({ url: run.url, input: run.input, kb, onProgress: (n) => step('researching', n), onPages: (pages) => recordContacts(run.lead_id, pages, run.url) })
    check(id)
    runs.update(id, { research: run.research, company: run.research.company.name, kb_version: kb.version, prompt_version: getPrompts(kb.brand).version, error: null })

    step('analyzing', 'Finding challenges and checking ICP fit')
    const found = await intelligence({ research: run.research, input: run.input, kb })
    step('mapping', 'Ranking opportunities for each role')
    const mapped = await mapping({ research: run.research, analysis: found, input: run.input, kb })
    run.analysis = mapped.analysis; run.recipients = mapped.recipients
    runs.update(id, { analysis: run.analysis, recipients: run.recipients })

    let ready = 0, made = 0
    for (const r of run.recipients.filter((x) => !x.blocked)) {
      made++
      const d = await write({ run, kb, role: r.role, onProgress: (n) => step('drafting', `${r.role}: ${n}`) })
      check(id)
      drafts.add(id, r.role, d)
      if (d.status === 'ready_for_review') ready++
    }
    check(id)
    syncCompany(id)
    runs.update(id, { status: ready && ready === made ? 'ready_for_review' : 'needs_review', note: null, latency_ms: Date.now() - started })
  } catch (e) {
    if (cancelled.has(id)) return runs.update(id, { status: 'cancelled', note: null, latency_ms: Date.now() - started })
    console.error(`engine run ${id}:`, e.message)
    runs.update(id, { status: 'failed', note: null, error: String(e.message || e).slice(0, 500), latency_ms: Date.now() - started })
  }
}

const queue = []
let busy = false
export async function enqueueRun(id) {
  cancelled.delete(id)
  runs.update(id, { status: 'queued', note: null, error: null })
  queue.push(id)
  if (busy) return
  busy = true
  while (queue.length) { const next = queue.shift(); await forRun(next, () => execute(next)) }
  busy = false
}
export const resumeRuns = () => runs.unfinished().forEach(enqueueRun)
