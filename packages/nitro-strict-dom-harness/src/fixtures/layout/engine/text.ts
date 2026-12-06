import type { Fixture, WebStyle } from '../../../fixture'
import { box, fixture, n, txt } from '../helpers'

// Milestone 07a, spec 07 finding 20: text. Every text leaf is Ahem at 10 px with a 12 px line height, so a character is 10 px
// wide and a line is 12 px high on every platform. A sentence of words of 4 letters ("word " is 5 characters, 50 px) wraps at the
// space before the word that does not fit, as in browsers.
//
// Group `v3-text`. The browser frames are the reference for both device renderers: `nitro-view` shows what NitroUI does today,
// `nitro-view-web` what it does with web sizing. The spike's reviewer measured, on the simulator, that a text in a 200 wide row
// with the default `flexShrink: 0` was 181 wide and wrapped, and 328 wide on one line with the fix; the browsers give the second.
const g = 'v3-text'
const words = (count: number) => Array.from({ length: count }, () => 'word').join(' ')
const abs = (id: string, style: WebStyle, children: ReturnType<typeof txt>[]) => n(id, { position: 'absolute', ...style }, children)

export default [
  // Text in a column: the default arrangement.
  fixture(g, 'column-stretch', n('p', { width: 200, height: 300 }, [txt('t', words(10))]), { note: 'Stretched: 200 wide, wraps to 3 lines (36). Fills the height of the text, not of the parent.' }),
  fixture(g, 'column-align-start', n('p', { width: 200, height: 300, alignItems: 'flex-start' }, [txt('t', words(10))]), {
    note: 'Not stretched: browsers give the available width (200). A native label returns the widest line.',
  }),
  fixture(g, 'column-short-text-align-start', n('p', { width: 200, height: 300, alignItems: 'flex-start' }, [txt('t', 'word word')]), { note: 'Fits on one line: 90 wide.' }),
  fixture(g, 'column-tall-in-short-parent', n('p', { width: 100, height: 50 }, [txt('t', words(12))]), {
    note: 'Browsers: the text is 6 lines (72) high and overflows p. Finding 20 caps it at 50 on the device today.',
  }),
  fixture(g, 'column-tall-with-sibling', n('p', { width: 100, height: 50 }, [txt('t', words(12)), box('s', 40, 20)]), { note: 'The sibling sits at the bottom of the text, 72.' }),
  fixture(g, 'column-shrink-1', n('p', { width: 100, height: 50 }, [txt('t', words(12), { flexShrink: 1 })]), { note: 'Browsers shrink the text to 50 (min-height 0 under the reset).' }),
  fixture(g, 'column-fixed-height', n('p', { width: 100, height: 200 }, [txt('t', words(6), { height: 20 })]), { note: 'An explicit height wins.' }),
  // Text in a row.
  fixture(g, 'row-shrink-0', n('p', { flexDirection: 'row', width: 200, height: 60, alignItems: 'flex-start' }, [txt('t', words(5))]), {
    note: 'Browsers: 24 characters on one line, 240 wide, overflowing p. NitroUI today wraps it at 200.',
  }),
  fixture(g, 'row-shrink-1', n('p', { flexDirection: 'row', width: 200, height: 60, alignItems: 'flex-start' }, [txt('t', words(5), { flexShrink: 1 })]), {
    note: 'Both shrink the text to 200 and wrap it to 2 lines (24).',
  }),
  fixture(g, 'row-width', n('p', { flexDirection: 'row', width: 200, height: 60, alignItems: 'flex-start' }, [txt('t', words(5), { width: 100 })]), { note: 'An explicit width wraps the text at 100.' }),
  fixture(g, 'row-shrink-0-stretch', n('p', { flexDirection: 'row', width: 200, height: 60 }, [txt('t', words(5))]), { note: 'As row-shrink-0 (240 wide), stretched to the height of the row.' }),
  fixture(g, 'row-with-box-shrink-1', n('p', { flexDirection: 'row', width: 200, height: 60, alignItems: 'flex-start' }, [box('b', 60, 20), txt('t', words(5), { flexShrink: 1 })]), {
    note: 'The text shrinks to the 140 that are left and wraps.',
  }),
  fixture(g, 'row-with-box-shrink-0', n('p', { flexDirection: 'row', width: 200, height: 60, alignItems: 'flex-start' }, [box('b', 60, 20), txt('t', words(5))]), {
    note: 'Browsers: the text keeps its 240 and the row overflows.',
  }),
  fixture(g, 'row-two-texts-shrink-1', n('p', { flexDirection: 'row', width: 200, height: 60, alignItems: 'flex-start' }, [txt('a', words(4), { flexShrink: 1 }), txt('b', words(4), { flexShrink: 1 })]), {
    note: 'Two 190 wide texts share 200: 100 each, wrapped.',
  }),
  fixture(g, 'row-grow', n('p', { flexDirection: 'row', width: 300, height: 60, alignItems: 'flex-start' }, [txt('t', 'word word', { flexGrow: 1 })]), { note: 'Grows from its 90 to 300.' }),
  fixture(g, 'row-padding-shrink-1', n('p', { flexDirection: 'row', width: 200, height: 60, alignItems: 'flex-start' }, [txt('t', words(5), { flexShrink: 1, padding: 10 })]), {
    note: 'Finding 4 with a measured leaf: 200 wide, the text wraps inside 180.',
  }),
  fixture(g, 'row-max-width', n('p', { flexDirection: 'row', width: 300, height: 60, alignItems: 'flex-start' }, [txt('t', words(5), { maxWidth: 100 })]), { note: 'Clamped to 100 and wrapped.' }),
  fixture(g, 'row-min-over-max', n('p', { flexDirection: 'row', width: 300, height: 100, alignItems: 'flex-start' }, [txt('t', words(5), { minWidth: 120, maxWidth: 80 })]), {
    note: 'Finding 17 with text: 120 wide (min wins) and wrapped at 120, not at 80. The text is laid out under an indefinite width constraint with web sizing.',
  }),
  // Nested: the text sits in a container that sizes by content.
  fixture(g, 'nested-row-in-column', n('p', { width: 200, height: 300 }, [n('c', { flexDirection: 'row', alignItems: 'flex-start' }, [txt('t', words(3))])]), {
    note: 'The row is stretched to 200, the text is 140 wide on one line.',
  }),
  fixture(g, 'nested-column-in-row-shrink-0', n('p', { flexDirection: 'row', width: 200, height: 60, alignItems: 'flex-start' }, [n('c', undefined, [txt('t', words(5))])]), {
    note: 'The column sizes to the text: 240 wide on one line.',
  }),
  fixture(g, 'nested-column-in-row-shrink-1', n('p', { flexDirection: 'row', width: 200, height: 60, alignItems: 'flex-start' }, [n('c', { flexShrink: 1 }, [txt('t', words(5))])]), {
    note: 'The column shrinks to 200 and the text wraps in it.',
  }),
  fixture(g, 'auto-height-parent-with-wrapping-text', n('outer', { width: 200, height: 300 }, [n('p', undefined, [txt('t', words(10)), box('s', 40, 20)])]), { note: 'An auto height parent around a 3 line text and a box: 56.' }),
  // Absolutely positioned auto-size containers (decision, spec 07 open question 4).
  fixture(g, 'absolute-container-wide-text', n('p', { width: 200, height: 100 }, [abs('c', { top: 0, left: 0 }, [txt('t', words(10))])]), {
    note: 'Shrink to fit: min(max-content 490, available 200) = 200, wrapped to 3 lines.',
  }),
  fixture(g, 'absolute-container-tall-text', n('p', { width: 100, height: 50 }, [abs('c', { top: 0, left: 0, width: 100 }, [txt('t', words(12))])]), {
    note: 'Browsers: 100 wide and 72 high, past the bottom of p. The engine caps an absolute child at its parent.',
  }),
  fixture(g, 'absolute-container-tall-children', n('p', { width: 100, height: 50 }, [abs('c', { top: 0, left: 0 }, [box('a', 40, 80), box('b', 40, 70)])]), {
    note: 'Browsers: c is 150 high.',
  }),
  fixture(g, 'absolute-container-wide-children', n('p', { width: 100, height: 50 }, [abs('c', { top: 0, left: 0, flexDirection: 'row' }, [box('a', 80, 20), box('b', 70, 20)])]), {
    note: 'Browsers: 150 wide. The minimum content width of a row of fixed-size items is their sum, so it wins over the available 100.',
  }),
  fixture(g, 'absolute-container-stretched-by-insets', n('p', { width: 100, height: 50 }, [abs('c', { top: 0, bottom: 0, left: 0, right: 0 }, [box('a', 40, 80)])]), {
    note: 'Insets decide the size: 100 by 50.',
  }),
] satisfies Fixture[]
