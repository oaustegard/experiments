// Replay every shot that search.mjs found on the same fresh seeds at three error levels.
import {run,stop,PRO,summary} from "./pool.mjs";
import fs from "node:fs";
const rows=fs.readFileSync("results/search.jsonl","utf8").trim().split("\n").map(JSON.parse), n=+(process.argv[2]||600);
const jobs=[]; for(const r of rows)for(const m of [1,2,4])for(let k=0;k<n;k++)jobs.push({shot:r.shot,skill:{aim:PRO.aim*m,speed:PRO.speed*m,tip:PRO.tip*m},seed:7e6+k});
const rs=await run(jobs,20); let i=0; const out=rows.map(r=>{const s=[1,2,4].map(()=>summary(rs.slice(i,i+=n)));return{red:r.red,p:r.p,shot:r.shot,from:r.mult+"/"+r.seed,s};});
out.sort((a,b)=>a.red-b.red||a.s[0].fail-b.s[0].fail);
for(const o of out)console.log("red",o.red,o.from.padEnd(5),o.p.map(v=>v.toFixed(3).padStart(6)).join(" "),"| fail",o.s.map(q=>q.fail.toFixed(3)).join(" "),"| pot",o.s.map(q=>q.pot.toFixed(3)).join(" "),"| >25%",o.s.map(q=>q.on25.toFixed(2)).join(" "),"| loose",o.s[0].loose.toFixed(1));
fs.writeFileSync("results/rescored.json",JSON.stringify(out)); stop();
