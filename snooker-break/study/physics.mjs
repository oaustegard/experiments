// The engine against published measurements: cushion rebound, five oblique shots, and the contact force on its own.
const SITE = process.env.SITE ?? new URL("../../../oaustegard.github.io", import.meta.url).pathname;
const E = await import(`${SITE}/fun-and-games/snooker-break/engine.js`);
const P={...E.PHYS};
const single=(set)=>{const s=E.newTable(); for(let i=0;i<E.N;i++){s.st[i]=E.GONE;} set(s); return s;};
// 1. perpendicular rolling rebound vs AJP 2009 polynomial
console.log("rebound: v_in, measured fit, model(48), model(2000)");
for(const v of [0.5,1,1.5,2,2.5,3,3.5]){
  const f=(n)=>{const s=single(s=>{s.st[0]=E.ROLL;s.x[0]=1;s.y[0]=E.R;s.vy[0]=-v;s.wx[0]=v/E.R;}); E.cushion(s,0,0,-1,P,n); return Math.hypot(s.vx[0],s.vy[0]);};
  console.log(v,(-0.0877*v*v+1.131*v-0.0953).toFixed(3),f(48).toFixed(4),f(4000).toFixed(4));
}
// 2. five oblique shots
const meas=[[1.539,33.83,.816,.836,35.96,33.83],[1.032,26.36,.52,.629,33.2,26.36],[1.364,40.52,.925,.7,30.5,40.51],[1.731,46.5,1.275,.787,27.97,46.5],[.942,18.05,.365,.581,29.86,18.05]];
const pap=[[.914,.831,31.93,32.2],[.52,.599,32.45,25.07],[.917,.676,29.91,38.62],[1.278,.780,27.32,44.38],[.383,.579,29.47,17.15]];
console.log("oblique shots: cue vS, obj vS, cue angle, obj angle  measured | paper | here | here via contact force");
for(let q=0;q<5;q++){const [v,th,...m]=meas[q]; const a=th*Math.PI/180;
  const run=(dem)=>{const s=single(s=>{s.st[0]=E.ROLL;s.st[1]=E.REST;s.x[1]=1.5;s.y[1]=.9;s.x[0]=1.5-E.D*Math.cos(a);s.y[0]=.9-E.D*Math.sin(a);s.vx[0]=v;s.wy[0]=v/E.R;
    if(dem){s.x[0]+=1e-9; s.st[2]=E.REST; s.x[2]=1.5+E.D*Math.cos(a+Math.PI/2)*1.0002; s.y[2]=.9+E.D*Math.sin(a+Math.PI/2)*1.0002; }});
    // stop once both roll
    let res=null; const rec={frame(s){ if(!res&&s.st[0]===E.ROLL&&s.st[1]===E.ROLL&&s.t>1e-3) res=[Math.hypot(s.vx[0],s.vy[0]),Math.hypot(s.vx[1],s.vy[1]),Math.atan2(s.vy[0],s.vx[0])*-180/Math.PI,Math.atan2(s.vy[1],s.vx[1])*180/Math.PI];}};
    E.simulate(s,P,{record:rec,tMax:3}); return res;};
  const F=r=>r?r.map(x=>x.toFixed(3)).join(" "):"-";
  console.log(v,th,"|",F(m),"|",F(pap[q]),"|",F(run(0)),"|",F(run(1)));
}
// 3. contact force restitution and duration
for(const v of [.05,.3,1,3]){ const s=single(s=>{s.st[0]=E.SLIDE;s.st[1]=E.REST;s.x[1]=1.5;s.y[1]=.9;s.x[0]=1.5-E.D;s.y[0]=.9;s.vx[0]=v; s.st[2]=E.REST;s.x[2]=1.5-E.D*1.0001;s.y[2]=.9+E.D;});
 let n=0; let vr; const rec={frame(s,c){if(c){n++; vr=s.vx[1]-s.vx[0];}}}; E.simulate(s,P,{record:rec,tMax:0.003}); console.log("v",v,"e",(vr/v).toFixed(4),"contact us",(n*P.dtC*1e6).toFixed(0));}
