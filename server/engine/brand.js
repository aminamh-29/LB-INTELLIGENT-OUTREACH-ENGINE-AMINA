// One brand everywhere: outreach emails take their name, button and signature from the engine knowledge base.
import { getSettings, q } from '../db.js'
import { getKb } from './kb.js'
import { logoFile } from '../brandfiles.js'

// ICO files do not show in most mail apps, so emails keep the written name for those
const logoUrl = () => { const l = logoFile(); return l && l.ext !== 'ico' ? `/brand/logo?v=${l.version}` : '' }

/** `leadId` applies the design chosen for that company, if it has one. */
export function brandedSettings(leadId) {
  const s = getSettings(), kb = getKb()
  const own = leadId ? q.get('SELECT design FROM leads WHERE id=?', leadId)?.design : null
  return {
    ...s,
    company: { ...s.company, name: kb.brand, senderName: `${kb.brand} Team`, description: kb.positioning, whatsapp: s.company.whatsapp, address: '', phone: '', email: '' },
    emailBrand: { ...s.emailBrand, ...(own && { design: own }), accent: s.emailBrand.color || '#1A56DB', logoText: kb.brand, logoUrl: logoUrl(), signature: false },
    cta: { text: kb.campaign.cta_text, url: kb.campaign.cta_url },
  }
}
