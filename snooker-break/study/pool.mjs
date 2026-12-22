// A pool of worker threads that play breaks with the page's own engine: run(jobs) -> results, summary(results) -> rates.
// SITE is a checkout of oaustegard/oaustegard.github.io; by default the one next to this repository.
import { Worker, isMainThread, parentPort } from "node:worker_threads";
const SITE = process.env.SITE ?? new URL("../../../oaustegard.github.io", import.meta.url).pathname;
const E = await import(`${SITE}/fun-and-games/snooker-break/engine.js`);
const J = await import(`${SITE}/fun-and-games/snooker-break/judge.js`);
export function one(j){ const P={...E.PHYS,...(j.phys||{})}; const s=E.setup(E.perturb(j.shot,j.skill,j.seed),{seed:j.seed,gap:j.gap}); const o=E.simulate(s,P); const q=J.judge(s,o,j.opp??PRO.aim);
 return {foul:q.foul,p:q.best,loose:q.loose,x:s.x[0],y:s.y[0],first:o.first,white:s.st[0]===E.GONE,hits:o.whiteHits,opt:q.options[0]?[q.options[0].red,q.options[0].pocket,q.options[0].cut,q.options[0].d,q.options[0].run]:null,n:q.options.length,it:o.iterations,wc:o.whiteCushions,pot:o.potted,t:o.t, reds:j.reds?Array.from({length:15},(_,i)=>[s.x[i+1],s.y[i+1]]):undefined}; }
export const PRO={aim:0.0005,speed:0.05,tip:0.04};
if(!isMainThread&&parentPort){ parentPort.on("message",({id,jobs})=>parentPort.postMessage({id,res:jobs.map(one)})); }
let ws;
export async function run(jobs,chunk=25){ ws??=Array.from({length:+(process.env.WK||4)},()=>new Worker(new URL(import.meta.url)));
 return new Promise(ok=>{const out=new Array(jobs.length);let next=0,done=0;const give=w=>{if(next>=jobs.length)return;const id=next;next+=chunk;w.postMessage({id,jobs:jobs.slice(id,id+chunk)});};
 for(const w of ws){w.removeAllListeners("message");w.on("message",({id,res})=>{res.forEach((r,i)=>out[id+i]=r);done+=res.length;if(done>=jobs.length)ok(out);else give(w);});give(w);give(w);}
 if(!jobs.length)ok(out);});}
export const stop=()=>ws?.forEach(w=>w.terminate());
export function aimAt(x0,y0,i,off){const [rx,ry]=E.rackHome(i);const dx=rx-x0,dy=ry-y0,d=Math.hypot(dx,dy);return Math.atan2(dy,dx)-Math.asin(off*E.D/d);}
export const mean=a=>a.reduce((x,y)=>x+y,0)/a.length;
export function summary(rs){const n=rs.length;return {n,foul:mean(rs.map(r=>+r.foul)),inoff:mean(rs.map(r=>+r.white)),pot:mean(rs.map(r=>r.foul?0:r.p)),risk:mean(rs.map(r=>r.foul?1:r.p)),fail:mean(rs.map(r=>r.foul||r.x>E.BAULK?1:r.p)),short:mean(rs.map(r=>+(!r.foul&&r.x>E.BAULK))),on25:mean(rs.map(r=>+(!r.foul&&r.p>.25))),on50:mean(rs.map(r=>+(!r.foul&&r.p>.5))),loose:mean(rs.map(r=>r.loose)),blue:mean(rs.map(r=>+!!(r.hits&(1<<19)))),baulk:mean(rs.map(r=>+(r.x<.35)))};}
