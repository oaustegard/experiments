// Momentum and energy through the pack, with the cloth switched off.
const SITE = process.env.SITE ?? new URL("../../../oaustegard.github.io", import.meta.url).pathname;
const E = await import(`${SITE}/fun-and-games/snooker-break/engine.js`);
const K=s=>{let e=0,px=0,py=0;for(let i=0;i<E.N;i++){e+=.5*E.M*(s.vx[i]**2+s.vy[i]**2)+.2*E.M*E.R**2*(s.wx[i]**2+s.wy[i]**2+s.wz[i]**2);px+=E.M*s.vx[i];py+=E.M*s.vy[i];}return [e,px,py];};
for(const [name,P] of [["no friction, elastic",{...E.PHYS,muS:1e-9,aRoll:1e-9,aSpin:0,eBB:0.999999,muBB:0}],["ball friction, e=.89",{...E.PHYS,muS:1e-9,aRoll:1e-9,aSpin:0}]]){
 for(const red of [11,7,1]){const [rx,ry]=E.rackHome(red);const y0=E.W/2-.15,dx=rx-E.BAULK,dy=ry-y0,q=Math.hypot(dx,dy);
 const s=E.setup({y0,aim:Math.atan2(dy,dx)-Math.asin(.7*E.D/q),v:3.2,side:.3,vert:.1},{seed:5});const a=K(s);
 let b; // stop just before any cushion: tMax when the white has gone 0.2 s past first contact
 const o=E.simulate(s,P,{tMax:.72});b=K(s);console.log(name,"red",red,"pairs",o.pairs,"cushions",o.cushions,"energy ratio",(b[0]/a[0]).toFixed(5),"momentum drift",(Math.hypot(b[1]-a[1],b[2]-a[2])/Math.hypot(a[1],a[2])).toExponential(1));}}
