import { useRef } from 'react'
import { css, html } from 'nitro-strict-dom'
import type {
  StrictClickEvent,
  StrictElement,
  StrictImageElement,
  StrictInputElement,
  StrictKeyboardEvent,
  StrictPointerEvent,
  StrictTextAreaElement,
} from 'nitro-strict-dom'

const styles = css.create({ card: { padding: 16, borderRadius: 12 }, title: { fontSize: '1.25rem', fontWeight: 600 } })

export function Card({ title, onOpen }: { title: string; onOpen: () => void }) {
  const ref = useRef<StrictElement>(null)
  const input = useRef<StrictInputElement>(null)
  const area = useRef<StrictTextAreaElement>(null)
  const image = useRef<StrictImageElement>(null)
  return (
    <html.div ref={ref} style={styles.card} onClick={onOpen} data-testid="card" id="card" hidden={false} dir="auto" lang="en" tabIndex={0} inert>
      <html.h2 style={styles.title}>{title}</html.h2>
      <html.p>
        Signed in as <html.strong>name</html.strong>, read the <html.a href="/terms" target="_blank" onClick={(e) => e.preventDefault()}>terms</html.a>.
      </html.p>
      <html.button type="submit" disabled aria-expanded aria-controls="menu" role="button" onPointerDown={(e: StrictPointerEvent) => e.stopPropagation()}>
        Save
      </html.button>
      <html.label for="email">Email</html.label>
      <html.input
        ref={input}
        id="email"
        type="email"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        enterKeyHint="next"
        placeholder="you@example.com"
        value="x"
        onChange={(e) => e.target.value}
        onInput={(e) => e.target.value.length}
        onBeforeInput={(e) => e.preventDefault()}
        onFocus={(e) => e.relatedTarget}
        onBlur={(e) => e.relatedTarget}
        onKeyDown={(e: StrictKeyboardEvent<'keydown'>) => e.key}
        maxLength={10}
      />
      <html.textarea ref={area} rows={4} maxLength={500} defaultValue="draft" onInput={() => undefined} />
      <html.form onSubmit={(e) => e.preventDefault()} onReset={() => undefined} onSubmitCapture={() => undefined}>
        <html.fieldset />
      </html.form>
      <html.img
        ref={image}
        src="https://cdn.example.com/photo.jpg"
        srcSet="a.jpg 2x, b.jpg 3x"
        alt="Team"
        width={640}
        height={480}
        loading="lazy"
        decoding="async"
        onLoad={(e) => e.target.naturalWidth / e.target.naturalHeight}
        onError={() => undefined}
      />
      <html.ul>
        <html.li>one</html.li>
      </html.ul>
      <html.div onClickCapture={(e: StrictClickEvent) => e.detail} onScroll={() => undefined} onScrollEnd={() => undefined} onTransitionEnd={(e) => e.propertyName}>
        <html.hr />
        <html.br />
        <html.pre>
          <html.code>1</html.code>
        </html.pre>
      </html.div>
      <html.div nativeProps={{}} suppressHydrationWarning elementTiming="x" aria-hidden aria-label="x" aria-live="polite" aria-current="page" />
    </html.div>
  )
}

//#region rejected

// @ts-expect-error select is tier 2 (spec 05)
void html.select
// @ts-expect-error video is tier 2
void html.video
// @ts-expect-error svg is not in core
void html.svg

export const Rejected = () => (
  <>
    {/* @ts-expect-error inline style objects are not accepted */}
    <html.div style={{ width: 10 }} />
    {/* @ts-expect-error unknown prop */}
    <html.div bogus={1} />
    {/* @ts-expect-error mouse events are not provided: pointer events cover them */}
    <html.div onMouseDown={() => undefined} />
    {/* @ts-expect-error touch events are not provided */}
    <html.div onTouchStart={() => undefined} />
    {/* @ts-expect-error href is only on a */}
    <html.div href="/x" />
    {/* @ts-expect-error tabIndex is 0 or -1 */}
    <html.div tabIndex={3} />
    {/* @ts-expect-error checkbox is tier 2 */}
    <html.input type="checkbox" />
    {/* @ts-expect-error textarea has no type */}
    <html.textarea type="text" />
    {/* @ts-expect-error onLoad is for images */}
    <html.div onLoad={() => undefined} />
    {/* @ts-expect-error onChange is for fields */}
    <html.div onChange={() => undefined} />
    {/* @ts-expect-error onSubmit is for forms */}
    <html.div onSubmit={() => undefined} />
    {/* @ts-expect-error html.p is a text element: a style is not a string */}
    <html.p style="color: red" />
    {/* @ts-expect-error `class` is not a prop */}
    <html.div class="x" />
    {/* @ts-expect-error a ref to an image is not a ref to a div element type of input */}
    <html.input ref={useRef<StrictImageElement>(null)} />
    {/* @ts-expect-error unknown aria value */}
    <html.div aria-live="loud" />
    {/* @ts-expect-error unknown role */}
    <html.div role="banana" />
  </>
)

//#endregion
