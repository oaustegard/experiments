// Tighten the best shots of search.mjs for a professional's error and twice that.
import {run,stop,PRO,aimAt,summary} from "./pool.mjs";
import fs from "node:fs";
const SITE = process.env.SITE ?? new URL("../../../oaustegard.github.io", import.meta.url).pathname;
const E = await import(`${SITE}/fun-and-games/snooker-break/engine.js`); 
const lo=[-.235,.2,2.2,-.5,-.5], hi=[.235,.99,4.6,.5,.5], W0=[.05,.05,.35,.12,.2], M=[1,2], K=14, C=48, G=11;
const mk=(red,p)=>({y0:E.W/2+E.placeWhite(p[0]),aim:aimAt(E.BAULK,E.W/2+E.placeWhite(p[0]),red,p[1]),v:p[2],side:p[3],vert:p[4]}), SK=m=>({aim:PRO.aim*m,speed:PRO.speed*m,tip:PRO.tip*m});
let z=77;const R=()=>{z=(z*1103515245+12345)&0x7fffffff;return z/0x7fffffff;},N=()=>Math.sqrt(-2*Math.log(R()+1e-9))*Math.cos(6.28318*R());
const rows=JSON.parse(fs.readFileSync("results/rescored.json")), starts=[4,11].flatMap(r=>rows.filter(o=>o.red===r).sort((a,b)=>a.s[0].fail+a.s[1].fail-b.s[0].fail-b.s[1].fail).slice(0,r===4?4:3)).concat(JSON.parse(process.argv[2]||"[]"));
for(const st of starts){ let mu=st.p, sd=W0, el=[];
 for(let g=0;g<G;g++){ const pop=[mu,...el.slice(0,4).map(e=>e.p),...Array.from({length:C},()=>lo.map((l,k)=>Math.min(hi[k],Math.max(l,mu[k]+sd[k]*N()))))]; const jobs=[]; for(const p of pop)for(const m of M)for(let k=0;k<K;k++)jobs.push({shot:mk(st.red,p),skill:SK(m),seed:1000*g+k+1});
  const rs=await run(jobs,14), n=K*M.length; el=pop.map((p,i)=>({p,c:rs.slice(i*n,i*n+n).reduce((a,r)=>a+(r.foul||r.first!==st.red||r.x>E.BAULK?1:r.p),0)/n})).sort((a,b)=>a.c-b.c).slice(0,10);
  const m=lo.map((_,k)=>el.reduce((a,e)=>a+e.p[k],0)/10); sd=lo.map((_,k)=>.65*(Math.sqrt(el.reduce((a,e)=>a+(e.p[k]-m[k])**2,0)/10)+.004*(hi[k]-lo[k]))+.35*sd[k]); mu=m; }
 let best=null; for(const p of [st.p,mu,...el.slice(0,3).map(e=>e.p)]){ const s=[]; for(const m of M)s.push(summary(await run(Array.from({length:1200},(_,k)=>({shot:mk(st.red,p),skill:SK(m),seed:8e6+k})),20))); const c=(s[0].fail+s[1].fail)/2; if(!best||c<best.c)best={p,c,s}; }
 console.log("red",st.red,best.p.map(v=>v.toFixed(3)).join(" "),"fail",best.s.map(q=>q.fail.toFixed(3)).join(" "),"pot",best.s.map(q=>q.pot.toFixed(3)).join(" "),"short",best.s.map(q=>q.short.toFixed(3)).join(" "),"foul",best.s.map(q=>q.foul.toFixed(3)).join(" "),"loose",best.s[0].loose.toFixed(2)); fs.appendFileSync("results/refined.jsonl",JSON.stringify({red:st.red,...best})+"\n"); }
stop();
