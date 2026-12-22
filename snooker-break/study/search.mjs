// Cross-entropy search for the best break with a given first red. node search.mjs <red> <rounds> <tag> <seed> <error multiple>
import {run,stop,PRO,aimAt,summary} from "./pool.mjs";
import fs from "node:fs";
const SITE = process.env.SITE ?? new URL("../../../oaustegard.github.io", import.meta.url).pathname;
const E = await import(`${SITE}/fun-and-games/snooker-break/engine.js`); 
const mult=+(process.argv[6]||1), SK={aim:PRO.aim*mult,speed:PRO.speed*mult,tip:PRO.tip*mult}; const red=+process.argv[2], G=+(process.argv[3]||14), C=64, K=10, tag=process.argv[4]||"";
const lo=[-.235,.2,2.2,-.5,-.5], hi=[.235,.99,4.6,.5,.5];
let s0=+(process.argv[5]||1);
const R=()=>{s0=(s0*1103515245+12345)&0x7fffffff;return s0/0x7fffffff;}, N=()=>Math.sqrt(-2*Math.log(R()+1e-9))*Math.cos(6.28318*R());
const mk=p=>({y0:E.W/2+E.placeWhite(p[0]),aim:aimAt(E.BAULK,E.W/2+E.placeWhite(p[0]),red,p[1]),v:p[2],side:p[3],vert:p[4]});
let mu=null,sd,elite=[];
for(let g=0;g<G;g++){
  const pop=Array.from({length:g?C:C*10},()=>lo.map((l,k)=>g?Math.min(hi[k],Math.max(l,mu[k]+sd[k]*N())):l+(hi[k]-l)*R()));
  if(g) for(const e of elite.slice(0,4)) pop.push(e.p);
  const jobs=[]; pop.forEach((p,i)=>{for(let k=0;k<K;k++)jobs.push({shot:mk(p),skill:SK,seed:1000*g+k+1});});
  const rs=await run(jobs,10); const sc=pop.map((p,i)=>{const q=rs.slice(i*K,i*K+K);return {p,c:q.reduce((a,r)=>a+(r.foul||r.first!==red||r.x>E.BAULK?1:r.p),0)/K};}).sort((a,b)=>a.c-b.c);
  if(g)elite=sc.slice(0,10);else{const b=sc[0].p,ds=a=>a.p.reduce((t,v,k)=>t+((v-b[k])/[.27,.15,1.2,.5,.5][k])**2,0);elite=sc.slice(0,80).sort((a,z)=>ds(a)-ds(z)).slice(0,20).sort((a,z)=>a.c-z.c);} const m=lo.map((_,k)=>elite.reduce((a,e)=>a+e.p[k],0)/elite.length), d=lo.map((_,k)=>Math.sqrt(elite.reduce((a,e)=>a+(e.p[k]-m[k])**2,0)/elite.length)+.004*(hi[k]-lo[k]));
  mu=m; sd=g?d.map((x,k)=>.7*x+.3*sd[k]):d;
}
const cand=[mu,...elite.slice(0,5).map(e=>e.p)]; let best;
for(const p of cand){const rs=await run(Array.from({length:300},(_,k)=>({shot:mk(p),skill:SK,seed:500000+k})));const q=summary(rs);if(!best||q.fail<best.q.fail)best={p,q};}
const rs=await run(Array.from({length:1500},(_,k)=>({shot:mk(best.p),skill:SK,seed:900000+k}))); 
console.log(tag,"x"+mult,"red",red,"y0",best.p[0].toFixed(3),"off",best.p[1].toFixed(3),"v",best.p[2].toFixed(2),"side",best.p[3].toFixed(2),"vert",best.p[4].toFixed(2),JSON.stringify(summary(rs),(k,v)=>typeof v=="number"?+v.toFixed(3):v));
fs.appendFileSync("results/search.jsonl",JSON.stringify({red,tag,mult,seed:process.argv[5]||1,p:best.p,shot:mk(best.p),s:summary(rs)})+"\n"); stop();
