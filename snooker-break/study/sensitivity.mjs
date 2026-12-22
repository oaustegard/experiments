// How much the comparison depends on each constant and assumption.
import {run,stop,PRO,aimAt,summary} from "./pool.mjs";
import fs from "node:fs";
const SITE = process.env.SITE ?? new URL("../../../oaustegard.github.io", import.meta.url).pathname;
const E = await import(`${SITE}/fun-and-games/snooker-break/engine.js`); 
const S=JSON.parse(fs.readFileSync("results/shots.json")), mk=(red,p)=>({y0:E.W/2+E.placeWhite(p[0]),aim:aimAt(E.BAULK,E.W/2+E.placeWhite(p[0]),red,p[1]),v:p[2],side:p[3],vert:p[4]});
const C=[["as published",{}],["cloth friction 0.178",{phys:{muS:.178}}],["cloth friction 0.245",{phys:{muS:.245}}],["cushion restitution 0.93",{phys:{eC:.93}}],["cushion friction 0.10",{phys:{muC:.10}}],["cushion friction 0.18",{phys:{muC:.18}}],["ball restitution 0.94",{phys:{eBB:.94}}],["ball friction 0.03",{phys:{muBB:.03}}],["rack gaps 0.02 mm",{gap:2e-5}],["rack gaps 0.2 mm",{gap:2e-4}],["opponent twice the error",{opp:.001}],["opponent half the error",{opp:.00025}]];
const n=1500,jobs=[];for(const k in S)for(const [,c] of C)for(let i=0;i<n;i++)jobs.push({shot:mk(S[k].red,S[k].p),skill:PRO,seed:4e7+i,...c});const rs=await run(jobs,25);let i=0;const out={};
for(const k in S)for(const [name] of C){const r=rs.slice(i,i+=n),q=summary(r),l=r.filter(x=>!x.foul);(out[name]??={})[k]={pot:+(l.reduce((a,x)=>a+x.p,0)/l.length).toFixed(4),wrong:+q.fail.toFixed(4),short:+q.short.toFixed(4)};}
for(const n in out)console.log(n.padEnd(26),"end pot",(100*out[n].end.pot).toFixed(1).padStart(5),"wrong",(100*out[n].end.wrong).toFixed(1).padStart(5),"| third pot",(100*out[n].third.pot).toFixed(1).padStart(5),"wrong",(100*out[n].third.wrong).toFixed(1).padStart(5));fs.writeFileSync("results/sensitivity.json",JSON.stringify(out,null,1));stop();
