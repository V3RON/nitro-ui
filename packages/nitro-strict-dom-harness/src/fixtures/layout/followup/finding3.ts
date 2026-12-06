import { box, fixture, n } from '../helpers'

// Follow-up group v2-finding-3: what the justify-content fallback does for a single item, an exact fit and two overflowing items.
// Round one covered three 100-wide items in 270 only. Each fixture here varies one thing from that.
const g = 'v2-finding-3'
const values = ['space-between', 'space-around', 'space-evenly'] as const

export default [
  ...values.map((value) =>
    fixture(g, `single-item-positive-free-space-${value}`, n('root', { flexDirection: 'row', justifyContent: value, width: 317, height: 50 }, [box('a', 100, 30)]), {
      note: 'One item, positive free space: CSS space-between starts, space-around and space-evenly centre.',
    }),
  ),
  ...values.map((value) =>
    fixture(g, `two-items-exact-fit-${value}`, n('root', { flexDirection: 'row', justifyContent: value, width: 317, height: 50 }, [box('a', 150, 30), box('b', 167, 30)]), {
      note: 'Free space is exactly zero.',
    }),
  ),
  ...values.map((value) =>
    fixture(g, `two-items-overflow-${value}`, n('root', { flexDirection: 'row', justifyContent: value, width: 251, height: 50 }, [box('a', 150, 30), box('b', 150, 30)])),
  ),
  ...values.map((value) =>
    fixture(g, `two-items-overflow-gap-7-${value}`, n('root', { flexDirection: 'row', justifyContent: value, gap: 7, width: 251, height: 50 }, [box('a', 150, 30), box('b', 150, 30)])),
  ),
  ...values.map((value) =>
    fixture(g, `column-three-items-overflow-gap-7-${value}`, n('root', { justifyContent: value, gap: 7, width: 50, height: 251 }, [box('a', 30, 100), box('b', 30, 100), box('c', 30, 100)])),
  ),
  fixture(g, 'center-overflow-two-items-gap-7', n('root', { flexDirection: 'row', justifyContent: 'center', gap: 7, width: 251, height: 50 }, [box('a', 150, 30), box('b', 150, 30)]), {
    note: 'Control: centre with overflow is unsafe in CSS and the engine alike.',
  }),
]
