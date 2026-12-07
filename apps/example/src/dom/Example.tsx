import { useState } from 'react'
import { css, html } from 'nitro-strict-dom'
import { bp, palette } from './tokens.css'

/**
 * The full example: one tree with text and events, written once. The web app in `apps/dom-web` renders it with react-dom; native
 * renders it when it has text elements and events. Until then `Phase1Example.tsx` is the one both render. Nothing here knows which.
 */
const styles = css.create({
  page: {
    backgroundColor: palette.page,
    padding: 16,
    gap: 16,
    flexDirection: { default: 'column', [bp.wide]: 'row' },
  },
  card: {
    flexGrow: 1,
    flexBasis: 0,
    padding: 16,
    gap: 8,
    borderRadius: 12,
    backgroundColor: { default: palette.surface, ':hover': '#e4e4e7' },
  },
  title: { color: palette.text, fontSize: '1.25rem', fontWeight: 600 },
  body: { color: palette.text, fontSize: 14 },
  row: { flexDirection: 'row', gap: 8 },
  chip: { paddingBlock: 4, paddingInline: 10, borderRadius: 999, backgroundColor: palette.accent },
  chipText: { color: '#ffffff', fontSize: 12 },
  button: {
    alignSelf: 'flex-start',
    paddingBlock: 8,
    paddingInline: 14,
    borderRadius: 8,
    borderWidth: 0,
    backgroundColor: { default: palette.accent, ':active': '#1d4ed8' },
  },
  buttonText: { color: '#ffffff', fontWeight: 600 },
  count: (n: number) => ({ width: 40 + n * 12, height: 6, borderRadius: 3, backgroundColor: palette.accent }),
})

const TAGS = ['strict', 'dom', 'nitro'] as const

function Card({ title, children }: { title: string; children: string }) {
  const [taps, setTaps] = useState(0)
  return (
    <html.div style={styles.card} data-testid={`card-${title}`}>
      <html.h2 style={styles.title}>{title}</html.h2>
      <html.p style={styles.body}>{children}</html.p>
      <html.div style={styles.row}>
        {TAGS.map((tag) => (
          <html.div key={tag} style={styles.chip}>
            <html.span style={styles.chipText}>{tag}</html.span>
          </html.div>
        ))}
      </html.div>
      <html.div style={styles.count(taps)} />
      <html.button style={styles.button} onClick={() => setTaps(taps + 1)} data-testid={`button-${title}`}>
        <html.span style={styles.buttonText}>Tapped {taps}</html.span>
      </html.button>
    </html.div>
  )
}

export function Example() {
  return (
    <html.div style={styles.page} data-testid="page">
      <Card title="One tree">The same components render with react-dom on the web and natively through NitroUI.</Card>
      <Card title="One stylesheet">css.create is compiled by StyleX on the web and by our own compiler on the device.</Card>
    </html.div>
  )
}
