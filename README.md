# Outreach Portal

Research a company's website, audit it, draft the email, get it approved by a person, send, follow up, and track the lead through a CRM.

**Flow:** upload sheet → crawl (Firecrawl) → 33-point audit → AI research and matched service → email + SEO proposal PDF → human approval → send → track clicks and replies → follow-ups by case → customer.

## Stack
- Backend: Node 22+ (uses built-in `node:sqlite`), Express, SQLite
- Frontend: Vite, React, TypeScript, Tailwind, shadcn/ui
- Providers: Firecrawl or built-in fetcher for crawling; Anthropic, OpenAI or Gemini for the AI agent

## Run locally
```bash
npm install && npm --prefix web install
cp .env.example .env      # add your keys and a real admin password
npm run dev               # API on :4000, web on :5173
```
Optional test inbox so nothing reaches real people: `brew install mailpit && mailpit`, then open http://localhost:8025.

Production: `npm run build && npm start` serves everything on one port.

## Rules built in
- Every message needs human approval; sending is always an explicit click.
- Reply stops the sequence and hands over to a human. Unsubscribe and bounce block the address permanently.
- WhatsApp is only used after the contact clicks the tracked link, or for existing customers.
- Opens are not auto-tracked (unreliable); clicks (tracked link) and replies are.

## Layout
- `server/` API, pipeline, audit, outreach engine, CRM, PDF and email rendering
- `web/` the interface
- Data lives in `data/app.db` (not committed). Secrets live in `.env` (not committed).

## Let someone review it (Cloudflare quick tunnel)

Free, with no account needed. Install once with `brew install cloudflared`.

1. Give your reviewer their own login on the **Users** page (or `npm run add-user -- friend@example.com "Friend"`). New logins are members.
2. Keep `npm run dev` running, then in a second terminal run `npm run share` and send them the `trycloudflare.com` address it prints.

Stop sharing with Ctrl+C. The address changes every time. Each login has a role. Operators research, write and send approved messages; reviewers approve or reject; admins can also change settings, manage users and delete records. Add `--reviewer` or `--admin` to `npm run add-user` (the default is operator).
# LB-INTELLIGENT-OUTREACH-ENGINE-AMINA
