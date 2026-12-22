# Intelligent Outreach Engine

Research a company website, rank evidence-backed opportunities per decision-maker, and draft one email
for human approval. Nothing is sent from the engine.

## How the portal fits together

Companies (one record per website) → Research → Email (approve) → Sending → Follow-ups. Clients are companies you already work with.
Adding or importing a company starts research with the saved campaign settings. Approving an email queues it for sending;
editing or regenerating it withdraws that approval. A company is a row in `leads`; `engine_runs.lead_id` links research to it.
Follow-up messages are written by `server/outreach.js` and are **not** run through the engine's evidence gates, so read them before approving.

## Flow

`queued → researching → analyzing → mapping → drafting → ready_for_review | needs_review | failed`

| Stage | File | Spec tasks |
| --- | --- | --- |
| Crawl (12 pages, 2 levels, robots.txt) | `server/engine/crawl.js` | |
| Profile and evidence | `server/engine/stages/research.js` | A |
| Challenges, ICP, ranking | `server/engine/stages/analyse.js` | B, C, D |
| Writing, checks, repair | `server/engine/stages/draft.js` | E, F |

## Rules the code enforces (`server/engine/rules.js`)

- An evidence excerpt is kept only if it appears on the page it cites.
- Opportunity scores are computed here; eligible means score ≥ 70, evidence ≥ 3, approved capability fit ≥ 3.
- Hard gates block approval: word limit, three distinct subjects, no links in the body, unsupported figures,
  unapproved capability, inferred problems stated as fact, missing closing invitation.
- Approval needs score ≥ 85 and no hard gate, and applies to one immutable version. Any change makes a new one.

## Extending it

- **Capability, case study, campaign default:** Engine → Configure (stored as a versioned knowledge base).
- **Role:** add it to `ROLES` in `kb.js`.
- **Prompt:** edit `prompts.js` and bump `PROMPT_VERSION`.
- **New gate:** add it to `draftGates` with a test in `rules.test.js`.
- **Export format:** add an entry to `exporters.js`.
- **Database change:** append to `MIGRATIONS` in `store.js`; never edit an existing entry.

## Not built yet

- Evidence gates on follow-up messages.
- Separate operator, reviewer and admin roles; every signed-in user can do all three.
- Cost tracking per run, and editing prompts or score thresholds from the screen.
- Calibration of the quality reviewer: the low-cost model scores unevenly, so treat the score as a guide.

## Tests

`npm test`

## Added controls

- Roles: `server/roles.js` (operator, reviewer, admin). Every change is logged by `server/changelog.js`.
- Editable in Settings: decision-makers, score limits (with floors), prompt versions (`promptStore.js`).
- `factcheck.js` compares statements about a company with its website quotes. `injection.js` cuts website text that tries to instruct the AI. Both reduce risk; neither replaces reading the email.
- A cancelled run stops at its next step; a model call already under way still completes and is billed.
- A case study is quoted only when it is approved and marked as permitted by the client.
