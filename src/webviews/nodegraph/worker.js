/**
 * Arranges graphs away from the page's thread, which stays free meanwhile: `layout.js` starts it, and
 * esbuild bundles it into the page as text (`scripts/workerTextPlugin.cjs`).
 */
import { arrangeNew, arrangeWhole } from './arrange';

self.addEventListener('message', ({ data: { whole, graph, options } }) => {
    self.postMessage(whole ? arrangeWhole(graph, options) : arrangeNew(graph, options));
});
