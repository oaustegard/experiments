// The study behind the page: node study.mjs main|levels [end,third]
import {run,stop,PRO,aimAt,summary} from "./pool.mjs";
import fs from "node:fs";
const SITE = process.env.SITE ?? new URL("../../../oaustegard.github.io", import.meta.url).pathname;
const E = await import(`${SITE}/fun-and-games/snooker-break/engine.js`); 
const S=JSON.parse(fs.readFileSync("results/shots.json")), part=process.argv[2]; const mk=(red,p)=>({y0:E.W/2+E.placeWhite(p[0]),aim:aimAt(E.BAULK,E.W/2+E.placeWhite(p[0]),red,p[1]),v:p[2],side:p[3],vert:p[4]});
const go=async(k,m,n,seed)=>{let rs=[];for(let a=0;a<n;a+=5000)rs=rs.concat(await run(Array.from({length:Math.min(5000,n-a)},(_,i)=>({shot:mk(S[k].red,S[k].p),skill:m?{aim:PRO.aim*m,speed:PRO.speed*m,tip:PRO.tip*m}:undefined,seed:seed+a+i})),50));const s=summary(rs),legal=rs.filter(r=>!r.foul);return {...s,potLegal:legal.reduce((a,r)=>a+r.p,0)/legal.length};};
for(const k of (process.argv[3]??"end,third").split(","))for(const m of part==="main"?[1]:[0,.5,2,3,4]){const r=await go(k,m,part==="main"?100000:20000,2e7);console.log(k,m,JSON.stringify(r,(a,v)=>typeof v=="number"?+v.toFixed(4):v));fs.appendFileSync("results/study.jsonl",JSON.stringify({k,m,...r})+"\n");}
stop();
