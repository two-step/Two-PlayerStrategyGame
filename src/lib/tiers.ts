import { C } from './palette'

// ── Tiers (PairSec_Спецификация_Final_2026.docx §7.1.6) ───────────────────────
/** Shared TIERS used by the extracted pages. */
export const TIERS = [
  { id: 1, name: 'UnderLodar',   abbr: 'UL',  color: C.steel,   desc: 'Entry level. Learning the rules and all 27 figures.' },
  { id: 2, name: 'Lodar',        abbr: 'Ld',  color: C.blue,    desc: 'Understands basic placement and support rules.' },
  { id: 3, name: 'MidLod',       abbr: 'ML',  color: C.cyan,    desc: 'Applies overhang and step rules. May create leagues.' },
  { id: 4, name: 'Senior Lodar', abbr: 'SLd', color: '#2abfbb', desc: 'Reads opponent strategy. Consistent path management.' },
  { id: 5, name: 'LeadLod',      abbr: 'LL',  color: C.green,   desc: 'Exploits row-closure combinations. Tournament-ready.' },
  { id: 6, name: 'MasterLod',    abbr: 'Mr',  color: '#a3e8c8', desc: 'Top 5% of rated players.' },
  { id: 7, name: 'ProfiLod',     abbr: 'PL',  color: C.deck,    desc: 'Highest tier. Consulting and Judge roles on PairSec.' },
]
