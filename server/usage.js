// AI cost meter: every model call is recorded with the provider's own token counts.
import { AsyncLocalStorage } from 'node:async_hooks'
import { db, q } from './db.js'

db.exec(`CREATE TABLE IF NOT EXISTS ai_usage(
  id INTEGER PRIMARY KEY, provider TEXT, model TEXT, step TEXT, run_id INTEGER,
  input_tokens INTEGER NOT NULL, output_tokens INTEGER NOT NULL, cost_usd REAL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP)`)

// One row per page fetched for research: which reader did it, whether it worked, how long it took.
db.exec(`CREATE TABLE IF NOT EXISTS page_reads(
  id INTEGER PRIMARY KEY, provider TEXT NOT NULL, ok INTEGER NOT NULL, ms INTEGER NOT NULL, run_id INTEGER,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP)`)
export const recordPage = (provider, ok, ms) => q.run('INSERT INTO page_reads(provider,ok,ms,run_id) VALUES(?,?,?,?)', provider, ok ? 1 : 0, Math.round(ms), scope.getStore()?.runId ?? null)

const READS = `COUNT(*) reads, COALESCE(SUM(ok),0) ok, COALESCE(SUM(provider='firecrawl' AND ok),0) firecrawl, COALESCE(SUM(provider='basic' AND ok),0) basic, COALESCE(SUM(NOT ok),0) failed, COALESCE(ROUND(AVG(CASE WHEN ok THEN ms END)),0) avg_ms`
const readsSince = (mod) => q.get(`SELECT ${READS} FROM page_reads WHERE created_at >= datetime('now', ${mod})`)

// USD per 1M tokens [input, output], public list prices checked Dec 2026. Override with AI_PRICE_INPUT / AI_PRICE_OUTPUT.
const PRICES = { 'gemini-2.5-flash-lite': [0.10, 0.40] }

const scope = new AsyncLocalStorage()
export const forRun = (runId, fn) => scope.run({ runId }, fn)
export const budgetUsd = () => Number(process.env.AI_MONTHLY_BUDGET_USD ?? 5) || 0

export function record({ provider, model, step, input, output }) {
  const custom = process.env.AI_PRICE_INPUT && process.env.AI_PRICE_OUTPUT ? [Number(process.env.AI_PRICE_INPUT), Number(process.env.AI_PRICE_OUTPUT)] : null
  const price = custom || (provider === 'nvidia' ? [0, 0] : PRICES[model])
  const cost = price ? (input * price[0] + output * price[1]) / 1e6 : null
  q.run('INSERT INTO ai_usage(provider,model,step,run_id,input_tokens,output_tokens,cost_usd) VALUES(?,?,?,?,?,?,?)', provider, model, step, scope.getStore()?.runId ?? null, input || 0, output || 0, cost)
}

const TOTALS = 'COUNT(*) calls, COALESCE(SUM(input_tokens),0) input, COALESCE(SUM(output_tokens),0) output, COALESCE(SUM(cost_usd),0) cost, COALESCE(SUM(cost_usd IS NULL),0) unpriced'
const since = (mod) => q.get(`SELECT ${TOTALS} FROM ai_usage WHERE created_at >= datetime('now', ${mod})`)
export const runCost = (id) => q.get(`SELECT ${TOTALS} FROM ai_usage WHERE run_id=?`, id)

export function assertWithinBudget() {
  const limit = budgetUsd()
  if (limit && since("'start of month'").cost >= limit) throw new Error(`Monthly AI budget of $${limit} is used up. Raise AI_MONTHLY_BUDGET_USD in .env to continue`)
}

export const summary = () => ({
  budget: budgetUsd(),
  today: since("'start of day'"), month: since("'start of month'"),
  all: q.get(`SELECT ${TOTALS}, MIN(created_at) since FROM ai_usage`),
  steps: q.all(`SELECT step, ${TOTALS} FROM ai_usage GROUP BY step ORDER BY cost DESC`),
  pages: { today: readsSince("'start of day'"), month: readsSince("'start of month'"), all: q.get(`SELECT ${READS}, MIN(created_at) since FROM page_reads`) },
  runs: q.all(`SELECT u.run_id id, r.lead_id, r.company, r.url, (SELECT COUNT(*) FROM page_reads p WHERE p.run_id=u.run_id AND p.ok) pages_read, r.research_json, ${TOTALS.replace(/(input|output)_tokens/g, 'u.$1_tokens')} FROM ai_usage u LEFT JOIN engine_runs r ON r.id=u.run_id WHERE u.run_id IS NOT NULL GROUP BY u.run_id ORDER BY u.run_id DESC LIMIT 25`)
    // runs from before reads were counted still show the pages their research kept
    .map(({ research_json, pages_read, ...r }) => ({ ...r, pages: pages_read || (research_json ? JSON.parse(research_json).pages?.length ?? 0 : 0) })),
})
