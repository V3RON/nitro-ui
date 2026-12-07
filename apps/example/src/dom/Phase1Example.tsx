import { css, html } from 'nitro-strict-dom'
import { bp, palette } from './tokens.css'

/**
 * The Phase 1 example (spec 00, "Exit"), written once: `apps/dom-web` renders it with react-dom, the native example with NitroUI.
 *
 * It uses box elements only, with no text and no event handlers, which is what the native runtime renders today (text is
 * milestone 09, events 10). It shows static rules, a dynamic rule (`meter`), variables that follow the colour scheme, a shared
 * breakpoint and a `:hover` variant (which a device applies once it has pointer events). `Example.tsx` is the fuller version,
 * with text and a button that counts, for when text and events are there.
 */
const styles = css.create({
  page: {
    backgroundColor: palette.page,
    padding: 16,
    gap: 16,
    flexDirection: { default: 'column', [bp.wide]: 'row' },
  },
  card: {
    // Equal columns when wide. In a column the card is as high as its content.
    flexGrow: { default: 0, [bp.wide]: 1 },
    flexBasis: { default: 'auto', [bp.wide]: 0 },
    padding: 16,
    gap: 12,
    borderRadius: 12,
    backgroundColor: { default: palette.surface, ':hover': '#a1a1aa' },
  },
  title: { height: 14, width: 120, borderRadius: 4, backgroundColor: palette.text },
  line: { height: 8, borderRadius: 4, backgroundColor: palette.text, opacity: 0.3 },
  rule: { backgroundColor: palette.text, opacity: 0.2 },
  chips: { flexDirection: 'row', gap: 8 },
  chip: { width: 48, height: 20, borderRadius: 999, backgroundColor: palette.accent },
  meter: (level: number) => ({ width: 40 + level * 24, height: 8, borderRadius: 4, backgroundColor: palette.accent }),
  button: { alignSelf: 'flex-start', width: 96, height: 32, borderWidth: 0, borderRadius: 8, backgroundColor: palette.accent },
})

const CHIPS = ['strict', 'dom', 'nitro'] as const

function Card({ name, level }: { name: string; level: number }) {
  return (
    <html.section style={styles.card} data-testid={`card-${name}`}>
      <html.header style={styles.title} />
      <html.div style={styles.line} />
      <html.hr style={styles.rule} />
      <html.ul style={styles.chips}>
        {CHIPS.map((chip) => (
          <html.li key={chip} style={styles.chip} />
        ))}
      </html.ul>
      <html.div style={styles.meter(level)} data-testid={`meter-${name}`} />
      <html.button style={styles.button} />
    </html.section>
  )
}

/** `level` drives the dynamic rule: render with another value to change the width of the meters. */
export function Phase1Example({ level = 2 }: { level?: number }) {
  return (
    <html.main style={styles.page} data-testid="phase1">
      <Card name="first" level={level} />
      <Card name="second" level={level + 3} />
    </html.main>
  )
}
