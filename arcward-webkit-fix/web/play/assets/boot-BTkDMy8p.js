;(()=>{const G=globalThis;if(G.__awfix)return;G.__awfix=1;
const IID=Math.random().toString(36).slice(2,6);
let bc=null;try{bc=new BroadcastChannel("awfix")}catch(e){}
const CTX=(typeof document==="undefined"?"worker:"+(G.name||"?"):"page")+"#"+IID;
const send=o=>{try{o.ctx=CTX;bc&&bc.postMessage(o)}catch(e){}};G.__awNote=msg=>send({k:"note",msg});
// Sound: the AudioContext's state, resume() and each worklet module, for the badge and the log.
// iOS plays Web Audio only when the ring/silent switch is on ring, unless the page asks for the
// "playback" audio session. The game resumes its audio on pointerdown, which WebKit on iOS does
// not count as a gesture that may start sound, so a touchend or click resumes any context still
// suspended.
if(typeof document!=="undefined"&&typeof AudioContext!=="undefined"){
let na=0;const au=(msg,x)=>{if(++na<=80)send(Object.assign({k:"audio",msg},x||{}))};
try{const s=navigator.audioSession;if(!s)au("navigator.audioSession absent");else{const t0=s.type;try{s.type="playback"}catch(e){}au("audio session type "+t0+" -> "+s.type)}}catch(e){au("audio session error "+e)}
const A=G.AudioContext;let nc=0;const ctxs=[];
const site=()=>{try{const f=[];for(const l of (new Error().stack||"").split("\n")){const m=l.match(/assets\/([^:?#)]+)/);if(m&&!/^rolldown-runtime/.test(m[1])&&f[f.length-1]!==m[1])f.push(m[1])}return f.length?" by "+f.slice(0,3).join(" < "):""}catch(e){return""}};
G.AudioContext=function(...args){const c=new A(...args),id="ac"+(++nc);c.__awId=id;ctxs.push(c);au(id+" created, "+c.state+", "+c.sampleRate+" Hz"+site(),{state:c.state});
c.addEventListener("statechange",()=>au(id+" "+c.state,{state:c.state}));
const r=c.resume.bind(c);c.__awResume=r;let nr=0;c.resume=()=>{c.__awWant=true;if(++nr<=3)au(id+" resume() called"+(G.event?" in "+G.event.type:"")+", "+c.state);return r().then(v=>{au(id+" resume() ok, "+c.state,{state:c.state});return v},e=>{au(id+" resume() failed: "+e,{state:c.state});throw e})};
try{const w=c.audioWorklet,am=w.addModule.bind(w);w.addModule=(u,o)=>am(u,o).then(v=>{au("worklet loaded "+String(u).split("/").pop(),{wok:1});return v},e=>{au("worklet failed "+String(u).split("/").pop()+": "+(e&&e.message||e),{wfail:1});throw e})}catch(e){}
return c};G.AudioContext.prototype=A.prototype;try{Object.setPrototypeOf(G.AudioContext,A)}catch(e){}
if(G.webkitAudioContext===A)G.webkitAudioContext=G.AudioContext;
const sp=A.prototype.suspend;A.prototype.suspend=function(...a){this.__awWant=false;return sp.apply(this,a)};
const unlock=e=>{for(const c of ctxs)if(c.state==="suspended"&&c.__awWant!==false){if((c.__awUn=(c.__awUn||0)+1)<=3)au(c.__awId+" resumed on "+e.type);c.__awResume().catch(()=>{})}};
addEventListener("touchend",unlock,{capture:true,passive:true});addEventListener("click",unlock,{capture:true,passive:true});
// Which on-screen controls a touch reaches, for checking the movement buttons from the log.
let ni=0;addEventListener("pointerdown",e=>{const t=e.target&&e.target.closest&&e.target.closest("button,[role=button],a");if(!t||++ni>60)return;send({k:"input",msg:"press "+((t.getAttribute("aria-label")||t.textContent||t.className||t.tagName)+"").trim().slice(0,40)})},{capture:true,passive:true});
}
if(typeof GPUDevice!=="undefined"){
// Shader and pipeline results for the badge.
const P=GPUDevice.prototype;const sm=P.createShaderModule;
P.createShaderModule=function(d){const m=sm.call(this,d);try{m.getCompilationInfo().then(ci=>{const e=ci.messages.filter(x=>x.type==="error");send({k:"shader",label:d&&d.label,ok:!e.length,err:e.map(x=>"L"+x.lineNum+": "+x.message).join("; ")})},()=>{})}catch(e){}return m};
for(const n of["createComputePipelineAsync","createRenderPipelineAsync"]){const f=P[n];if(f)P[n]=function(d){return f.call(this,d).then(p=>{send({k:"pipe",label:d&&d.label,ok:true});return p},e=>{send({k:"pipe",label:d&&d.label,ok:false,err:String(e&&e.message||e)});throw e})}}
// What each texture, view, query set and encoder is, so a failed encoder can be named.
const info=new WeakMap(),encDev=new WeakMap(),encPasses=new WeakMap();
const ct=P.createTexture;P.createTexture=function(d){const t=ct.call(this,d);try{const s=d.size,w=Array.isArray(s)?s.join("x"):s&&[s.width,s.height,s.depthOrArrayLayers].filter(x=>x!=null).join("x");info.set(t,(d.label||"?")+" "+d.format+" "+w+(d.sampleCount>1?" x"+d.sampleCount+"ms":"")+" u"+d.usage)}catch(e){}return t};
const ctxN=new WeakMap();let cN=0;const ctxDev=new WeakMap();
if(typeof GPUCanvasContext!=="undefined"){const C=GPUCanvasContext.prototype;const gc=C.getCurrentTexture;C.getCurrentTexture=function(){const t=gc.call(this);try{info.set(t,"canvas "+t.format+" "+t.width+"x"+t.height+" ctx"+(ctxN.get(this)||"?")+" configured on "+(ctxDev.get(this)||"?"))}catch(e){}return t};
const cf=C.configure;C.configure=function(c){try{let n=ctxN.get(this);if(!n)ctxN.set(this,n=++cN);const dv=did(c&&c.device);const prev=ctxDev.get(this);ctxDev.set(this,dv);const cv=this.canvas;send({k:"configure",canvasCtx:"ctx"+n,device:dv,previousDevice:prev||null,format:c&&c.format,size:cv?cv.width+"x"+cv.height:"?"})}catch(e){}return cf.call(this,c)}}
const cv=GPUTexture.prototype.createView;GPUTexture.prototype.createView=function(d){const v=cv.call(this,d);try{vfmt.set(v,(d&&d.format)||this.format);info.set(v,(d&&d.label?d.label+" of ":"view of ")+(info.get(this)||(this.label||"?")+" "+this.format))}catch(e){}return v};
const cq=P.createQuerySet;P.createQuerySet=function(d){const q=cq.call(this,d);try{info.set(q,(d.label||"?")+" "+d.type+" n"+d.count)}catch(e){}return q};
let devN=0;const devId=new WeakMap();const did=d=>{if(!d)return"?";let i=devId.get(d);if(!i)devId.set(d,i="dev"+(++devN));return i};
const ce=P.createCommandEncoder;P.createCommandEncoder=function(d){const e=ce.call(this,d);try{encDev.set(e,this);encPasses.set(e,[])}catch(x){}return e};
const E=GPUCommandEncoder.prototype;const nm=o=>o?info.get(o)||(o.label||"unlabelled"):null;
const vfmt=new WeakMap();const rbp=E.beginRenderPass;
const pass=(kind,d)=>{const o={kind,label:d&&d.label};try{if(d&&d.colorAttachments)o.color=[...d.colorAttachments].map(a=>a&&(nm(a.view)+(a.resolveTarget?" -> "+nm(a.resolveTarget):"")));if(d&&d.depthStencilAttachment)o.depth=nm(d.depthStencilAttachment.view);if(d&&d.timestampWrites)o.ts=nm(d.timestampWrites.querySet)+" "+d.timestampWrites.beginningOfPassWriteIndex+"/"+d.timestampWrites.endOfPassWriteIndex}catch(e){}return o};
const encViews=new WeakMap();
for(const n of["beginRenderPass","beginComputePass"]){const f=E[n];E[n]=function(d){try{const l=encPasses.get(this);if(l&&l.length<40)l.push(pass(n==="beginRenderPass"?"render":"compute",d));
if(n==="beginRenderPass"&&d&&viewProbes>0){let vs=encViews.get(this);if(!vs)encViews.set(this,vs=new Set());for(const a of(d.colorAttachments?[...d.colorAttachments]:[]))if(a&&a.view)vs.add(a.view);if(d.depthStencilAttachment&&d.depthStencilAttachment.view)vs.add(d.depthStencilAttachment.view)}}catch(e){}return f.call(this,d)}}
// For the first 20 encoders with render passes, draw into each attachment view on its own
// (never submitted) and report which views WebKit rejects.
let viewProbes=20;
function probeViews(dev,enc){const vs=encViews.get(enc);if(!vs||!vs.size||viewProbes<=0)return null;viewProbes--;const out=[];
for(const v of vs){const fmt=String(vfmt.get(v)||"");const depth=/depth|stencil/.test(fmt);dev.pushErrorScope("validation");
try{const e=ce.call(dev);const da={view:v};if(/depth/.test(fmt)){da.depthLoadOp="load";da.depthStoreOp="store"}if(/stencil/.test(fmt)){da.stencilLoadOp="load";da.stencilStoreOp="store"}
const p=rbp.call(e,depth?{colorAttachments:[],depthStencilAttachment:da}:{colorAttachments:[{view:v,loadOp:"load",storeOp:"store"}]});p.end();fin.call(e)}catch(x){}
out.push(dev.popErrorScope().then(err=>({view:nm(v),ok:!err,msg:err?String(err.message).slice(0,160):undefined}),x=>({view:nm(v),ok:false,msg:"pop: "+x})))}
return Promise.all(out)}
// The first 25 encoders that fail are reported with their passes; after that, errors go to the app as before.
let reports=0;const fin=E.finish;E.finish=function(d){const dev=encDev.get(this);if(!dev||(reports>=25&&viewProbes<=0))return fin.call(this,d);const passes=encPasses.get(this)||[],label=this.label;let views=null;try{views=probeViews(dev,this)}catch(x){}encViews.delete(this);dev.pushErrorScope("validation");let r;try{r=fin.call(this,d)}finally{dev.popErrorScope().then(async err=>{const vr=views?await views:null;if(vr)send({k:"viewprobe",encoderFailed:!!err,encoderDevice:did(dev),views:vr});if(err&&reports<25){reports++;send({k:"encerr",msg:String(err.message).slice(0,300),encoder:label,passes})}},()=>{})}return r};
// Probe timestamp queries the way Arcward's GPU timer uses them (one 256-slot set on a pass).
// If WebKit cannot back the set, hide the feature so the game does not time its frames.
async function probeTimestamps(dev){dev.pushErrorScope("validation");try{const q=cq.call(dev,{type:"timestamp",count:256,label:"awfix probe"});const e=ce.call(dev);const p=E.beginComputePass.call(e,{timestampWrites:{querySet:q,beginningOfPassWriteIndex:0,endOfPassWriteIndex:1}});p.end();fin.call(e);q.destroy()}catch(x){}const err=await dev.popErrorScope();return err?String(err.message):null}
const rd=GPUAdapter.prototype.requestDevice;GPUAdapter.prototype.requestDevice=function(d){return rd.call(this,d).then(async dev=>{try{const feats=[...dev.features];dev.addEventListener("uncapturederror",e=>send({k:"uncaptured",msg:String(e.error&&e.error.message).slice(0,600)}));dev.lost.then(i=>send({k:"lost",reason:i.reason,msg:i.message}));
let ts=null;if(dev.features.has("timestamp-query")){ts=await probeTimestamps(dev);if(ts){const s=new Set(dev.features);s.delete("timestamp-query");Object.defineProperty(dev,"features",{value:s,configurable:true})}}
send({k:"device",device:did(dev),label:d&&d.label,features:feats,timestampProbe:ts===null?(feats.includes("timestamp-query")?"ok":"no feature"):"FAILED: "+ts+" (feature hidden)"})}catch(e){send({k:"console",lv:"error",msg:"awfix device hook: "+e})}return dev})}}
if(typeof document==="undefined"&&typeof console!=="undefined"){for(const lv of["error","warn"]){const o=console[lv];if(typeof o!=="function")continue;console[lv]=function(...a){send({k:"console",lv,msg:a.map(x=>x instanceof Error?x.name+": "+x.message:typeof x==="string"?x:(()=>{try{return JSON.stringify(x)}catch(e){return String(x)}})()).join(" ").slice(0,1500)});return o.apply(this,a)}}}
})();
import{Gn as e,H as t,Kn as n,W as r,qn as i,st as a,un as o,x as s}from"./frame-yield-Ci6ZZjFz.js";import{lt as c}from"./src-CBSex7a3.js";import{t as l}from"./shared-ring-context-SybA1S2w.js";var u=Math.PI*2,d=`arcward:craft-ghost:pb:v1:`;function f(e){return!Number.isFinite(e)||e===0?0:e}function p(e,t){if(e&&typeof e==`object`&&!Array.isArray(e))return Object.hasOwn(e,t)?e[t]:void 0}function m(e,t){if(!e||typeof e!=`object`||Array.isArray(e)||!Number.isFinite(t)||t<=0)return 0;let r=Number.isFinite(e.ts0)?Math.trunc(e.ts0):0,i=Number.isFinite(e.s)?e.s:0,a=t/64,o=Number.isInteger(a)?n(r,a)*64:n(r,t)*64,s=Number.isFinite(o)?n(o,t):0,c=s+(Number.isFinite(i)?n(i,t):0);return f(n(Number.isFinite(c)?c:s,t))}function h(t,r,i){if(!t||typeof t!=`object`||Array.isArray(t)||!r||typeof r!=`object`||Array.isArray(r)||!Number.isFinite(i)||i<=0)return 0;if(Number.isFinite(t.ts0)&&Number.isFinite(r.ts0)&&Number.isFinite(t.s)&&Number.isFinite(r.s)&&Math.abs(t.ts0)<=1e11&&Math.abs(r.ts0)<=1e11&&Math.abs(t.s)<=i*4&&Math.abs(r.s)<=i*4){let n=e(t,r,i);if(Number.isFinite(n))return f(n)}let a=m(t,i),o=m(r,i),s=n(o-a,i);return s>i*.5&&(s-=i),f(s)}function g(e,t){if(!Number.isFinite(e))return 0;let n=10**t,r=Math.round(e*n)/n;return r===0?0:r}function _(e,t,n,r){if(typeof e!=`number`||!Number.isFinite(e))return r;let i=Math.max(t,Math.min(n,e));return i===0?0:i}function v(e){if(!Number.isFinite(e))return 0;if(e>-Math.PI&&e<=Math.PI)return e===0?0:e;let t=(e+Math.PI)%u;t<=0&&(t+=u);let n=t-Math.PI;return n===0?0:n}function y(e,t,n){return v(e+v(t-e)*n)}function b(e){let t=e.value+2654435769|0;return e.value=t,t=Math.imul(t^t>>>16,2246822507),t=Math.imul(t^t>>>13,3266489909),((t^t>>>16)>>>0)/4294967296}var x=class{#e;#t;#n=[];#r=-1/0;#i=null;#a=100;constructor(e,t){this.#e=typeof e==`string`?e.slice(0,256):``,this.#t=Number.isFinite(t)&&t>0?t:1e6}get count(){return this.#n.length}record(e,t,n,r=!1){if(!t||typeof t!=`object`||Array.isArray(t)||!n||typeof n!=`object`||Array.isArray(n)||!Number.isFinite(e))return!1;let i=Math.max(0,Math.round(e));this.#i===null&&(this.#i=i);let a=Math.max(0,i-this.#i),o=this.#n.length>0?Math.max(this.#n[this.#n.length-1]?.tMs??0,a):a;if(!r&&o-this.#r<this.#a)return!1;if(this.#n.length>=1800){let e=[];for(let t=0;t<this.#n.length;t+=2){let n=this.#n[t];n&&e.push(n)}this.#n.length=0;for(let t of e)this.#n.push(t);this.#a=Math.min(2e3,this.#a*2)}let s={tMs:o,sM:g(m(t,this.#t),2),uM:g(_(t.u,-1e6,1e6,0),2),hM:g(_(t.h,-1e4,1e6,0),2),yaw:g(v(n.yaw),4),pitch:g(_(n.pitch,-1.55,1.55,0),4),roll:g(_(n.roll,-1.55,1.55,0),4),speed:g(_(n.speed,0,2500,0),2),boostActive:!!n.boostActive};return this.#n.push(s),this.#r=o,!0}finish(){let e=this.#n.length>0?this.#n[this.#n.length-1]?.tMs??0:0;return{version:1,ringKey:this.#e,durationMs:e,samples:this.#n.slice()}}};function S(e,t,r){if(!e||typeof e!=`object`||Array.isArray(e)||!Array.isArray(e.samples)||e.samples.length===0)return null;let a=Number.isFinite(r)&&r>0?r:1e6,o=e.samples,s=Math.max(1,Number.isFinite(e.durationMs)?e.durationMs:1),c=f(Number.isFinite(t)?n(t,s+1):0),l=0,u=o.length-1;for(;l+1<u;){let e=l+u>>1,t=o[e];!t||!Number.isFinite(t.tMs)||t.tMs<=c?l=e:u=e}let d=o[l],p=o[Math.min(l+1,o.length-1)]??d;if(!d||!p)return null;let m=Number.isFinite(d.tMs)?d.tMs:0,g=(Number.isFinite(p.tMs)?p.tMs:m)-m,v=g>0?Math.max(0,Math.min(1,(c-m)/g)):0,b=Number.isFinite(d.sM)?n(d.sM,a):0,x=Number.isFinite(p.sM)?n(p.sM,a):b,S=_(d.uM,-1e6,1e6,0),C=_(p.uM,-1e6,1e6,S),w=_(d.hM,-1e4,1e6,0),T=_(p.hM,-1e4,1e6,w),E=h(i(b,a,S,w),i(x,a,C,T),a),D=f(n(b+E*v,a)),O=f(S+(C-S)*v),k=f(w+(T-w)*v),A=y(Number.isFinite(d.yaw)?d.yaw:0,Number.isFinite(p.yaw)?p.yaw:0,v),j=_(d.pitch,-1.55,1.55,0),M=f(j+(_(p.pitch,-1.55,1.55,j)-j)*v),N=_(d.roll,-1.55,1.55,0),P=f(N+(_(p.roll,-1.55,1.55,N)-N)*v),F=_(d.speed,0,2500,0),I=f(F+(_(p.speed,0,2500,F)-F)*v),L=v<.5?!!d.boostActive:!!p.boostActive,R=[];for(let e=1;e<=32;e++){let t=l-e+1;if(t<0)break;let r=o[t];if(!r)continue;let s=Number.isFinite(r.sM)?n(r.sM,a):D,c=_(r.uM,-1e6,1e6,O),u=_(r.hM,-1e4,1e6,k);R.push({pos:i(s,a,c,u),age01:e/32,boostActive:!!r.boostActive})}return{sample:{tMs:c,sM:D,uM:O,hM:k,yaw:A,pitch:M,roll:P,speed:I,boostActive:L},pos:i(D,a,O,k),trail:R}}function C(e,t){return{pos:e.pos,yaw:e.sample.yaw,pitch:e.sample.pitch,roll:e.sample.roll,speedMps:e.sample.speed,boostActive:e.sample.boostActive,mode:t,trail:e.trail}}function w(e,t,n){return h(t,e,Number.isFinite(n)&&n>0?n:1e6)}function T(e,t,r,a){let o=e&&typeof e==`object`&&!Array.isArray(e)?e:void 0,s=r&&typeof r==`object`&&!Array.isArray(r)?r:void 0,c=o&&Number.isFinite(o.circumferenceM)&&o.circumferenceM>=100?o.circumferenceM:1e6,l=o&&Number.isFinite(o.widthM)&&o.widthM>0?o.widthM:4e3,u=Math.max(0,l*.42),d=s?n(m(s,c)+30,c):30,f=_(s?.u,-u,u,0),p=o?.seed,h={value:((typeof p==`bigint`?Number(BigInt.asUintN(32,p)):typeof p==`number`&&Number.isFinite(p)?Math.trunc(p)>>>0:77)^1597463007)>>>0},y=Math.min(u*.4,240+b(h)*180),x=2e4,S=[];for(let e=0;e<=x;e+=100){let t=e/1e3,r=Math.sin(t*.7)>.45,o=92+(r?34:0),s=n(d+t*92+(r?8:0),c),l=t*.45,p=Math.max(-u,Math.min(u,f+Math.sin(l)*y)),m=i(s,c,p,0),h=0;if(typeof a==`function`)try{let e=a(m);Number.isFinite(e)&&(h=e)}catch{h=0}let _=Math.max(0,h)+32+Math.cos(l*1.3)*8,b=Math.cos(l)*y*.45,x=v(Math.atan2(b,92)),C=Math.max(-.55,Math.min(.55,-b*.008));S.push({tMs:e,sM:g(s,2),uM:g(p,2),hM:g(_,2),yaw:g(x,4),pitch:0,roll:g(C,4),speed:g(o,2),boostActive:r})}return{version:1,ringKey:t,durationMs:x,samples:S}}function E(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=p(e,`tMs`),n=p(e,`sM`),r=p(e,`uM`),i=p(e,`hM`),a=p(e,`yaw`),o=p(e,`pitch`),s=p(e,`roll`),c=p(e,`speed`);return typeof t!=`number`||!Number.isFinite(t)||t<0||typeof n!=`number`||!Number.isFinite(n)||typeof r!=`number`||!Number.isFinite(r)||typeof i!=`number`||!Number.isFinite(i)||typeof a!=`number`||!Number.isFinite(a)||typeof o!=`number`||!Number.isFinite(o)||typeof s!=`number`||!Number.isFinite(s)||typeof c!=`number`||!Number.isFinite(c)||c<0?null:{tMs:f(t),sM:f(n),uM:f(r),hM:f(i),yaw:v(a),pitch:_(o,-1.55,1.55,0),roll:_(s,-1.55,1.55,0),speed:_(c,0,2500,0),boostActive:p(e,`boostActive`)===!0}}function D(e){return JSON.stringify(e)}function O(e){if(typeof e!=`string`||e.length===0||e.length>512e3)return null;let t;try{t=JSON.parse(e)}catch{return null}if(!t||typeof t!=`object`||Array.isArray(t))return null;let n=p(t,`version`),r=p(t,`ringKey`),i=p(t,`durationMs`),a=p(t,`samples`);if(n!==1||typeof r!=`string`||r.length===0||r.length>256||typeof i!=`number`||!Number.isFinite(i)||i<0||!Array.isArray(a)||a.length===0||a.length>1800)return null;let o=[];for(let e of a){let t=E(e);if(!t)return null;o.push(t)}return{version:1,ringKey:r,durationMs:f(i),samples:o}}function k(e,t){if(typeof e!=`string`||e.length===0||e.length>256)return null;try{let n=t===void 0?globalThis.localStorage:t;if(!n||typeof n.getItem!=`function`)return null;let r=n.getItem(`${d}${e}`);if(!r)return null;let i=O(r);return i&&i.ringKey===e?i:null}catch{return null}}function A(e,t){if(!e||typeof e!=`object`||Array.isArray(e)||typeof e.ringKey!=`string`||e.ringKey.length===0||e.ringKey.length>256)return!1;try{let n=t===void 0?globalThis.localStorage:t;return!n||typeof n.setItem!=`function`?!1:(n.setItem(`${d}${e.ringKey}`,D(e)),!0)}catch{return!1}}function j(e){return typeof e==`string`&&e.length>0&&e.length<=256}function M(e){let t=e&&typeof e==`object`&&typeof e.postMessage==`function`?e:null,n=!1,r=e=>{if(!n&&t)try{t.postMessage(e)}catch{n=!0}};return{send(e,t,n){if(!j(e))return;let i=n&&typeof n==`object`&&!Array.isArray(n)?n:void 0;r({type:`setGhost`,ringKey:e,ghost:t,...i?.active===void 0?{}:{active:i.active},...i?.reducedMotion===void 0?{}:{reducedMotion:i.reducedMotion}})},setReducedMotion(e){r({type:`setReducedMotion`,reducedMotion:!!e})},clear(e){r(j(e)?{type:`clear`,ringKey:e}:{type:`clear`})},close(){if(!n){n=!0;try{t?.close?.()}catch{}}}}}var N=`aw-craft-ghost-styles`,P=new WeakMap,F=`
.aw-cg-pill {
  position: fixed;
  top: 98px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 15;
  max-width: calc(100dvw - 16px);
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  padding: 5px 12px;
  border-radius: 999px;
  border: 1px solid rgba(64, 248, 200, 0.35);
  background: rgba(9, 16, 24, 0.84);
  color: #ebfff9;
  font: 500 12px/1.35 system-ui, -apple-system, sans-serif;
  pointer-events: auto;
  transition: opacity 160ms ease;
}
.aw-cg-btn {
  appearance: none;
  border: 1px solid rgba(255, 255, 255, 0.28);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  color: inherit;
  font: inherit;
  padding: 2px 8px;
  cursor: pointer;
}
.aw-cg-btn:focus-visible {
  outline: 2px solid #40f8c8;
  outline-offset: 2px;
}
html.aw-clean .aw-cg-pill,
body.aw-clean .aw-cg-pill,
.aw-clean .aw-cg-pill,
.aw-ui.aw-clean .aw-cg-pill,
body:has(.aw-ui.aw-clean) .aw-cg-pill {
  display: none;
}
@media (max-width: 680px) {
  .aw-cg-btn {
    min-height: 36px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .aw-cg-pill {
    transition: none;
  }
}
@media (forced-colors: active) {
  .aw-cg-pill {
    forced-color-adjust: auto;
    border: 2px solid CanvasText;
    background: Canvas;
    color: CanvasText;
  }
  .aw-cg-btn,
  .aw-cg-btn:hover,
  .aw-cg-btn:focus-visible {
    forced-color-adjust: auto;
    border: 1px solid ButtonText;
    background: ButtonFace;
    color: ButtonText;
  }
  .aw-cg-btn:focus-visible {
    outline: 2px solid Highlight;
  }
}
`;function I(e){let t=P.get(e)??0;if(P.set(e,t+1),!e.getElementById?.(N)){let t=e.createElement(`style`);t.id=N,t.textContent=F,(e.head??e.documentElement)?.appendChild(t)}let n=!1;return()=>{if(n)return;n=!0;let t=Math.max(0,(P.get(e)??1)-1);if(t===0){P.delete(e);try{e.getElementById?.(N)?.remove()}catch{}}else P.set(e,t)}}function L(e){if(!e)return!1;try{return e.documentElement?.classList?.contains(`aw-clean`)||e.body?.classList?.contains(`aw-clean`)?!0:e.querySelector?.(`.aw-ui.aw-clean`)!=null||e.querySelector?.(`.aw-clean`)!=null}catch{return!1}}function R(e,n){if(!e||typeof e!=`object`||e.isComposing||e.keyCode===229||L(n))return!0;if(n)try{if(t(n)||n.querySelector?.(`[aria-modal="true"]:not([hidden])`)!=null)return!0}catch{}if(typeof e.composedPath==`function`)try{let t=e.composedPath();if(Array.isArray(t)){for(let e=0;e<t.length;e++)if(r(t[e]))return!0}}catch{}return!!(r(e.target)||r(n?.activeElement))}function z(e,t={}){let n=t&&typeof t==`object`&&!Array.isArray(t)?t:{},r=n.doc??globalThis.document,i=n.win??globalThis.window,u=n.renderSender??(n.renderPort?M(n.renderPort):null);if(!r||typeof r.createElement!=`function`){let e=`off`;return{get mode(){return e},cycleMode(){return e=`off`,e},stop(){try{u?.clear(),u?.close()}catch{}}}}let d=!1,f=null,p=``,m=null,h=null,g=null,_=null,v=`champion`,y=null,b=null,E,D=null,O=!1,j=-1e3,N=()=>{try{return!!r.hidden}catch{return!1}},P=I(r),F=r.createElement(`div`);F.className=`aw-cg-pill`;let L=e=>{let t=e.code===`Escape`&&!e.shiftKey&&!e.ctrlKey&&!e.metaKey&&!e.altKey,n=e.code===`KeyR`&&e.shiftKey&&!e.ctrlKey&&!e.metaKey&&!e.altKey;!t&&!n&&e.stopPropagation()};F.addEventListener(`keydown`,L);let z=r.createElement(`span`);z.setAttribute(`role`,`status`),z.setAttribute(`aria-live`,`polite`);let B=r.createElement(`button`);B.type=`button`,B.className=`aw-cg-btn`,F.appendChild(z),F.appendChild(B),r.body?.appendChild(F);let V=()=>{B.textContent=`${{champion:`Ghost: Champion`,pb:`Ghost: PB`,record:`Ghost: Rec`,off:`Ghost: Off`}[v]} (Shift+R)`},H=e=>{z.textContent=e},U=t=>{if(!t||typeof t!=`object`||Array.isArray(t))return;f=t;try{p=a(t)}catch{p=``}try{m=l(t)}catch{m=null}let n;try{n=e?.readCurrentView?.()}catch{n=void 0}let r=n?.pos??{ts0:0,s:0,u:0,h:40},i=m;h=T(t,p,r,i?e=>c(i,e.ts0,e.s,e.u):void 0),g=k(p),y=null,v===`record`&&(_=new x(p,t.circumferenceM)),V(),H(g?`PB loaded`:`Champion ready`)},W=()=>{if(!_||!p)return;let e=_.finish();if(_=null,e.samples.length>=2){g=e,A(e);try{o.event(`craft.ghost.pb_saved`,{samples:e.samples.length,durationMs:e.durationMs})}catch{}}},G=()=>{if(d)return v;if(v===`champion`){v=`record`,y=null,f&&p&&(_=new x(p,f.circumferenceM));try{u?.clear(p||void 0)}catch{}H(`Recording 10 Hz flight...`)}else if(v===`record`){if(W(),v=g?`pb`:`off`,y=null,v===`off`){try{u?.clear(p||void 0)}catch{}H(`Ghost off`)}else H(`Racing PB Ghost`)}else if(v===`pb`){v=`off`,y=null;try{u?.clear(p||void 0)}catch{}H(`Ghost off`)}else v=`champion`,y=null,H(`Racing Ring Champion`);V();try{o.event(`craft.ghost.mode`,{mode:v})}catch{}return v},K=()=>{G()};B.addEventListener(`click`,K);let q=e=>{d||e.defaultPrevented||e.repeat||e.code!==`KeyR`||!e.shiftKey||e.ctrlKey||e.metaKey||e.altKey||R(e,r)||(e.preventDefault(),G())};try{i?.addEventListener(`keydown`,q)}catch{}if(typeof i?.matchMedia==`function`)try{D=i.matchMedia(`(prefers-reduced-motion: reduce)`),O=!!D.matches}catch{D=null}let J=e=>{O=!!e?.matches;try{u?.setReducedMotion(O)}catch{}};try{D?.addEventListener?.(`change`,J)}catch{}let Y=()=>{if(b!==null&&typeof i?.cancelAnimationFrame==`function`){try{i.cancelAnimationFrame(b)}catch{}b=null}},X=()=>{d||N()||b!==null||typeof i?.requestAnimationFrame==`function`&&(b=i.requestAnimationFrame(Z))},Z=t=>{if(b=null,d||N())return;let n=Number.isFinite(t)?t:0;if(f&&v!==`off`){let t;try{t=e?.readCurrentView?.()}catch{t=void 0}let r=s(e);if(v===`record`&&_&&t?.pos)_.record(n,t.pos,{yaw:t.look?.[0]??0,pitch:t.look?.[1]??0,roll:r?.rollRad??0,speed:r?.speedMps??0,boostActive:r?.boostActive??!1}),n-j>=250&&(j=n,H(`Recording (${_.count} pts)`));else if(v===`pb`||v===`champion`){let e=v===`pb`?g??h:h;if(e){y===null&&(y=n);let r=S(e,Math.max(0,n-y),f.circumferenceM);if(r){try{u?.send(p,C(r,v),{active:!0,reducedMotion:O})}catch{}if(t?.pos&&n-j>=250){j=n;let e=w(t.pos,r.pos,f.circumferenceM);H(`Split ${e>=0?`+`:`-`}${Math.abs(e).toFixed(1)}m`)}}}}}X()},Q=()=>{d||(N()?Y():X())};try{r.addEventListener?.(`visibilitychange`,Q)}catch{}e?.spec?U(e.spec):(V(),H(`Waiting for ring...`));try{E=e?.onRingChange?.(e=>{!d&&e?.spec&&(W(),U(e.spec))})}catch{E=void 0}return X(),{get mode(){return v},cycleMode:G,stop(){if(!d){d=!0,W(),Y();for(let e of[()=>r.removeEventListener?.(`visibilitychange`,Q),()=>E?.(),()=>i?.removeEventListener(`keydown`,q),()=>D?.removeEventListener?.(`change`,J),()=>F.removeEventListener(`keydown`,L),()=>B.removeEventListener(`click`,K),()=>u?.clear(p||void 0),()=>u?.close(),()=>F.remove(),()=>P()])try{e()}catch{}m=null}}}}export{z as attachCraftGhost};