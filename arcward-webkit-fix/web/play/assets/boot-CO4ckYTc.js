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
import{H as e,Kn as t,W as n,Wn as r,qn as i,rt as a,un as o}from"./frame-yield-Ci6ZZjFz.js";import{E as s}from"./src-CBSex7a3.js";var c=`ring-minimap`,l=`Alt+Shift+5`,u=`arcward:ring-minimap`,d=[{id:`local`,label:`Local`,viewSpan:52},{id:`regional`,label:`Regional`,viewSpan:92},{id:`full`,label:`Full Ring`,viewSpan:160}],f=`http://www.w3.org/2000/svg`,p=Math.PI*2,m=160,h=80,g=56,_=24,v=18,y=.42;function b(e,t,n){return Number.isFinite(e)?Math.max(t,Math.min(n,e)):t}function x(e){if(e?.ends!==`caps`)return 0;let t=e.bands;if(typeof t==`number`&&Number.isFinite(t)){let e=Math.round(t);return e<2?0:e%2==0?Math.min(12,e/2):Math.min(12,e)}return(typeof e.generator==`string`?e.generator.trim().toLowerCase():``)===`oneill-banded-v1`?3:0}function S(e){let n=t(Number.isFinite(e)?e:.5,1);return n>=.21&&n<=.28||n>=.72&&n<=.79?`terminator`:n>.28&&n<.72?`day`:`night`}function C(e,t,n,r,i){let a=r-Math.PI/2,o=i-Math.PI/2,s=e+n*Math.cos(a),c=t+n*Math.sin(a),l=e+n*Math.cos(o),u=t+n*Math.sin(o),d=+(i-r>Math.PI);return`M ${s.toFixed(2)} ${c.toFixed(2)} A ${n.toFixed(2)} ${n.toFixed(2)} 0 ${d} 1 ${l.toFixed(2)} ${u.toFixed(2)}`}function w(e,t,n,r,i){let a=r-Math.PI/2,o=i-Math.PI/2,s=e+n*Math.cos(a),c=t+n*Math.sin(a),l=e+n*Math.cos(o),u=t+n*Math.sin(o),d=+(i-r>Math.PI);return`M ${e.toFixed(2)} ${t.toFixed(2)} L ${s.toFixed(2)} ${c.toFixed(2)} A ${n.toFixed(2)} ${n.toFixed(2)} 0 ${d} 1 ${l.toFixed(2)} ${u.toFixed(2)} Z`}function T(e,t,n,r=v,i=y){let a=Number.isFinite(e)?e:h,o=Number.isFinite(t)?t:h,s=Number.isFinite(n)?n:0,c=Number.isFinite(r)&&r>0?r:v,l=Number.isFinite(i)&&i>0&&i<Math.PI/2?i:y,u=s-l,d=s+l,f=a+c*Math.cos(u),p=o+c*Math.sin(u),m=a+c*Math.cos(d),g=o+c*Math.sin(d);return`M ${a.toFixed(2)} ${o.toFixed(2)} L ${f.toFixed(2)} ${p.toFixed(2)} A ${c.toFixed(2)} ${c.toFixed(2)} 0 0 1 ${m.toFixed(2)} ${g.toFixed(2)} Z`}function E(e,n){let r=Number.isFinite(e.circumferenceM)&&e.circumferenceM>0?e.circumferenceM:1,o=Number.isFinite(n)?n:0,s=p/_,c=[];for(let n=0;n<_;n+=1){let l=(n+.5)/_,u=i(l*r,r,0,0),d=.5;try{let n=a(e,u,o);Number.isFinite(n)&&(d=t(n,1))}catch{d=.5}let f=n*s,p=(n+1)*s;c.push({index:n,startRad:f,endRad:p,pathD:C(h,h,g,f,p),zone:S(d),dayFraction:d})}return c}function D(e){if(e<=0)return[];let t=e*2,n=p/t,r=[];for(let e=0;e<t;e+=1){let t=e%2==0,i=e*n,a=(e+1)*n;r.push({index:e,startRad:i,endRad:a,pathD:C(h,h,g,i,a),kind:t?`land`:`window`,stripNumber:Math.floor(e/2)+1})}return r}function O(e){let t=Math.max(0,Number.isFinite(e)?e:0);return t>=1e3?`${(t/1e3).toFixed(1)} km`:`${Math.round(t)} m`}function k(e){let t=Number.isFinite(e)?e:0,n=Math.abs(t),r=t<-.5?`-`:``;return n>=1e3?`${r}${(n/1e3).toFixed(2)} km`:`${r}${Math.round(n)} m`}function A(e,t,n){let r=k(e);return t?`${r} · ${(Number.isFinite(n)?Math.max(0,n):0).toFixed(2)}g`:`${r} AGL`}function j(e){let t=typeof e==`string`&&e.trim().length>0?e.trim():`ring-v1`,n=t.toLowerCase();try{for(let e of s())if((e.id===t||e.id.toLowerCase()===n)&&typeof e.label==`string`&&e.label.trim().length>0)return e.label.trim()}catch{}return t.replace(/-v\d+$/i,``).split(/[-_]+/).filter(e=>e.length>0).map(e=>`${e.slice(0,1).toUpperCase()}${e.slice(1)}`).join(` `)}function M(e,n,r){if(r<=0||!Number.isFinite(n)||n<=0)return null;let i=r*2,a=t(Number.isFinite(e)?e:0,1)*i,o=a-Math.floor(a),s=Math.min(o,1-o)/i;return Math.max(0,s*n)}function N(e,t){let n=d.find(e=>e.id===t);if(!n||n.id===`full`)return`0 0 ${m} ${m}`;let r=n.viewSpan,i=r*.5,a=Number.isFinite(e.dotX)?e.dotX:h,o=Number.isFinite(e.dotY)?e.dotY:h,s=b(a-i,-12,m-r+12),c=b(o-i,-12,m-r+12);return`${s.toFixed(2)} ${c.toFixed(2)} ${r.toFixed(2)} ${r.toFixed(2)}`}function P(e){let t=typeof e.pathname==`string`&&e.pathname.trim().length>0?e.pathname.trim():e.ringKey?`/r/${e.ringKey.trim().toLowerCase().replace(/[^a-z0-9_-]+/g,`-`)}`:`/`,n=typeof e.search==`string`?e.search.startsWith(`?`)?e.search.slice(1):e.search:``,i=new URLSearchParams(n),a=(i.get(`flags`)??``).split(`,`).map(e=>e.trim()).filter(e=>e.length>0);a.includes(`ring-minimap`)||a.push(c),i.set(`flags`,a.join(`,`));let o=typeof e.spec.generator==`string`&&e.spec.generator.trim().length>0?e.spec.generator.trim():`ring-v1`;if(o===`ring-v1`?i.delete(`gen`):i.set(`gen`,o),e.spec.ends===`caps`){i.set(`ends`,`caps`);let t=x(e.spec);t>0?i.set(`bands`,String(t*2)):i.delete(`bands`)}else i.delete(`ends`),i.delete(`bands`);let s=r(e.pos),l=Number.isFinite(s)?Math.round(s*100)/100:0,u=Number.isFinite(e.pos.u)?Math.round(e.pos.u*100)/100:0,d=Number.isFinite(e.pos.h)?Math.round(e.pos.h*100)/100:0;i.set(`s`,String(l)),i.set(`u`,String(u)),i.set(`h`,String(d)),typeof e.yawRad==`number`&&Number.isFinite(e.yawRad)&&i.set(`yaw`,String(Math.round(e.yawRad*1e3)/1e3));let f=[];for(let[e,t]of i.entries())e===`flags`?f.push(`flags=${a.map(e=>encodeURIComponent(e)).join(`,`)}`):f.push(`${encodeURIComponent(e)}=${encodeURIComponent(t)}`);let p=`${t}?${f.join(`&`)}`;return typeof e.origin==`string`&&e.origin.trim().length>0&&e.origin.trim()!==`null`?`${e.origin.trim().replace(/\/+$/,``)}${p}`:p}function F(e,n,r){if(r<=0||!Number.isFinite(n)||n<=0)return null;let i=r*2,a=t(Number.isFinite(e)?e:0,1)*i,o=Math.floor(a)%i;if(o%2==1)return 0;let s=(o+1-a)/i;return Math.max(0,s*n)}function I(e,n,i,o){let s=e.ends===`caps`,c=s?`cylinder`:`orbital`,l=Number.isFinite(e.circumferenceM)&&e.circumferenceM>0?e.circumferenceM:1,u=Number.isFinite(e.radiusM)&&e.radiusM>0?e.radiusM:l/p,d=Number.isFinite(e.widthM)&&e.widthM>0?e.widthM*.5:1,f=typeof e.generator==`string`&&e.generator.trim().length>0?e.generator.trim():`ring-v1`,m=Number.isFinite(n?.ts0)?n.ts0:0,_=Number.isFinite(n?.s)?n.s:0,v=Number.isFinite(n?.h)?n.h:0,y=Number.isFinite(n?.u)?n.u:0,C=Number.isFinite(i)?i:0,w={ts0:m,s:_,u:y,h:v},A=r(w),N=t(Number.isFinite(A)?A:0,l),P=Number.isFinite(N)?N>=l||N<0?0:N/l:0,I=P*360,L=k(v),R=s?b(1-v/u,0,1):1,z=g*R,ee=P*p-Math.PI/2,B=h+z*Math.cos(ee),V=h+z*Math.sin(ee),H=typeof o==`number`&&Number.isFinite(o),U=H?o:0,W=t(U,p)/p*360,G=T(B,V,P*p+U),te=b((y/d+1)*.5,0,1),ne=Math.max(0,d-Math.abs(y)),re=Number.isFinite(e.gravityG)&&e.gravityG>0?e.gravityG:1,ie=s?re*R:re,K=x(e),q=K*2,ae=s?K>0?`O'Neill Option B`:`O'Neill Option A`:`Open Ring`,oe=j(f),J=s?`land`:`open`,Y=s?`Continuous Land`:`Open Ring`,X=`Continuous Land`,se=-1,ce=!1,le=null,ue=null,de=null,fe=null;if(s&&K>0){let e=Math.floor(P*q)%q;se=e;let t=e%2==0;ce=!t,J=t?`land`:`window`,Y=t?`Land Strip`:`Window Strip`;let n=Math.floor(e/2)+1;X=t?`Land ${n}/${K}`:`Window ${n}/${K}`,le=M(P,l,K),ue=`Seam ${O(le??0)}`,de=F(P,l,K),fe=ce?`On Glass Window`:`Next Window ${O(de??0)}`}else s||(X=`Az ${I.toFixed(1)}°`);let Z=`day`;try{Z=S(a(e,w,C))}catch{Z=`day`}return{mode:c,isCylinder:s,habitatClass:ae,bandPairs:K,totalBands:q,generatorId:f,generatorLabel:oe,azimuthFraction:P,azimuthDeg:I,headingYawRad:U,headingDeg:W,hasHeading:H,headingConePathD:G,radialFraction:R,dotX:B,dotY:V,acrossNorm:te,acrossLabel:s?`End-Cap ${O(ne)}`:`Rim ${O(ne)}`,distToBoundaryM:ne,altitudeM:v,altitudeLabel:L,effectiveGravityG:ie,stripKind:J,stripStatusLabel:Y,stripLabel:X,activeStripIndex:se,onWindowStrip:ce,nearestSeamDistanceM:le,nearestSeamLabel:ue,nextWindowDistanceM:de,nextWindowLabel:fe,lightingZone:Z,orbitalSegments:s?[]:E(e,C),cylinderStrips:s?D(K):[]}}function L(e,t,n){let r=typeof e.createElementNS==`function`?e.createElementNS(f,t):e.createElement(t);for(let[e,t]of Object.entries(n))r.setAttribute(e,String(t));return r}function R(e){return e===`shelter`?`#fbbf24`:e===`beacon`?`#38bdf8`:e===`fauna`?`#fb7185`:`#34d399`}function z(e){return e===`day`?`#f5c96b`:e===`terminator`?`#e88d67`:`#354d73`}function ee(e){let t=L(e,`svg`,{class:`aw-rm-svg`,viewBox:`0 0 ${m} ${m}`,role:`img`,"aria-label":`Orbital and habitat cross-section map`}),n=L(e,`circle`,{cx:h,cy:h,r:g,fill:`rgba(8, 14, 22, 0.72)`,stroke:`rgba(180, 224, 255, 0.22)`,"stroke-width":1.5});t.appendChild(n);let r=L(e,`g`,{"data-layer":`strip-shading`,hidden:``,display:`none`});t.appendChild(r);let i=L(e,`g`,{"data-layer":`arcs`});t.appendChild(i);let a=L(e,`path`,{d:``,fill:`none`,stroke:`#a8ffd4`,"stroke-width":9.5,"stroke-opacity":`0.35`,"stroke-linecap":`butt`,"data-marker":`active-strip`,hidden:``,display:`none`});t.appendChild(a);let o=L(e,`g`,{"data-layer":`strip-ticks`,hidden:``,display:`none`});t.appendChild(o);let s=L(e,`g`,{"data-layer":`guides`}),c=L(e,`circle`,{cx:h,cy:h,r:(g*.5).toFixed(1),fill:`none`,stroke:`rgba(159, 208, 255, 0.3)`,"stroke-width":1,"stroke-dasharray":`3 3`,"data-guide":`half-g-ring`}),l=L(e,`circle`,{cx:h,cy:h,r:3.5,fill:`#f5c96b`,"data-guide":`center-mark`});s.appendChild(c),s.appendChild(l),t.appendChild(s);let u=L(e,`line`,{x1:h,y1:24,x2:h,y2:24,stroke:`rgba(123, 224, 195, 0.65)`,"stroke-width":1.5,"stroke-dasharray":`2 2`,"data-marker":`radial-tether`});t.appendChild(u);let d=L(e,`path`,{d:T(h,24,0),fill:`rgba(123, 224, 195, 0.34)`,stroke:`#b8ffe9`,"stroke-width":1.1,"stroke-linejoin":`round`,"data-marker":`heading-cone`,hidden:``,display:`none`});t.appendChild(d);let f=L(e,`g`,{"data-layer":`tactical-pins`,hidden:``,display:`none`});t.appendChild(f);let _=L(e,`circle`,{cx:h,cy:24,r:7,fill:`rgba(123, 224, 195, 0.25)`,"data-marker":`player-halo`}),v=L(e,`circle`,{cx:h,cy:24,r:4,fill:`#7be0c3`,stroke:`#071620`,"stroke-width":1.5,"data-marker":`player-dot`});t.appendChild(_),t.appendChild(v);let y=``,b=``,x=e=>{for(;e.firstChild;)e.removeChild(e.firstChild)},S=(e,t)=>{t?(e.removeAttribute(`hidden`),e.removeAttribute(`display`)):(e.setAttribute(`hidden`,``),e.setAttribute(`display`,`none`))};return{svg:t,update:(n,s=`full`,m=[])=>{t.setAttribute(`viewBox`,N(n,s)),t.setAttribute(`data-zoom`,s);let C=n.isCylinder?`cyl:${n.bandPairs}`:`orb:${n.orbitalSegments.map(e=>e.zone[0]).join(``)}`;if(C!==y){if(y=C,x(r),x(i),x(o),n.isCylinder){if(n.bandPairs===0)i.appendChild(L(e,`circle`,{cx:h,cy:h,r:g,fill:`none`,stroke:`#3fd490`,"stroke-width":6.5,"data-strip":`continuous-land`})),S(r,!1),S(o,!1);else{for(let t of n.cylinderStrips){r.appendChild(L(e,`path`,{d:w(h,h,53,t.startRad,t.endRad),fill:t.kind===`land`?`rgba(63, 212, 144, 0.14)`:`rgba(92, 225, 255, 0.09)`,stroke:t.kind===`window`?`rgba(186, 244, 255, 0.24)`:`none`,"stroke-width":t.kind===`window`?.75:0,"stroke-dasharray":t.kind===`window`?`2 3`:`none`,"data-strip-sector":t.kind,"data-strip-index":t.index})),i.appendChild(L(e,`path`,{d:t.pathD,fill:`none`,stroke:t.kind===`land`?`#3fd490`:`#5ce1ff`,"stroke-width":t.kind===`land`?7.5:5,"stroke-opacity":t.kind===`land`?`0.96`:`0.88`,"stroke-linecap":`butt`,"data-strip":t.kind,"data-strip-index":t.index})),t.kind===`window`&&i.appendChild(L(e,`path`,{d:t.pathD,fill:`none`,stroke:`#dffaff`,"stroke-width":1.5,"stroke-dasharray":`4 3`,"stroke-linecap":`butt`,"data-strip-glass":`window`,"data-strip-index":t.index}));let n=t.startRad-Math.PI/2,a=50.5,s=61.5;o.appendChild(L(e,`line`,{x1:(h+a*Math.cos(n)).toFixed(2),y1:(h+a*Math.sin(n)).toFixed(2),x2:(h+s*Math.cos(n)).toFixed(2),y2:(h+s*Math.sin(n)).toFixed(2),stroke:`#d8f1ff`,"stroke-width":1.4,"stroke-opacity":`0.78`,"data-strip-tick":t.index}))}S(r,!0),S(o,!0)}S(c,!0),l.setAttribute(`fill`,`#9fd0ff`),l.setAttribute(`r`,`3`)}else{for(let t of n.orbitalSegments)i.appendChild(L(e,`path`,{d:t.pathD,fill:`none`,stroke:z(t.zone),"stroke-width":6,"stroke-linecap":`butt`,"data-zone":t.zone}));S(r,!1),S(o,!1),S(c,!1),l.setAttribute(`fill`,`#f5c96b`),l.setAttribute(`r`,`4.5`)}}let T=n.isCylinder&&n.bandPairs>0&&n.activeStripIndex>=0?n.cylinderStrips[n.activeStripIndex]??null:null;T?(a.setAttribute(`d`,T.pathD),a.setAttribute(`stroke`,T.kind===`land`?`#a8ffd4`:`#bdf4ff`),a.setAttribute(`data-active-kind`,T.kind),S(a,!0)):(a.setAttribute(`d`,``),a.removeAttribute(`data-active-kind`),S(a,!1));let E=Number.isFinite(n.azimuthFraction)?n.azimuthFraction:0,D=Number.isFinite(n.dotX)?n.dotX:h,O=Number.isFinite(n.dotY)?n.dotY:24,k=Number.isFinite(n.effectiveGravityG)?n.effectiveGravityG:1,A=E*p-Math.PI/2,j=h+g*Math.cos(A),M=h+g*Math.sin(A);n.isCylinder?(S(u,!0),u.setAttribute(`x1`,j.toFixed(2)),u.setAttribute(`y1`,M.toFixed(2)),u.setAttribute(`x2`,D.toFixed(2)),u.setAttribute(`y2`,O.toFixed(2))):S(u,!1);let P=Number.isFinite(n.headingDeg)?n.headingDeg:0;n.hasHeading?(d.setAttribute(`d`,n.headingConePathD),d.setAttribute(`data-heading-deg`,P.toFixed(0)),S(d,!0)):(d.setAttribute(`d`,``),d.removeAttribute(`data-heading-deg`),S(d,!1));let F=m.map(e=>`${e.id}@${e.svgX.toFixed(1)},${e.svgY.toFixed(1)}:${e.label}`).join(`|`);if(F!==b){if(b=F,x(f),m.length===0)S(f,!1);else{for(let t of m){let n=L(e,`circle`,{cx:t.svgX.toFixed(2),cy:t.svgY.toFixed(2),r:t.kind===`fauna`?3.2:3.6,fill:R(t.kind),stroke:`#071620`,"stroke-width":1.2,"data-tactical-pin":t.kind,"data-pin-id":t.id}),r=L(e,`title`,{});r.textContent=t.label,n.appendChild(r),f.appendChild(n)}S(f,!0)}}_.setAttribute(`cx`,D.toFixed(2)),_.setAttribute(`cy`,O.toFixed(2)),v.setAttribute(`cx`,D.toFixed(2)),v.setAttribute(`cy`,O.toFixed(2));let I=n.hasHeading?`, heading ${Math.round(P)}°`:``;t.setAttribute(`aria-label`,n.isCylinder?`O'Neill cylinder cross-section (${n.generatorId}): ${n.stripLabel}, ${n.altitudeLabel}, ${k.toFixed(2)} g, ${n.acrossLabel}${I}`:`Ringworld orbital map (${n.generatorId}): ${n.stripLabel}, ${n.lightingZone}, ${n.altitudeLabel}, ${n.acrossLabel}${I}`)}}}var B=new Set([`textbox`,`searchbox`,`combobox`]);function V(e){if(!e||typeof e!=`object`)return!1;try{let t=e,n=t.nodeType===3&&t.parentElement&&typeof t.parentElement==`object`?t.parentElement:t,r=typeof n.getAttribute==`function`?n.getAttribute(`role`):void 0,i=typeof r==`string`&&r.trim().length>0?r:typeof n.role==`string`?n.role:``;if(!i)return!1;for(let e of i.trim().toLowerCase().split(/\s+/))if(B.has(e))return!0}catch{return!1}return!1}function H(e){if(!e||typeof e!=`object`)return!1;try{if(n(e))return!0}catch{}return V(e)}function U(e,t){try{if(typeof e.composedPath==`function`){let t=e.composedPath();if(Array.isArray(t)){for(let e of t)if(H(e))return!0}}}catch{}try{if(H(e.target))return!0}catch{}try{if(H(t.activeElement))return!0}catch{}return!1}function W(e){if(!e)return!1;try{if(e.documentElement?.classList?.contains?.(`aw-clean`)||e.body?.classList?.contains?.(`aw-clean`))return!0}catch{}if(typeof e.querySelector==`function`)try{if(e.querySelector(`.aw-ui.aw-clean`)!=null)return!0}catch{}return!1}function G(t){if(!t)return!1;try{if(e(t))return!0}catch{}if(typeof t.querySelector==`function`)try{if(t.querySelector(`[aria-modal="true"]:not([hidden])`)!=null)return!0}catch{}return!1}function te(e,t){return!(!e||!t||e.code!==`Escape`||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||e.altKey||e.shiftKey||e.ctrlKey||e.metaKey||U(e,t)||G(t)||W(t))}function ne(e,t){return!!(!e||!t||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||!e.altKey||!e.shiftKey||e.ctrlKey||e.metaKey||e.code!==`Digit5`||U(e,t)||G(t)||W(t))}var re=[`arcward:building-enclosure`,`arcward:gear-beacon-deployed`,`arcward:fauna-call`,`arcward:transit-relay-repaired`],ie=15e3,K=Math.PI*2,q=80,ae=56;function oe(e){return!e||typeof e!=`object`||Array.isArray(e)?null:e}function J(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function Y(e){return typeof e==`number`&&Number.isFinite(e)?e:null}function X(e){if(typeof e!=`string`)return null;let t=e.trim();return t.length>0?t:null}function se(e){let t=oe(e);if(!t)return null;let n=Y(J(t,`s`)),r=Y(J(t,`u`));return n===null||r===null?null:{ts0:Y(J(t,`ts0`))??0,s:n,u:r,h:Y(J(t,`h`))??0}}function ce(e,t,n){if(!Number.isFinite(e)||!Number.isFinite(t)||!Number.isFinite(n)||n<=0)return 0;let r=e%n,i=t%n,a=r*i;if(Number.isFinite(a)){let e=a%n;return e===0?0:e}let o=r<0?-1:1;r=Math.abs(r);let s=Math.floor(r),c=(r-s)*i%n,l=i;for(;s>0;)s%2==1&&(c=(c+l)%n),l=(l+l)%n,s=Math.floor(s/2);return c===0?0:o*c}function le(e,n){if(!e||typeof e!=`object`||Array.isArray(e)||!Number.isFinite(n)||n<=0)return 0;let r=Number.isFinite(e.ts0)?e.ts0:0,i=Number.isFinite(e.s)?e.s:0,a=r*64+i;if(Number.isFinite(a)){let e=t(a,n);return e===0?0:e}let o=t(64,n),s=ce(r%n,o,n),c=i%n,l=t(s+c,n);return!Number.isFinite(l)||l===0?0:l}function ue(e){return e.replace(/[-_]+/g,` `).replace(/\s+/g,` `).trim().split(` `).filter(Boolean).map(e=>e.charAt(0).toUpperCase()+e.slice(1)).join(` `)}function de(e,t){let n=e&&typeof e==`object`&&!Array.isArray(e)?e:void 0,r=t&&typeof t==`object`&&!Array.isArray(t)?t:void 0,i=n&&Number.isFinite(n.circumferenceM)&&n.circumferenceM>0?n.circumferenceM:1,a=n&&Number.isFinite(n.radiusM)&&n.radiusM>0?n.radiusM:i/K,o={ts0:r&&Number.isFinite(r.ts0)?r.ts0:0,s:r&&Number.isFinite(r.s)?r.s:0,u:r&&Number.isFinite(r.u)?r.u:0,h:r&&Number.isFinite(r.h)?r.h:0},s=le(o,i),c=Number.isFinite(s)&&s>=0&&s<i?s/i:0,l=ae*(n?.ends===`caps`?Math.max(0,Math.min(1,1-o.h/a)):1),u=c*K-Math.PI/2,d=Math.round((q+l*Math.cos(u))*100)/100,f=Math.round((q+l*Math.sin(u))*100)/100;return{svgX:d===0?0:d,svgY:f===0?0:f}}function fe(e,t,n,r,i){let a=oe(t);if(!a)return null;let o=Number.isFinite(i)?i:0,s=r&&typeof r==`object`&&!Array.isArray(r)?{...r}:{ts0:0,s:0,u:0,h:0},c=se(J(a,`worldPos`))??se(J(a,`pos`))??s,l=de(n,c);if(e===`arcward:building-enclosure`){let e=J(a,`enclosed`),t=Y(J(a,`enclosureFactor`))??Y(J(a,`enclosure`))??(typeof e==`boolean`?+!!e:null),n=(Y(J(a,`hearthWarmth`))??0)>=.25||J(a,`hearthActive`)===!0;if(t===null&&!n&&typeof e!=`boolean`)return null;let r=X(J(a,`shelterId`))??X(J(a,`id`))??`active-shelter`,i=X(J(a,`shelterLabel`))??X(J(a,`label`))??`Shelter`,s=Math.round(Math.max(0,Math.min(1,t??0))*100);return{id:`shelter:${r}`,kind:`shelter`,label:n?`${i} (${s}% · Hearth)`:`${i} (${s}%)`,pos:c,svgX:l.svgX,svgY:l.svgY,receivedAtMs:o,expiresAtMs:null}}if(e===`arcward:gear-beacon-deployed`){let e=X(J(a,`beaconId`))??X(J(a,`id`))??`beacon-1`,t=X(J(a,`label`))??X(J(a,`name`))??`Shelter Beacon`;return{id:`beacon:${e}`,kind:`beacon`,label:t,pos:c,svgX:l.svgX,svgY:l.svgY,receivedAtMs:o,expiresAtMs:null}}if(e===`arcward:fauna-call`){let e=X(J(a,`speciesName`))??X(J(a,`species`))??X(J(a,`speciesId`))??X(J(a,`label`)),t=X(J(a,`callKind`))??X(J(a,`vocalisation`));if(!e&&!t)return null;let n=e?ue(e):`Wildlife`;return{id:`fauna:${X(J(a,`speciesId`))??X(J(a,`id`))??n.toLowerCase()}`,kind:`fauna`,label:t?`${n} (${t})`:n,pos:c,svgX:l.svgX,svgY:l.svgY,receivedAtMs:o,expiresAtMs:o+ie}}if(e===`arcward:transit-relay-repaired`){let e=X(J(a,`stationName`))??X(J(a,`stationId`))??X(J(a,`relayId`))??X(J(a,`label`)),t=X(J(a,`stage`)),n=t??`online`;if(!e&&!t)return null;let r=e?ue(e):`Transit Relay`;return{id:`transit:${X(J(a,`stationId`))??X(J(a,`relayId`))??r.toLowerCase()}`,kind:`transit`,label:`${r} (${n})`,pos:c,svgX:l.svgX,svgY:l.svgY,receivedAtMs:o,expiresAtMs:null}}return null}function Z(e,t){if(!Array.isArray(e))return[];let n=Number.isFinite(t)?t:0;return e.filter(e=>!!e&&(e.expiresAtMs===null||n<e.expiresAtMs))}function pe(e,t,n){let r=Z(e,n).filter(e=>e.id!==t.id);return t&&r.push(t),r.length>12&&r.splice(0,r.length-12),r}function me(e){if(!Array.isArray(e)||e.length===0)return``;let t=0,n=0,r=0,i=0;for(let a of e)a&&(a.kind===`shelter`?t+=1:a.kind===`beacon`?n+=1:a.kind===`fauna`?r+=1:a.kind===`transit`&&(i+=1));let a=[];return t>0&&a.push(`Shelter ${t}`),n>0&&a.push(`Beacon ${n}`),r>0&&a.push(`Fauna ${r}`),i>0&&a.push(`Relay ${i}`),a.length>0?`Pins: ${a.join(` · `)}`:``}var he=`aw-ring-minimap-style`,ge=`aw-ring-minimap-card`,_e=250,ve=3200,Q=new WeakMap,ye=`
.aw-rm-root {
  position: fixed;
  top: 112px;
  right: 372px;
  z-index: 40;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 6px;
  box-sizing: border-box;
  font: 500 12px/1.35 system-ui, -apple-system, sans-serif;
  color: #edf6ff;
  pointer-events: auto;
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden]))) .aw-rm-root {
  top: 156px;
}
.aw-rm-trigger {
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 11px;
  border-radius: 999px;
  border: 1px solid rgba(180, 224, 255, 0.4);
  background: rgba(10, 16, 24, 0.9);
  color: #edf6ff;
  font: inherit;
  font-weight: 600;
  cursor: pointer;
  backdrop-filter: blur(8px);
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.32);
}
.aw-rm-trigger:hover,
.aw-rm-trigger:focus-visible {
  background: rgba(24, 38, 56, 0.96);
  outline: 2px solid #8cd2ff;
  outline-offset: 2px;
}
.aw-rm-card {
  box-sizing: border-box;
  width: 214px;
  max-width: calc(100dvw - 24px);
  max-height: max(180px, calc(100dvh - 280px));
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 10px;
  border-radius: 12px;
  border: 1px solid rgba(180, 224, 255, 0.34);
  background: rgba(10, 16, 24, 0.94);
  backdrop-filter: blur(12px);
  box-shadow: 0 12px 28px rgba(0, 0, 0, 0.46);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}
@media (max-width: 980px) {
  .aw-rm-root {
    top: 60px;
    right: 12px;
  }
  :where(body:has(.aw-p-help:not([hidden]))) .aw-rm-root,
  :where(body:has(.aw-oneill-pill:not([hidden]))) .aw-rm-root,
  :where(body:has(.aw-first-light:not([hidden]))) .aw-rm-root {
    top: 108px;
  }
  :where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden]))) .aw-rm-root {
    top: 152px;
  }
  :where(body:has(.aw-p-options:not([hidden]))) .aw-rm-root {
    top: 156px;
  }
  :where(body:has(.aw-p-tool-dock:not([hidden]))) .aw-rm-root {
    top: 204px;
  }
}
@media (max-width: 600px) {
  .aw-rm-root {
    left: 12px;
    right: 12px;
    max-width: calc(100dvw - 24px);
  }
  .aw-rm-card {
    width: 100%;
    max-width: calc(100dvw - 24px);
  }
}
:where(body:has(.aw-p-audio-captions:not([hidden]):not(:empty))) .aw-rm-card {
  max-height: max(180px, calc(100dvh - 380px));
}
:where(body:has(.aw-toast.aw-show)) .aw-rm-card,
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) .aw-rm-card {
  max-height: max(180px, calc(100dvh - 448px));
}
.aw-rm-card[hidden] {
  display: none;
}
.aw-rm-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  gap: 6px;
}
.aw-rm-title {
  margin: 0;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #9fd0ff;
}
.aw-rm-mode-badge {
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 700;
  background: #1c2a3a;
  color: #d8e6f5;
}
.aw-rm-svg {
  display: block;
  width: 148px;
  height: 148px;
}
.aw-rm-svg [hidden] {
  display: none;
}
.aw-rm-readout {
  width: 100%;
  font-size: 11px;
  font-weight: 600;
  text-align: center;
  color: #edf6ff;
}
.aw-rm-bar-wrap {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.aw-rm-bar-labels {
  display: flex;
  justify-content: space-between;
  font-size: 10px;
  color: #c4dcf2;
}
.aw-rm-bar-track {
  position: relative;
  width: 100%;
  height: 8px;
  border-radius: 999px;
  background: #1c2a3a;
  border: 1px solid rgba(180, 224, 255, 0.26);
}
.aw-rm-bar-marker {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 8px;
  height: 8px;
  border-radius: 999px;
  background: #7be0c3;
  border: 1px solid #071620;
  transform: translate(-50%, -50%);
}
.aw-rm-sub {
  width: 100%;
  font-size: 10px;
  text-align: center;
  color: #c4dcf2;
}
.aw-rm-strip-legend {
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  font-size: 10px;
  color: #d8e6f5;
}
.aw-rm-strip-legend[hidden] {
  display: none;
}
.aw-rm-strip-swatches {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
}
.aw-rm-swatch-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.aw-rm-swatch-land {
  display: inline-block;
  width: 10px;
  height: 4px;
  border-radius: 2px;
  background: #3fd490;
}
.aw-rm-swatch-window {
  display: inline-block;
  width: 10px;
  height: 4px;
  border-radius: 2px;
  background: #5ce1ff;
  border-bottom: 1px dashed #dffaff;
}
.aw-rm-next-window {
  font-size: 10px;
  color: #9fd0ff;
}
.aw-rm-caption {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding-top: 5px;
  border-top: 1px solid rgba(180, 224, 255, 0.2);
  font-size: 10px;
  color: #d8e6f5;
}
.aw-rm-gen {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 10px;
  font-weight: 600;
  color: #9fd0ff;
  background: #162435;
  padding: 1px 5px;
  border-radius: 4px;
  max-width: 112px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.aw-rm-alt {
  font-weight: 600;
  color: #edf6ff;
  white-space: nowrap;
}
.aw-rm-habitat-meta {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 10px;
  color: #d8e6f5;
}
.aw-rm-habitat-class {
  font-weight: 700;
  color: #e6f4ff;
  white-space: nowrap;
}
.aw-rm-strip-status {
  color: #9fd0ff;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.aw-rm-zoom-bar {
  width: 100%;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 4px;
}
.aw-rm-zoom-btn {
  appearance: none;
  padding: 3px 4px;
  border-radius: 6px;
  border: 1px solid rgba(180, 224, 255, 0.32);
  background: #162435;
  color: #e6f3ff;
  font: inherit;
  font-size: 10px;
  font-weight: 600;
  cursor: pointer;
}
.aw-rm-zoom-btn:hover,
.aw-rm-zoom-btn:focus-visible {
  background: #223750;
  outline: 2px solid #8cd2ff;
  outline-offset: 1px;
}
.aw-rm-zoom-btn[aria-pressed="true"] {
  border-color: #7be0c3;
  background: #7be0c3;
  color: #071620;
  font-weight: 700;
}
.aw-rm-actions {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.aw-rm-copy-btn {
  appearance: none;
  width: 100%;
  padding: 4px 8px;
  border-radius: 7px;
  border: 1px solid #7dd3fc;
  background: #075985;
  color: #f8fafc;
  font: inherit;
  font-size: 10.5px;
  font-weight: 700;
  cursor: pointer;
}
.aw-rm-copy-btn:hover,
.aw-rm-copy-btn:focus-visible {
  background: #0369a1;
  outline: 2px solid #8cd2ff;
  outline-offset: 1px;
}
.aw-rm-copy-status {
  width: 100%;
  font-size: 10px;
  text-align: center;
  color: #bae6fd;
  min-height: 13px;
}
.aw-rm-copy-status:empty {
  display: none;
}
.aw-rm-pins-summary {
  width: 100%;
  font-size: 10px;
  font-weight: 600;
  text-align: center;
  color: #bae6fd;
  padding: 2px 4px;
  border-radius: 5px;
  background: rgba(22, 36, 53, 0.88);
}
.aw-rm-pins-summary[hidden] {
  display: none;
}
html.aw-clean .aw-rm-root,
body.aw-clean .aw-rm-root,
.aw-ui.aw-clean .aw-rm-root,
body:has(.aw-ui.aw-clean) .aw-rm-root,
.aw-clean .aw-rm-root {
  display: none;
}
@media (forced-colors: active) {
  .aw-rm-card,
  .aw-rm-mode-badge,
  .aw-rm-gen,
  .aw-rm-pins-summary {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border: 1px solid CanvasText;
  }
  .aw-rm-title,
  .aw-rm-readout,
  .aw-rm-sub,
  .aw-rm-habitat-class,
  .aw-rm-strip-status,
  .aw-rm-next-window,
  .aw-rm-alt,
  .aw-rm-copy-status {
    color: inherit;
  }
  .aw-rm-trigger,
  .aw-rm-trigger:hover,
  .aw-rm-zoom-btn,
  .aw-rm-zoom-btn:hover,
  .aw-rm-copy-btn,
  .aw-rm-copy-btn:hover {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border: 1px solid ButtonText;
  }
  .aw-rm-trigger:hover,
  .aw-rm-zoom-btn:hover,
  .aw-rm-copy-btn:hover {
    border-color: Highlight;
  }
  .aw-rm-trigger:disabled,
  .aw-rm-trigger:disabled:hover,
  .aw-rm-zoom-btn:disabled,
  .aw-rm-zoom-btn:disabled:hover,
  .aw-rm-copy-btn:disabled,
  .aw-rm-copy-btn:disabled:hover {
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-rm-zoom-btn[aria-pressed="true"],
  .aw-rm-zoom-btn[aria-pressed="true"]:hover,
  .aw-rm-zoom-btn[aria-pressed="true"]:focus-visible {
    forced-color-adjust: auto;
    background: Highlight;
    color: HighlightText;
    border: 1px solid Highlight;
  }
  .aw-rm-trigger:focus-visible,
  .aw-rm-zoom-btn:focus-visible,
  .aw-rm-copy-btn:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .aw-rm-trigger,
  .aw-rm-zoom-btn,
  .aw-rm-copy-btn,
  .aw-rm-bar-marker,
  .aw-rm-svg [data-marker="heading-cone"] {
    transition: none;
  }
}
`;function $(e){if(typeof e==`function`)try{e()}catch{}}function be(e){if(!e?.head||typeof e.createElement!=`function`)return()=>{};let t=!1;try{let n=Q.get(e)??0;if(Q.set(e,n+1),t=!0,!(typeof e.getElementById==`function`&&e.getElementById(he))){let t=e.createElement(`style`);t.id=he,t.textContent=ye,e.head.appendChild(t)}}catch{}return()=>{if(t){t=!1;try{let t=Math.max(0,(Q.get(e)??1)-1);t===0?(Q.delete(e),(typeof e.getElementById==`function`?e.getElementById(he):null)?.remove?.()):Q.set(e,t)}catch{}}}}function xe(e){try{let t=e?.readCurrentView?.(),n=e?.readLiveView?.(),r=n?.pos??t?.pos??{ts0:0,s:0,u:0,h:2},i=t&&typeof t.timeS==`number`&&Number.isFinite(t.timeS)?t.timeS:0,a=n?.look?.[0]??t?.look?.[0];return{pos:r,timeS:i,yawRad:typeof a==`number`&&Number.isFinite(a)?a:void 0}}catch{return{pos:{ts0:0,s:0,u:0,h:2},timeS:0}}}function Se(e,t,n,r){if(!e?.body||typeof e.createElement!=`function`)return null;try{let i=be(e),a=e.createElement(`div`);a.className=`aw-rm-root`,a.dataset.panel=`ring-minimap`;let o=e.createElement(`button`);o.type=`button`,o.className=`aw-rm-trigger`,o.setAttribute(`aria-expanded`,`true`),o.setAttribute(`aria-controls`,ge),o.setAttribute(`aria-keyshortcuts`,l),o.textContent=`Ring Map · ${l}`,o.addEventListener(`click`,t);let s=e.createElement(`div`);s.id=ge,s.className=`aw-rm-card`,s.setAttribute(`role`,`region`),s.setAttribute(`aria-label`,`Ringworld Orbital & O'Neill Cross-Section Mini-Map`);let c=e.createElement(`div`);c.className=`aw-rm-header`;let u=e.createElement(`h3`);u.className=`aw-rm-title`,u.textContent=`Orbital Map`;let f=e.createElement(`span`);f.className=`aw-rm-mode-badge`,f.textContent=`RING`,c.appendChild(u),c.appendChild(f),s.appendChild(c);let p=e.createElement(`div`);p.className=`aw-rm-habitat-meta`,p.dataset.minimapMeta=`habitat`;let m=e.createElement(`span`);m.className=`aw-rm-habitat-class`,m.dataset.minimapCaption=`habitat-class`,m.textContent=`Open Ring`;let h=e.createElement(`span`);h.className=`aw-rm-strip-status`,h.dataset.minimapCaption=`strip-status`,h.textContent=`Classic Ringworld`,p.appendChild(m),p.appendChild(h),s.appendChild(p);let g=[],_=e.createElement(`div`);_.className=`aw-rm-zoom-bar`,_.dataset.minimapZoomBar=`true`,_.setAttribute(`role`,`group`),_.setAttribute(`aria-label`,`Mini-map scale zoom`);let v=new Map;for(let t of d){let r=e.createElement(`button`);r.type=`button`,r.className=`aw-rm-zoom-btn`,r.dataset.minimapZoom=t.id,r.setAttribute(`aria-pressed`,t.id===`full`?`true`:`false`),r.textContent=t.label;let i=()=>n(t.id);r.addEventListener(`click`,i),g.push(()=>r.removeEventListener(`click`,i)),v.set(t.id,r),_.appendChild(r)}s.appendChild(_);let y=ee(e);s.appendChild(y.svg);let b=e.createElement(`div`);b.className=`aw-rm-readout`,b.textContent=`Az 0.0° · Day`,s.appendChild(b);let x=e.createElement(`div`);x.className=`aw-rm-strip-legend`,x.dataset.minimapLegend=`option-b`,x.hidden=!0;let S=e.createElement(`div`);S.className=`aw-rm-strip-swatches`;let C=e.createElement(`span`);C.className=`aw-rm-swatch-item`;let w=e.createElement(`span`);w.className=`aw-rm-swatch-land`,w.setAttribute(`aria-hidden`,`true`);let T=e.createElement(`span`);T.textContent=`Land`,C.appendChild(w),C.appendChild(T);let E=e.createElement(`span`);E.className=`aw-rm-swatch-item`;let D=e.createElement(`span`);D.className=`aw-rm-swatch-window`,D.setAttribute(`aria-hidden`,`true`);let O=e.createElement(`span`);O.textContent=`60° Glass`,E.appendChild(D),E.appendChild(O),S.appendChild(C),S.appendChild(E);let k=e.createElement(`div`);k.className=`aw-rm-next-window`,k.dataset.minimapCaption=`next-window`,x.appendChild(S),x.appendChild(k),s.appendChild(x);let A=e.createElement(`div`);A.className=`aw-rm-bar-wrap`;let j=e.createElement(`div`);j.className=`aw-rm-bar-labels`;let M=e.createElement(`span`);M.textContent=`-W/2 Rim`;let N=e.createElement(`span`);N.textContent=`+W/2 Rim`,j.appendChild(M),j.appendChild(N);let P=e.createElement(`div`);P.className=`aw-rm-bar-track`;let F=e.createElement(`div`);F.className=`aw-rm-bar-marker`,F.dataset.marker=`across-dot`,P.appendChild(F),A.appendChild(j),A.appendChild(P),s.appendChild(A);let I=e.createElement(`div`);I.className=`aw-rm-sub`,I.textContent=`Rim 0 m · 0 m AGL`,s.appendChild(I);let L=e.createElement(`div`);L.className=`aw-rm-caption`,L.dataset.minimapFooter=`caption`;let R=e.createElement(`span`);R.className=`aw-rm-gen`,R.dataset.minimapCaption=`generator`,R.textContent=`ring-v1`;let z=e.createElement(`span`);z.className=`aw-rm-alt`,z.dataset.minimapCaption=`altitude`,z.textContent=`0 m AGL`,L.appendChild(R),L.appendChild(z),s.appendChild(L);let B=e.createElement(`div`);B.className=`aw-rm-pins-summary`,B.dataset.minimapPinsSummary=`true`,B.setAttribute(`role`,`status`),B.setAttribute(`aria-live`,`polite`),B.hidden=!0,s.appendChild(B);let V=e.createElement(`div`);V.className=`aw-rm-actions`;let H=e.createElement(`button`);H.type=`button`,H.className=`aw-rm-copy-btn`,H.dataset.action=`copy-position-link`,H.setAttribute(`aria-label`,`Copy shareable position link`),H.textContent=`Copy Position Link`;let U=()=>r();H.addEventListener(`click`,U),g.push(()=>H.removeEventListener(`click`,U));let W=e.createElement(`div`);W.className=`aw-rm-copy-status`,W.dataset.minimapCopyStatus=`true`,W.setAttribute(`role`,`status`),W.setAttribute(`aria-live`,`polite`),V.appendChild(H),V.appendChild(W),s.appendChild(V);let G=e=>{let t=e,n=t.code===`KeyH`&&!t.altKey&&!t.shiftKey&&!t.ctrlKey&&!t.metaKey;t.code===`Escape`||n||t.altKey&&t.shiftKey&&!t.ctrlKey&&!t.metaKey&&t.code===`Digit5`||e.stopPropagation()};return a.addEventListener(`keydown`,G),a.appendChild(o),a.appendChild(s),e.body.appendChild(a),{root:a,trigger:o,card:s,titleEl:u,badgeEl:f,habitatClassEl:m,stripStatusEl:h,zoomButtons:v,diagram:y,readoutEl:b,stripLegendEl:x,nextWindowEl:k,barLeftLabel:M,barRightLabel:N,barMarker:F,subEl:I,genEl:R,altEl:z,pinsSummaryEl:B,copyStatusEl:W,remove(){$(()=>o.removeEventListener(`click`,t)),$(()=>a.removeEventListener(`keydown`,G));for(let e of g)$(e);v.clear(),$(()=>a.remove()),$(i)}}}catch{return null}}function Ce(e,t={}){let n=t&&typeof t==`object`&&!Array.isArray(t)?t:{},r=n.doc??(typeof document<`u`?document:void 0),i=n.win??(typeof window<`u`?window:void 0),a=typeof n.refreshMs==`number`&&Number.isFinite(n.refreshMs)&&n.refreshMs>=50?Math.min(6e4,Math.floor(n.refreshMs)):_e,s=!1,c=n.startOpen??!0,l=n.initialZoom&&d.some(e=>e.id===n.initialZoom)?n.initialZoom:`full`,f=e?.spec,p=null,m=[],h=new WeakSet,g=typeof n.nowMs==`function`?n.nowMs:()=>Date.now(),_=null,v=null,y=()=>{if(r&&typeof r.dispatchEvent==`function`)try{let e={active:!s,open:c,snapshot:p};typeof CustomEvent==`function`?r.dispatchEvent(new CustomEvent(u,{detail:e})):r.dispatchEvent({type:u,detail:e})}catch{}},b=e=>{if(!_)return;_.titleEl.textContent=e.isCylinder?`Cylinder Section`:`Orbital Map`,_.badgeEl.textContent=e.isCylinder?e.bandPairs>0?`${e.bandPairs}+${e.bandPairs} BAND`:`CYLINDER`:`RING`,_.habitatClassEl.textContent=e.habitatClass,_.stripStatusEl.textContent=e.isCylinder&&e.bandPairs>0?`${e.stripStatusLabel}${e.nearestSeamLabel?` · ${e.nearestSeamLabel}`:``}`:e.generatorLabel,_.stripStatusEl.setAttribute(`title`,e.generatorLabel);for(let[e,t]of _.zoomButtons.entries())t.setAttribute(`aria-pressed`,e===l?`true`:`false`);_.diagram.update(e,l,m);let t=me(m);_.pinsSummaryEl.textContent=t,_.pinsSummaryEl.hidden=t.length===0,_.readoutEl.textContent=e.isCylinder?`${e.stripLabel} · ${e.effectiveGravityG.toFixed(2)}g`:`${e.stripLabel} · ${e.lightingZone===`day`?`Sunlit`:e.lightingZone===`terminator`?`Terminator`:`Shadow`}`;let n=e.isCylinder&&e.bandPairs>0;_.stripLegendEl.hidden=!n,_.nextWindowEl.textContent=e.nextWindowLabel??``,_.barLeftLabel.textContent=e.isCylinder?`-W/2 Cap`:`-W/2 Rim`,_.barRightLabel.textContent=e.isCylinder?`+W/2 Cap`:`+W/2 Rim`,_.barMarker.style&&(_.barMarker.style.left=`${(e.acrossNorm*100).toFixed(1)}%`),_.subEl.textContent=`${e.acrossLabel} · ${e.altitudeLabel} AGL`,_.genEl.textContent=e.generatorId,_.genEl.setAttribute(`title`,`${e.generatorLabel} (${e.generatorId})`),_.altEl.textContent=A(e.altitudeM,e.isCylinder,e.effectiveGravityG)},x=()=>{if(s)return null;let t=f??e?.spec;if(!t)return null;m=Z(m,g());let{pos:n,timeS:r,yawRad:i}=xe(e),a=I(t,n,r,i);return p=a,c&&b(a),a},S=()=>{_&&(_.card.hidden=!c,_.trigger.setAttribute(`aria-expanded`,c?`true`:`false`)),c&&p&&b(p),y()},C=e=>{s||(c=!!e,c&&x(),S())},w=e=>{s||d.some(t=>t.id===e)&&(l=e,c&&p&&b(p),$(()=>o.event(`ring-minimap.zoom`,{zoom:l})))},T=e=>{!s&&_&&(_.copyStatusEl.textContent=e,v!==null&&($(()=>clearTimeout(v??void 0)),v=null),e&&typeof setTimeout==`function`&&(v=setTimeout(()=>{v=null,!s&&_&&(_.copyStatusEl.textContent=``)},ve),v.unref?.()))},E=async()=>{if(s)return!1;let t=f??e?.spec;if(!t)return!1;let{pos:a,yawRad:c}=xe(e),l=P({ringKey:typeof e?.address?.ring==`string`?e.address.ring:void 0,pathname:typeof i?.location?.pathname==`string`?i.location.pathname:void 0,search:typeof i?.location?.search==`string`?i.location.search:void 0,origin:typeof i?.location?.origin==`string`?i.location.origin:void 0,spec:t,pos:a,yawRad:c}),u=!1;try{if(typeof n.copyText==`function`)await n.copyText(l),u=!0;else if(typeof i?.navigator?.clipboard?.writeText==`function`)await i.navigator.clipboard.writeText(l),u=!0;else if(r?.body&&typeof r.createElement==`function`){let e=r.createElement(`textarea`);e.value=l,e.setAttribute(`readonly`,``),e.style.position=`fixed`,e.style.opacity=`0`,r.body.appendChild(e);try{e.select?.(),u=typeof r.execCommand==`function`&&!!r.execCommand(`copy`)}finally{e.remove?.()}}}catch{u=!1}return!s&&(T(u?`Position link copied.`:`Copy blocked — copy URL from address bar.`),$(()=>o.event(`ring-minimap.copy_position`,{ok:u})),u)};r&&(_=Se(r,()=>C(!c),e=>w(e),()=>{E()}));let D=t=>{if(s||!t||h.has(t))return;h.add(t);let n=f??e?.spec;if(!n)return;let r=g(),{pos:i}=xe(e),a=t.detail,o=fe(t.type,a,n,i,r);o&&(m=pe(m,o,r),c&&p&&b(p))};for(let e of re)r?.addEventListener?.(e,D),i?.addEventListener?.(e,D);let O=typeof e?.onRingChange==`function`?e.onRingChange(e=>{if(s||!e?.spec)return;f=e.spec,m=[];let t=x();t&&!c&&b(t),y()}):void 0,k=()=>{if(!r)return!1;try{return r.hidden===!0||r.visibilityState===`hidden`}catch{return!1}},j=typeof setInterval==`function`?setInterval(()=>{!s&&c&&!k()&&x()},a):null;j!==null&&j.unref?.();let M=e=>{!s&&r&&(c&&te(e,r)?(e.preventDefault(),C(!1),W(r)||$(()=>_?.trigger.focus?.())):ne(e,r)||(e.preventDefault(),C(!c)))};return i?.addEventListener(`keydown`,M,!0),x(),S(),$(()=>o.event(`ring-minimap.attach`,{mode:p?.mode??`orbital`})),{get open(){return c},get zoom(){return l},get snapshot(){return p},setOpen:C,setZoom:w,copyPositionLink:E,tacticalPins(){return m=Z(m,g()),m.map(e=>({...e,pos:{...e.pos}}))},refresh:x,stop(){if(!s){s=!0,c=!1,m=[],v!==null&&($(()=>clearTimeout(v??void 0)),v=null),j!==null&&$(()=>clearInterval(j)),$(O);for(let e of re)$(()=>r?.removeEventListener?.(e,D)),$(()=>i?.removeEventListener?.(e,D));$(()=>i?.removeEventListener(`keydown`,M,!0)),$(()=>_?.remove()),_=null,y()}}}}export{Ce as attachRingMinimap};