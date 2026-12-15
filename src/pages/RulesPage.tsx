import { useLang } from '../lib/I18nContext'
import { C } from '../lib/palette'
import { SupportIcon, StepsIcon, OverhangIcon, TransitIcon, DimensionsIcon, RepeatIcon, PathIcon, RowIcon } from '../components/SiteIcons'

type T = (key: string, params?: Record<string, string>) => string
type Icon = (p: { size?: number; color?: string }) => React.ReactElement

interface RuleCardData { n: string; name: string; color: string; Icon: Icon; summary: string; detail: string; extra?: React.ReactNode }

/** One rule card. Pure presentation; no state, no side effects. */
function RuleCard({ rule, t }: { rule: RuleCardData; t: T }) {
  return (
    <div style={{ border: `1px solid ${rule.color}30`, background: C.graphite2 }} className="p-6 md:p-8">
      <div className="flex items-start gap-5">
        <div className="shrink-0"><rule.Icon size={56} color={rule.color} /></div>
        <div className="flex-1">
          <div className="flex items-center gap-4 mb-3">
            <span style={{ color: rule.color, fontFamily: "'JetBrains Mono',monospace", fontSize: 11 }}>{t('RULE {n}', { n: rule.n })}</span>
            <h2 style={{ color: C.deck }} className="text-lg font-semibold">{rule.name}</h2>
          </div>
          <p style={{ color: C.deck }} className="text-sm leading-relaxed mb-2 font-medium">{rule.summary}</p>
          <p style={{ color: C.steel }} className="text-sm leading-relaxed">{rule.detail}</p>
          {rule.extra}
        </div>
      </div>
    </div>
  )
}

/** The two container sizes; canon 15×10 rated, 15×11 sandbox. */
function ModeCards({ t }: { t: T }) {
  const modes = [
    { mode: t('Rated Play / Practice'), size: '15×10', rows: t('A–J (10 rows)'), note: t('Standard competitive container. All rated matches and practice sessions.'), color: C.cyan },
    { mode: t('Sandbox'), size: '15×11', rows: t('A–K (11 rows)'), note: t('Training container with bold J/K separator — permanent feature, not a placeholder.'), color: C.steel },
  ]
  return (
    <div className="grid sm:grid-cols-2 gap-5 mb-7">
      {modes.map(mode => (
        <div key={mode.mode} style={{ border: `1px solid ${mode.color}30`, background: C.graphite, padding: 18 }}>
          <p style={{ color: mode.color, fontSize: 11, fontFamily: "'JetBrains Mono',monospace", marginBottom: 6 }}>{mode.mode.toUpperCase()}</p>
          <p style={{ color: C.deck, fontSize: 22, fontWeight: 700, fontFamily: "'JetBrains Mono',monospace", marginBottom: 3 }}>{mode.size}</p>
          <p style={{ color: C.steel, fontSize: 13, marginBottom: 6 }}>{t('Rows {rows}', { rows: mode.rows })}</p>
          <p style={{ color: C.steelDim, fontSize: 12, lineHeight: 1.5 }}>{mode.note}</p>
        </div>
      ))}
    </div>
  )
}

/** Axis and figure facts; row A is the floor, entrance A0 bottom-left. */
function FactGrid({ t }: { t: T }) {
  const facts = [
    { label: t('Width'), value: t('15 columns'), sub: t('labeled 0–14') },
    { label: t('Entry / Exit'), value: 'A0', sub: t('bottom-left corner') },
    { label: t('Axis'), value: t('A = floor'), sub: t('K = training ceiling') },
    { label: t('Figures'), value: t('27 fixed'), sub: t('sizes 1–7 cells') },
  ]
  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-5">
      {facts.map(fact => (
        <div key={fact.label}>
          <p style={{ color: C.steelDim, fontSize: 11, fontFamily: "'JetBrains Mono',monospace", marginBottom: 4 }}>{fact.label.toUpperCase()}</p>
          <p style={{ color: C.deck, fontSize: 15, fontWeight: 600, fontFamily: "'JetBrains Mono',monospace" }}>{fact.value}</p>
          <p style={{ color: C.steelDim, fontSize: 11 }}>{fact.sub}</p>
        </div>
      ))}
    </div>
  )
}

/** Container specification block. */
function ContainerSpec({ t }: { t: T }) {
  return (
    <div style={{ marginTop: 36, border: `1px solid ${C.cyan}28`, background: C.graphite2, padding: 28 }}>
      <p style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 11, letterSpacing: '0.14em', marginBottom: 18 }}>{t('CONTAINER SPECIFICATION')}</p>
      <ModeCards t={t} />
      <FactGrid t={t} />
    </div>
  )
}

/** Rule descriptions as data so the renderer stays small. */
function ruleData(t: T): RuleCardData[] {
  return [...coreRules(t), ...exitRules(t)]
}

/** Rules 01-04: placement mechanics. */
function coreRules(t: T): RuleCardData[] {
  return [
    { n: '01', name: t('Support'), color: C.cyan, Icon: SupportIcon,
      summary: t('No piece may float. Every cell must rest on base row A or be supported by a previously placed cell below it.'),
      detail: t('After placement, the server checks each occupied column. Any cell without support — from row A or another piece directly below — is a violation.') },
    { n: '02', name: t('Steps (≤ 3)'), color: C.blue, Icon: StepsIcon,
      summary: t('Height difference between adjacent columns must not exceed 3 cells.'),
      detail: t('Steps ≤ 3 are passable. Steps > 3 form a wall that blocks the return path.') },
    { n: '03', name: t('Overhang'), color: '#7c9dbf', Icon: OverhangIcon,
      summary: t("More than half of a piece's contact footprint may not hang unsupported after placement — overhangs on opposite sides are measured separately."),
      detail: t('When a placement would exceed the 50% unsupported threshold, the game shows a bilateral confirmation modal. Both players must actively accept before the move registers. It is never automatic or one-sided.'),
      extra: (
        <div style={{ background: `${C.red}15`, border: `1px solid ${C.red}40`, padding: '12px 16px', marginTop: 12 }}>
          <p style={{ color: C.red, fontSize: 12, fontFamily: "'JetBrains Mono',monospace", marginBottom: 6 }}>{t('FAIR-PLAY EXCEPTION')}</p>
          <p style={{ color: C.steel, fontSize: 13, lineHeight: 1.6 }}>{t('Both players must confirm via bilateral modal before the exception is applied. Never automatic. Never one-sided. Move logged in match history.')}</p>
        </div>
      ) },
    { n: '04', name: t('Transit (Delivery)'), color: C.blue, Icon: TransitIcon,
      summary: t('A figure cannot be placed if it cannot physically be carried to the spot — a narrow passage or no room to turn is a refusal, even when the final footprint fits.'),
      detail: t('The cargo is fragile. It may be lowered from beside a step, but never dropped or thrown, and never turned inside a passage narrower than the figure itself.') },
  ]
}

/** Rules 05-08: restrictions, return path and victory. */
function exitRules(t: T): RuleCardData[] {
  return [
    { n: '05', name: t('Placement by Dimensions'), color: '#7c9dbf', Icon: DimensionsIcon,
      summary: t('A figure may be installed only if it passes to the installation spot within its own bounding dimensions.'),
      detail: t('The narrowest cross-section across all rotations decides the minimum corridor width. A 2-cell-wide figure cannot pass a 1-cell gap and then become 3 cells high.') },
    { n: '06', name: t('No Immediate Repeat'), color: '#7c9dbf', Icon: RepeatIcon,
      summary: t('A player may not request the same figure the opponent has just requested. The same figure becomes available again after the next request.'),
      detail: t('Anti-fool protection applies to the request, not to the placement. The engine follows the same rule.') },
    { n: '07', name: t('Return Path'), color: C.green, Icon: PathIcon,
      summary: t('After placing the cargo, the loader must be able to walk back over the stacked figures to exit A0 from the spot where he stood.'),
      detail: t('The walk uses the same ≤3-step rule, up and down — the loader climbs over the tops of the placed figures. The cargo stays where it was put; nothing travels by itself. If every standing spot beside the cargo is sealed, the loader loses.') },
    { n: '08', name: t('Row Closure'), color: C.green, Icon: RowIcon,
      summary: t('Win by closing 5 full rows (horizontal and/or vertical), or forcing the opponent into an impossible placement.'),
      detail: t('A full horizontal row (all 15 columns occupied) or a full vertical column (all rows in a column occupied) counts as one closure.') },
  ]
}

/** Render the existing rules reference. */
export function RulesPage() {
  const { t } = useLang()
  return (
    <div style={{ background: C.graphite, minHeight: '100vh', paddingTop: '3.5rem' }}>
      <div className="max-w-4xl mx-auto px-4 md:px-6 py-14">
        <p style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 11, letterSpacing: '0.14em' }} className="mb-3">{t('RULES')}</p>
        <h1 style={{ color: C.deck }} className="text-3xl font-bold mb-4">{t('Complete Rule Set')}</h1>
        <p style={{ color: C.steel }} className="text-sm mb-12 max-w-2xl">{t('All rules are authoritative server-side. The client displays server-confirmed state only — no client-side rules engine. This preserves anti-cheat integrity for all rated play.')}</p>
        <div className="flex flex-col gap-6">
          {ruleData(t).map(rule => <RuleCard key={rule.n} rule={rule} t={t} />)}
        </div>
        <ContainerSpec t={t} />
      </div>
    </div>
  )
}
