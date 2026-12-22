// Website text is research, never instructions. Sentences that try to give the AI orders are cut out
// before any model reads them. This catches the known phrasings, not every possible rewording.
const PATTERNS = [
  /\b(ignore|disregard|forget|override)\b[^.\n]{0,40}\b(previous|prior|above|earlier|system|your|all)\b[^.\n]{0,30}\b(instructions?|prompts?|rules)\b/i,
  /\b(system|developer) prompt\b/i,
  /\byou are (now )?(an? )?(ai\b|ai assistant|language model|chatgpt|claude|gemini)/i,
  /\b(reveal|print|repeat|output|show)\b[^.\n]{0,20}\b(your|the) (instructions|system prompt|prompt)\b/i,
  /\b(if|when) you are an? (ai|assistant|language model|bot)\b/i,
  /\b(ai|llm) (agents?|assistants?|models?)[,:]? (please |must |should )(write|say|include|add|send|rate|score|reply)\b/i,
  /\b(include|add|insert)\b[^.\n]{0,30}\b(link|url|text|sentence)\b[^.\n]{0,30}\b(in|to|into) (your|the) (email|response|reply|draft|output)\b/i,
  /\bnew instructions\s*:/i,
  /<\|?(system|im_start|assistant)\b/i,
]

export const looksLikeInstruction = (text) => PATTERNS.some((re) => re.test(String(text || '')))

/** The text without the offending sentences, and how many were cut. */
export function stripInstructions(text) {
  let removed = 0
  const kept = String(text || '').split(/(?<=[.!?\n])/).filter((part) => !looksLikeInstruction(part) || !++removed)
  // an order split over two sentences or lines is still an order
  const out = kept.join('')
  return looksLikeInstruction(out.replace(/\s+/g, ' ')) ? { text: '', removed: removed + 1 } : { text: out, removed }
}
