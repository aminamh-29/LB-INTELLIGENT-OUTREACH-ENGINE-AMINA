// Stage A: company profile plus evidence that code has confirmed is on the page.
import { callModel } from '../llm.js'
import { TOOLS } from '../prompts.js'
import { getPrompts } from '../promptStore.js'
import { verifyEvidence } from '../rules.js'
import { crawlForResearch } from '../crawl.js'
import { stripInstructions } from '../injection.js'
import { getSettings } from '../../db.js'

export async function research({ url, input, kb, onProgress, onPages }) {
  const notes = []
  const pages = await crawlForResearch(url, getSettings().crawler, (n) => onProgress(`Read ${n} pages`), notes)
  if (!pages.length) throw new Error('No readable content was found on that website')
  onPages?.(pages)
  // contact discovery above sees the raw page; the models and the evidence check do not
  for (const p of pages) {
    const clean = stripInstructions(p.text), title = stripInstructions(p.title)
    if (clean.removed || title.removed) notes.push(`Removed text that tried to instruct the AI, on ${p.url}`)
    p.text = clean.text; p.title = title.text
  }
  const retrievedAt = new Date().toISOString()
  const perPage = Math.max(2500, Math.floor(40000 / pages.length))
  onProgress(`Extracting facts from ${pages.length} pages`)
  const prompts = getPrompts(kb.brand)
  const ask = (note) => callModel({
    system: prompts.system, task: prompts.tasks.research + note, tool: TOOLS.research,
    data: { company_url: url, company_name: input.company_name || null, industry: input.industry || null, geography: input.geography || null, website_content: pages.map((p) => ({ source_id: p.id, url: p.url, title: p.title, text: p.text.slice(0, perPage) })) },
  })
  let out = await ask(''), evidence = verifyEvidence(out.evidence, pages, retrievedAt)
  if (evidence.length < 3) {
    out = await ask('\nYour excerpts did not match the page text. Copy each excerpt exactly, character for character.')
    evidence = verifyEvidence(out.evidence, pages, retrievedAt)
  }
  // operator-confirmed values win over what was inferred
  const company = { ...out.company, name: input.company_name || out.company.name, industry: input.industry || out.company.industry, geography: input.geography || out.company.geography, url }
  const completeness = evidence.length < 2 ? 'insufficient' : out.completeness
  return {
    company, completeness, limitations: [...notes, ...(out.limitations || [])],
    evidence: evidence.map(({ was, ...e }) => e),
    pages: pages.map((p) => ({ id: p.id, url: p.url, title: p.title })),
    // the cleaned page text, kept so the fact check can read the whole site and not only the excerpts
    corpus: pages.map((p) => ({ url: p.url, title: p.title, retrieved_at: retrievedAt, text: p.text.slice(0, 20000) })),
  }
}
