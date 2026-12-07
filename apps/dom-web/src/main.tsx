import { createRoot } from 'react-dom/client'
// The same source the native example renders (apps/example/src/dom). The web app has no other styling: the reset is part of nitro-strict-dom.
import { Example } from '../../example/src/dom/Example'

createRoot(document.getElementById('root')!).render(<Example />)
