import { createRoot } from 'react-dom/client'
// The same sources the native example can render (apps/example/src/dom). The web app has no other styling: the reset is part of nitro-strict-dom.
import { Example } from '../../example/src/dom/Example'
import { Phase1Example } from '../../example/src/dom/Phase1Example'

createRoot(document.getElementById('root')!).render(
  <>
    <Phase1Example />
    <Example />
  </>,
)
