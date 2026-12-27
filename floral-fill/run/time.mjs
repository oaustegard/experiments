import { mask } from './shapes.mjs'; import { plant } from '../web/worker.js';
const { m, w, h } = mask('disc', 760), go = () => plant({ mask: m, w, h, r: 19, seed: 5, flowers: .055, root: [w / 2, h] }); go(); const t = performance.now(); for (let i = 0; i < 4; i++) go(); console.log('ms each', ((performance.now() - t) / 4).toFixed(0), JSON.stringify(go().stats));
