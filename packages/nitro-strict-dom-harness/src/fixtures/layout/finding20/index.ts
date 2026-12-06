import type { Fixture, FixtureNode, WebStyle } from '../../../fixture'
import { box, fixture, n } from '../helpers'

// Spike 01, finding 20 (spec 07): is a flex container's auto main size capped at its parent's inner size?
// A child `c` whose children need 300 sits in a parent `p` that has 200 on that axis. Browsers give `c` its content size
// (300) unless `flexShrink: 1` lets it shrink. Variants change one thing at a time. Groups: f20-column (column in column,
// the default direction), f20-row (row in row), f20-cross (row in column and column in row), f20-overflow (parent with
// `overflow: hidden` or `scroll`), f20-root (the fixture root itself).

const column = 'f20-column'
const row = 'f20-row'
const cross = 'f20-cross'
const overflow = 'f20-overflow'
const root = 'f20-root'

// Column in column: two 150-high children, so `c` needs 300 of height.
const tall = () => [box('a', 50, 150), box('b', 60, 150)]
const colParent = (children: FixtureNode[], extra?: WebStyle) => n('p', { width: 200, height: 200, ...extra }, children)
const colChild = (extra?: WebStyle, children: FixtureNode[] = tall()) => n('c', extra, children)
const sibling = () => box('s', 40, 20)

// Row in row: two 150-wide children, so `c` needs 300 of width.
const wide = () => [box('a', 150, 20), box('b', 150, 30)]
const rowParent = (children: FixtureNode[], extra?: WebStyle) => n('p', { flexDirection: 'row', width: 200, height: 100, ...extra }, children)
const rowChild = (extra?: WebStyle, children: FixtureNode[] = wide()) => n('c', { flexDirection: 'row', ...extra }, children)
const rowSibling = () => box('s', 20, 40)

const cases: Fixture[] = [
  // f20-column
  fixture(column, 'shrink-0', colParent([colChild()]), { note: 'Browsers: c is 300 high and overflows p. Finding 20 predicts 200.' }),
  fixture(column, 'shrink-0-sibling-after', colParent([colChild(), sibling()]), { note: 'Browsers: c 300, s at y 300. Finding 20 predicts c 200, s at 200.' }),
  fixture(column, 'shrink-0-sibling-before', colParent([sibling(), colChild()]), { note: 'Is the cap p (200) or the space left after s (180)?' }),
  fixture(column, 'shrink-1', colParent([colChild({ flexShrink: 1 })]), { note: 'Browsers shrink c to 200 (min-height 0 under the reset).' }),
  fixture(column, 'shrink-1-sibling-after', colParent([colChild({ flexShrink: 1 }), sibling()]), { note: 'Browsers shrink c to 180 so s fits at 180.' }),
  fixture(column, 'min-height-250', colParent([colChild({ minHeight: 250 })]), { note: 'Browsers: 300 (content is larger than the min).' }),
  fixture(column, 'min-height-350', colParent([colChild({ minHeight: 350 })]), { note: 'Browsers: 350.' }),
  fixture(column, 'max-height-250', colParent([colChild({ maxHeight: 250 })]), { note: 'Browsers: 250.' }),
  fixture(column, 'margins', colParent([colChild({ marginTop: 10, marginBottom: 15 }), sibling()]), { note: 'Browsers: c at 10, 300 high, s at 325.' }),
  fixture(column, 'padding-on-child', colParent([colChild({ padding: 10 })]), { note: 'Browsers: c is 320 high (border box).' }),
  fixture(column, 'parent-padding', colParent([colChild()], { padding: 20 }), { note: 'p inner height 160. Browsers: c 300.' }),
  fixture(column, 'parent-border', colParent([colChild()], { borderWidth: 5 }), { note: 'p inner height 190. Browsers: c 300.' }),
  fixture(column, 'grow-1', colParent([colChild({ flexGrow: 1 })]), { note: 'Grow does not reduce: browsers 300.' }),
  fixture(column, 'two-auto-children', colParent([n('c', undefined, [box('a', 50, 150), box('b', 60, 150)]), n('d', undefined, [box('e', 50, 150), box('f', 60, 150)])]), {
    note: 'Browsers: c 0..300, d 300..600.',
  }),
  fixture(column, 'nested-two-levels', colParent([n('c', undefined, [n('c2', undefined, tall())]), sibling()]), { note: 'Browsers: c and c2 300, s at 300.' }),
  fixture(column, 'nested-two-levels-inner-shrink-1', colParent([n('c', undefined, [n('c2', { flexShrink: 1 }, tall())])]), {
    note: 'c2 may shrink inside c, but c is auto and content-sized, so browsers give both 300.',
  }),
  fixture(column, 'nested-auto-parent', n('outer', { width: 200, height: 200 }, [n('p', undefined, [colChild(), sibling()])]), {
    note: 'p itself is auto. Browsers: p 320, c 300, s at 300.',
  }),
  fixture(column, 'children-overflow-only-one', colParent([colChild(undefined, [box('a', 50, 250)])]), { note: 'One child 250 high. Browsers: c 250.' }),
  fixture(column, 'align-items-flex-start', colParent([colChild()], { alignItems: 'flex-start' }), { note: 'Cross alignment should not matter on the main axis. Browsers: c 300.' }),
  fixture(column, 'justify-center', colParent([colChild(), sibling()], { justifyContent: 'center' }), {
    note: 'Negative free space with justify center: browsers centre unsafely, c at -60, s at 240.',
  }),
  fixture(column, 'column-reverse-parent', colParent([colChild(), sibling()], { flexDirection: 'column-reverse' }), { note: 'Browsers: s at 180, c at -120, 300 high.' }),
  // f20-row
  fixture(row, 'shrink-0', rowParent([rowChild()]), { note: 'Browsers: c 300 wide. Finding 20 (D5) measured 251 in a similar fixture.' }),
  fixture(row, 'shrink-0-sibling-after', rowParent([rowChild(), rowSibling()]), { note: 'Browsers: c 300, s at x 300.' }),
  fixture(row, 'shrink-0-sibling-before', rowParent([rowSibling(), rowChild()]), { note: 'Is the cap 200 or 180?' }),
  fixture(row, 'shrink-1', rowParent([rowChild({ flexShrink: 1 })]), { note: 'Browsers: 200.' }),
  fixture(row, 'shrink-1-sibling-after', rowParent([rowChild({ flexShrink: 1 }), rowSibling()]), { note: 'Browsers: c 180, s at 180.' }),
  fixture(row, 'min-width-250', rowParent([rowChild({ minWidth: 250 })]), { note: 'Browsers: 300.' }),
  fixture(row, 'min-width-350', rowParent([rowChild({ minWidth: 350 })]), { note: 'Browsers: 350.' }),
  fixture(row, 'margins', rowParent([rowChild({ marginLeft: 10, marginRight: 15 }), rowSibling()]), { note: 'Browsers: c at 10, 300 wide, s at 325.' }),
  fixture(row, 'parent-padding', rowParent([rowChild()], { padding: 20 }), { note: 'p inner width 160. Browsers: c 300.' }),
  fixture(row, 'grow-1', rowParent([rowChild({ flexGrow: 1 })]), { note: 'Browsers: 300.' }),
  fixture(row, 'nested-two-levels', rowParent([n('c', { flexDirection: 'row' }, [n('c2', { flexDirection: 'row' }, wide())]), rowSibling()]), {
    note: 'Browsers: c and c2 300, s at 300.',
  }),
  fixture(row, 'two-auto-children', rowParent([rowChild(), n('d', { flexDirection: 'row' }, [box('e', 150, 20), box('f', 150, 30)])]), { note: 'Browsers: c 0..300, d 300..600.' }),
  // f20-cross: the child's main axis is the parent's cross axis, or the child's cross axis is the parent's main axis.
  fixture(cross, 'row-in-column-stretch', colParent([rowChild()]), { note: "c's width is p's cross axis and stretched: browsers 200, content overflows." }),
  fixture(cross, 'row-in-column-align-start', colParent([rowChild()], { alignItems: 'flex-start' }), {
    note: 'Not stretched: browsers give fit-content, which is 300 here (no-shrink items). Finding 20 predicts 200.',
  }),
  fixture(cross, 'row-in-column-align-self-center', colParent([rowChild({ alignSelf: 'center' })]), { note: 'Browsers: 300 wide, x -50 (unsafe centre).' }),
  fixture(cross, 'row-in-column-tall-children', colParent([rowChild(undefined, [box('a', 50, 300), box('b', 60, 250)]), sibling()]), {
    note: "c's height is its cross axis and p's main axis. Browsers: c 300 high, s at 300.",
  }),
  fixture(cross, 'column-in-row-stretch', rowParent([colChild(undefined, [box('a', 50, 150), box('b', 60, 150)])]), { note: "c's height is p's cross axis, stretched: browsers 100." }),
  fixture(cross, 'column-in-row-align-start', rowParent([colChild(undefined, [box('a', 50, 150), box('b', 60, 150)])], { alignItems: 'flex-start' }), {
    note: 'Not stretched: browsers 300 high. Finding 20 predicts 100.',
  }),
  fixture(cross, 'column-in-row-wide-children', rowParent([colChild(undefined, [box('a', 300, 20), box('b', 250, 30)]), rowSibling()]), {
    note: "c's width is its cross axis and p's main axis. Browsers: c 300 wide, s at 300.",
  }),
  // f20-overflow
  fixture(overflow, 'column-hidden-parent', colParent([colChild(), sibling()], { overflow: 'hidden' }), { note: 'Browsers: c 300, s at 300.' }),
  fixture(overflow, 'row-hidden-parent', rowParent([rowChild(), rowSibling()], { overflow: 'hidden' }), { note: 'Browsers: c 300, s at 300.' }),
  fixture(overflow, 'column-hidden-child', colParent([colChild({ overflow: 'hidden' }), sibling()]), { note: 'Browsers: c 300 (overflow on c does not change its size).' }),
  fixture(overflow, 'column-scroll-parent', colParent([colChild(), sibling()], { overflow: 'scroll' }), {
    note: "Control: NitroUI's binding gives the children of a scroll container a max-content height. Browsers: c 300, s at 300.",
  }),
  fixture(overflow, 'row-scroll-parent', rowParent([rowChild(), rowSibling()], { overflow: 'scroll' }), { note: 'The binding workaround covers height only. Browsers: c 300.' }),
  // f20-root: the fixture root is a child of the 390 by 844 wrapper.
  fixture(root, 'auto-root-1000-content', n('root', undefined, [box('a', 100, 600), box('b', 100, 400)]), {
    note: "The reviewer's case: browsers 1000 high. Finding 20 predicts 844.",
  }),
  fixture(root, 'auto-root-1000-content-fixed-height-root', n('root', { height: 300 }, [colChild(undefined, [box('a', 100, 600), box('b', 100, 400)])]), {
    note: 'Only child of a fixed-height root. Browsers: c 1000.',
  }),
]

export default cases
