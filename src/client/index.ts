import { mountFrame, mountTree } from 'acorn-plugin-sdk'
import { solidTree } from 'acorn-plugin-sdk/remote'
import { mountOverlay } from './overlay'
import { SessionCostBadge } from './SessionCostBadge'
import styles from './styles.css?inline'

// One bundle draws both halves. The badge is a tree, run in a worker with no DOM. The breakdown is an
// overlay frame, an iframe with a document. So the document decides which this is.
if (typeof document === 'undefined') mountTree({ sessionCost: solidTree(SessionCostBadge) })
else mountFrame({ styles }, (bridge, root) => void mountOverlay(bridge, root))
