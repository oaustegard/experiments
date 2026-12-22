// Which aiming error gives professionals' long-pot rate?
const SITE = process.env.SITE ?? new URL("../../../oaustegard.github.io", import.meta.url).pathname;
const E = await import(`${SITE}/fun-and-games/snooker-break/engine.js`); const J = await import(`${SITE}/fun-and-games/snooker-break/judge.js`);
let z=12345; const R=()=>{z=(z*1103515245+12345)&0x7fffffff;return z/0x7fffffff;};
const pos=[]; while(pos.length<4000){const s=E.newTable?E.setup({y0:.9,aim:0,v:1,side:0,vert:0},{seed:1,gap:0}):null; for(let i=1;i<s.st.length;i++)s.st[i]=E.GONE; s.st[1]=0; s.x[0]=.05+R()*.75; s.y[0]=.05+R()*(E.W-.1); s.x[1]=1.9+R()*1.5; s.y[1]=.06+R()*(E.W-.12); pos.push(s);}
for(const sd of [.00025,.0004,.0005,.0006,.00075,.001,.0015]){ const p=pos.map(s=>{const o=J.potOptions(s,sd)[0];return o&&o.d>E.L/2?o.p:null;}).filter(v=>v!==null), m=a=>a.reduce((x,y)=>x+y,0)/a.length; const line=[0,.3,.4,.5].map(t=>{const q=p.filter(v=>v>=t);return `${t}: ${(100*m(q)).toFixed(0)}% of ${(100*q.length/p.length).toFixed(0)}%`});
 console.log((sd*1000).toFixed(2)+" mrad",(sd*180/Math.PI).toFixed(3)+"°","mean success if tried above", line.join(" | ")); }
