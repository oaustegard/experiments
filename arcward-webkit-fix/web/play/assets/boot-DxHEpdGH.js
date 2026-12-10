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
import{Kn as e,Tt as t,bt as n,un as r,wt as i,xt as a}from"./frame-yield-Ci6ZZjFz.js";import{O as o,dt as s,ht as c}from"./src-CBSex7a3.js";function l(e){return e&&typeof e==`object`&&!Array.isArray(e)&&typeof e.seed==`bigint`?Number(e.seed&4294967295n)>>>0:1369949137}function u(){let e=globalThis,t=e.AudioContext??e.webkitAudioContext;if(typeof t!=`function`)return null;try{return new t}catch{return null}}function d(t,n={}){let r=t&&typeof t==`object`&&!Array.isArray(t)?t:null,i=n&&typeof n==`object`&&!Array.isArray(n)?n:{},a=r?.atmosphere?.density,o=typeof a!=`number`||!Number.isFinite(a)||a<=.02,s=l(r),c=130+s%110,d=null,f=null,p=null,m=null,h=null,g=null,_=null,v=!1,y=!1,b=0,x=null,S=.38,C=()=>{if(!p||!d)return;let e=.5-.5*Math.cos(S*Math.PI*2),t=o?140+e*90:320+e*680;try{typeof p.frequency.setTargetAtTime==`function`?p.frequency.setTargetAtTime(t,d.currentTime,.25):p.frequency.value=t}catch{}},w=()=>{let e=[h,g,_];for(let t of e)if(t){try{t.stop()}catch{}try{t.disconnect()}catch{}}for(let e of[m,p,f])if(e)try{e.disconnect()}catch{}h=null,g=null,_=null,m=null,p=null,f=null};return{get playing(){return v},async start(){if(y)return!1;if(v)return!0;if(x)return x;let e=++b,t=(async()=>{if(!d||d.state===`closed`)try{d=typeof i.createContext==`function`?i.createContext():u()}catch{d=null}if(!d||y||e!==b)return!1;try{if(d.state===`suspended`&&typeof d.resume==`function`&&await d.resume(),y||e!==b||!d||d.state===`closed`)return!1;if(f=d.createGain(),f.gain.value=1e-4,f.connect(d.destination),p=d.createBiquadFilter(),p.type=`lowpass`,p.Q.value=o?2.2:.9,p.connect(f),typeof d.createBuffer==`function`&&typeof d.createBufferSource==`function`){let e=typeof d.sampleRate==`number`&&Number.isFinite(d.sampleRate)?d.sampleRate:44100,t=Math.max(8e3,Math.min(192e3,e)),n=Math.max(1,Math.min(Math.floor(t*2),96e3)),r=d.createBuffer(1,n,t),i=r.getChannelData(0),a=s||1,c=0,l=0;for(let e=0;e<n;e++){a=Math.imul(a,1664525)+1013904223>>>0;let t=(a/2147483648-1)*.35;c=.99*c+t*.06,l=.96*l+t*.14,i[e]=o?c*.25:(c+l)*.7}h=d.createBufferSource(),h.buffer=r,h.loop=!0,h.connect(p),h.start()}return typeof d.createOscillator==`function`&&(m=d.createGain(),m.gain.value=o?.18:.1,m.connect(p),g=d.createOscillator(),g.type=`sine`,g.frequency.value=c,g.connect(m),g.start(),_=d.createOscillator(),_.type=`triangle`,_.frequency.value=c*1.5,_.connect(m),_.start()),C(),typeof f.gain.setTargetAtTime==`function`?f.gain.setTargetAtTime(.22,d.currentTime,.35):f.gain.value=.22,v=!0,!0}catch{return w(),v=!1,!1}finally{e===b&&(x=null)}})();return x=t,t},stop(){b++,x=null,v&&=!1,w()},setDayFraction(t){typeof t==`number`&&Number.isFinite(t)&&(S=t>=0&&t<1?t===0?0:t:e(t,1),C())},dispose(){if(!y){if(y=!0,b++,x=null,v=!1,w(),d&&d.state!==`closed`&&typeof d.close==`function`)try{Promise.resolve(d.close()).catch(()=>{})}catch{}d=null}}}}function f(e){return typeof e==`number`&&Number.isFinite(e)?Math.max(0,Math.min(255,Math.round(e))):0}function p(e,t=1){let n=e?f(e.r):0,r=e?f(e.g):0,i=e?f(e.b):0,a=typeof t==`number`&&Number.isFinite(t)?Math.max(0,Math.min(1,t)):1;return a>=.999?`rgb(${n}, ${r}, ${i})`:`rgba(${n}, ${r}, ${i}, ${a.toFixed(3)})`}function m(e){let t=e*73244475+2654435769>>>0;return t=Math.imul(t^t>>>16,73244475)>>>0,t=(t^t>>>16)>>>0,t/4294967296}function h(e,t,n,r){if(!e||!r||typeof r!=`object`||Array.isArray(r)||!r.sky||!r.summary||typeof t!=`number`||typeof n!=`number`||!Number.isFinite(t)||!Number.isFinite(n)||t<=0||n<=0)return!1;let i=typeof r.azimuthDeg==`number`&&Number.isFinite(r.azimuthDeg)?r.azimuthDeg:0,a=typeof r.dayFraction==`number`&&Number.isFinite(r.dayFraction)?r.dayFraction:.38,o=typeof r.summary.sunVisible==`number`&&Number.isFinite(r.summary.sunVisible)?Math.max(0,Math.min(1,r.summary.sunVisible)):.5,s=typeof r.sky.starVisibility==`number`&&Number.isFinite(r.sky.starVisibility)?Math.max(0,Math.min(1,r.sky.starVisibility)):0,c=n*.64,l=e.createLinearGradient(0,0,0,c);if(l.addColorStop(0,p(r.sky.zenith)),l.addColorStop(.55,p(r.sky.mid)),l.addColorStop(1,p(r.sky.horizon)),e.fillStyle=l,e.fillRect(0,0,t,n),s>.08){let n=i/360*t;for(let r=0;r<90;r++){let i=((m(r*3+1)*t-n)%t+t)%t,a=m(r*3+2)*c*.92,o=(.3+.7*m(r*3+3))*s,l=o>.72?1.5:1;e.fillStyle=`rgba(235, 244, 255, ${o.toFixed(3)})`,e.fillRect(i,a,l,l)}}let u=t*(.5+.24*Math.sin((a-.5)*Math.PI*2)),d=c*(.28+.25*(1-o));if(o>.02){let i=Math.max(2.5,Math.min(t,n)*(.18+.14*o)),a=Math.min(2,i*.5),s=e.createRadialGradient(u,d,a,u,d,i);s.addColorStop(0,p(r.sky.starTint,.95)),s.addColorStop(.25,p(r.sky.starTint,.42*o)),s.addColorStop(1,p(r.sky.starTint,0)),e.fillStyle=s,e.fillRect(u-i,d-i,i*2,i*2)}let f=i*Math.PI/180,h=Math.sin(f)*t*.26,g=t*.36,_=n*.08,v=Array.isArray(r.arch)?r.arch:[];if(v.length>=2)for(let n=0;n<v.length-1;n++){let r=v[n],i=v[n+1];if(!r||!i)continue;let a=t*.5+r.t*g+h*r.elevation,o=c-r.elevation*(c-_),s=t*.5+i.t*g+h*i.elevation,l=c-i.elevation*(c-_),u=Math.max(3,Math.min(28,t*.018*r.widthNorm)),d=.22+.78*Math.min(1,r.elevation*1.6);e.strokeStyle=p({r:Math.round(r.color.r*(.32+.68*r.sunlit)),g:Math.round(r.color.g*(.34+.66*r.sunlit)),b:Math.round(r.color.b*(.4+.6*r.sunlit))},d*.9),e.lineWidth=u,e.lineCap=`butt`,e.beginPath(),e.moveTo(a,o),e.lineTo(s,l),e.stroke()}let y=Array.isArray(r.horizon)?r.horizon:[];if(y.length>=2){let r=.3+.7*o;e.beginPath(),e.moveTo(0,n);for(let r=0;r<y.length;r++){let i=y[r];if(!i)continue;let a=i.x*t,o=Math.max(-n*.08,Math.min(n*.22,i.relHeightM/700*n*.16));e.lineTo(a,c-o)}e.lineTo(t,n),e.closePath();let i=e.createLinearGradient(0,c-n*.12,0,n),a=y[Math.floor(y.length/2)]?.color??{r:70,g:108,b:68};i.addColorStop(0,p({r:Math.round(a.r*r),g:Math.round(a.g*r),b:Math.round(a.b*r)})),i.addColorStop(1,p({r:Math.round(a.r*r*.42),g:Math.round(a.g*r*.46),b:Math.round(a.b*r*.52)})),e.fillStyle=i,e.fill();for(let r=0;r<y.length-1;r++){let i=y[r],a=y[r+1];if(!i||!a||!i.water)continue;let s=i.x*t,l=a.x*t;e.fillStyle=`rgba(38, 108, 168, ${(.35+.35*o).toFixed(3)})`,e.fillRect(s,c+2,Math.max(1,l-s+1),n-c)}}let b=Array.isArray(r.landmarks)?r.landmarks:[];e.font=`600 11px ui-monospace, SFMono-Regular, Menlo, monospace`,e.textAlign=`center`;for(let n=0;n<b.length;n++){let r=b[n];if(!r||!Number.isFinite(r.relAngleDeg)||Math.abs(r.relAngleDeg)>52)continue;let i=t*(.5+r.relAngleDeg/110),a=c-18-n%2*14;e.fillStyle=`rgba(255, 255, 255, 0.88)`,e.beginPath(),e.arc(i,c-4,3,0,Math.PI*2),e.fill(),e.fillStyle=`rgba(12, 18, 28, 0.72)`;let o=`${r.kind} · ${r.distKm} km`,s=Math.max(66,o.length*6.8+10);e.fillRect(i-s*.5,a-11,s,15),e.fillStyle=`rgba(236, 245, 255, 0.95)`,e.fillText(o,i,a)}return!0}var g=n(),_=180/Math.PI,v=Math.PI/180,y=new WeakMap,b=new WeakMap;function x(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=y.get(e);if(t)return t;try{return t=c(e),y.set(e,t),t}catch{return null}}function S(e,t,n,r){let i=`${Math.round(n.ts0)}:${Math.round(n.s/64)}:${Math.round(n.u/64)}:${Math.round(r)}`,a=b.get(e);if(a&&a.key===i)return a.features;try{let a=o(t,n,r),s=Array.isArray(a)?a:[];return b.set(e,{key:i,features:s}),s}catch{return[]}}function C(e){return Number.isFinite(e)?Math.max(0,Math.min(1,e)):0}function w(e,t,n){return e+(t-e)*n}function T(e,t,n){let r=C(n);return{r:Math.round(w(e.r,t.r,r)),g:Math.round(w(e.g,t.g,r)),b:Math.round(w(e.b,t.b,r))}}function E(e){switch(e){case`white`:case`F`:return{r:235,g:244,b:255};case`yellow`:case`G`:return{r:255,g:247,b:224};case`orange`:case`K`:return{r:255,g:214,b:162};case`red`:case`M`:return{r:255,g:164,b:122};case`binary`:return{r:245,g:238,b:255};default:return{r:255,g:242,b:215}}}function D(e,t,n){let r=Number.isFinite(e.atmosphere?.density)?C(e.atmosphere.density):1,i=E(e.star?.starClass??`yellow`);if(r<=.02)return{zenith:{r:4,g:6,b:14},mid:{r:8,g:12,b:24},horizon:{r:18,g:24,b:42},starTint:i,starVisibility:1};let a=C(t),o=4*a*(1-a),s={r:7,g:12,b:28},c={r:14,g:22,b:46},l={r:24,g:36,b:64},u={r:30,g:82,b:168},d={r:84,g:148,b:216},f={r:180,g:214,b:238},p={r:Math.min(255,Math.round(w(220,i.r,.5))),g:Math.round(w(110,i.g*.72,.5)),b:Math.round(w(82,i.b*.55,.4))},m=T(s,u,a),h=T(c,d,a),g=T(l,f,a);g=T(g,p,o*.85),h=T(h,p,o*.3);let _=1-Math.min(1,r);_>.05&&(m=T(m,{r:5,g:8,b:18},_*.75),h=T(h,{r:12,g:20,b:40},_*.5));let v=C(1-a*.92*Math.min(1,r+.1)+(n<.2||n>.8?.1:0));return{zenith:m,mid:h,horizon:g,starTint:i,starVisibility:v}}function O(e=``){let t=typeof e==`string`?e:``;return/iPhone|iPad|iPod/i.test(t)?`Preview mode (no WebGPU on this device). Open this link in Safari 26+ or desktop Chrome/Edge for the full real-time 3D Ringworld.`:/Firefox/i.test(t)?`Preview mode (WebGPU disabled in this Firefox profile). Open in Chrome, Edge, or Firefox Nightly with WebGPU enabled for the full 3D world.`:/Safari/i.test(t)&&!/Chrome|Chromium|Edg/i.test(t)?`Preview mode (WebGPU unavailable in this Safari version). Update Safari or open this link in Chrome/Edge for the full 3D Ringworld.`:`Interactive Ringworld Preview (pure CPU + Web Audio — zero WebGPU required). Open on a WebGPU-capable Chrome, Edge, or Safari browser for full real-time 3D exploration.`}function k(e){let t=e.atmosphere?.density;return!Number.isFinite(t)||t<=.02?`Vacuum`:t<.35?`Thin (${(t*100).toFixed(0)}%)`:t<=1.35?`Breathable (${t.toFixed(2)} atm)`:`Dense (${t.toFixed(2)} atm)`}function A(e){return e===0?0:e}function j(t,n){if(!t||typeof t!=`object`||Array.isArray(t)||typeof n!=`number`||!Number.isFinite(n)||n<=0)return 0;let r=typeof t.ts0==`number`&&Number.isFinite(t.ts0)?t.ts0:0,i=typeof t.s==`number`&&Number.isFinite(t.s)?t.s:0;if(Math.abs(r)<=0x9184e72a000&&Math.abs(i)<=0x38d7ea4c68000){let t=r*64+i;if(Number.isFinite(t))return A(e(t,n))}let a=n/64,o=e(Number.isFinite(a)&&a>0&&Number.isInteger(a)?e(r,a)*64:e(r,n)*64,n)+e(i,n);return Number.isFinite(o)?A(e(o,n)):0}function M(t,n,r){let i=j(t,r),a=j(n,r),o=e(a-i,r);return o>r*.5&&(o-=r),A(o)}function N(n,r={}){let o=n&&typeof n==`object`&&!Array.isArray(n)?n:{},c=r&&typeof r==`object`&&!Array.isArray(r)?r:{},l=typeof o.circumferenceM==`number`&&Number.isFinite(o.circumferenceM)&&o.circumferenceM>0?o.circumferenceM:1e7,u=typeof o.widthM==`number`&&Number.isFinite(o.widthM)&&o.widthM>0?o.widthM:1e5,d=typeof o.radiusM==`number`&&Number.isFinite(o.radiusM)&&o.radiusM>0?o.radiusM:l/(2*Math.PI),f=typeof c.azimuthDeg==`number`&&Number.isFinite(c.azimuthDeg)?A(e(c.azimuthDeg,360)):0,p=c.pos,m=p&&typeof p==`object`&&!Array.isArray(p)&&typeof p.ts0==`number`&&typeof p.s==`number`&&typeof p.u==`number`&&typeof p.h==`number`&&Number.isFinite(p.ts0)&&Number.isFinite(p.s)&&Number.isFinite(p.u)&&Number.isFinite(p.h)?p:{ts0:12,s:16,u:0,h:120},h=j(m,l),y=e(h/l,1),b=Math.max(-.95,Math.min(.95,m.u/(u*.5))),w=typeof c.dayFraction==`number`&&Number.isFinite(c.dayFraction)?A(e(c.dayFraction,1)):.38,T=.85;try{let n=t(o,h,w);if(Number.isFinite(n)){let t=a(o,h,n);Number.isFinite(t)&&(w=A(e(t,1))),i(o,h,m.u,n,g),Number.isFinite(g.sunVisible)&&(T=C(g.sunVisible))}}catch{}let E=c.ctx===void 0?x(o):c.ctx,N=typeof c.archSamples==`number`&&Number.isFinite(c.archSamples)?c.archSamples:64,P=Math.max(16,Math.min(128,Math.floor(N))),F=[];for(let t=0;t<P;t++){let n=t/(P-1)*2-1,r=Math.max(0,Math.cos(n*Math.PI*.48)),i=e(y+.5+n*.42,1),a=82,o=128,c=158;if(E)try{let e=s(E,i,b*.5);a=Math.round(C(e.albedo[0])*255),o=Math.round(C(e.albedo[1])*255),c=Math.round(C(e.albedo[2])*255)}catch{}let l=Math.cos((i*8+w)*Math.PI*2),u=C(.35+.65*Math.max(0,l*.5+.5)),d=.25+.75*(1-r*.65);F.push({t:n,elevation:r,widthNorm:d,color:{r:a,g:o,b:c},sunlit:u})}let I=typeof c.horizonSamples==`number`&&Number.isFinite(c.horizonSamples)?c.horizonSamples:96,L=Math.max(24,Math.min(256,Math.floor(I))),R=[],z=Math.min(24e3,Math.max(2500,u*.04)),B=E?(()=>{try{return s(E,y,b).heightM}catch{return 0}})():0;for(let t=0;t<L;t++){let n=t/(L-1),r=(f+(n-.5)*110)*v,i=Math.cos(r)*z,a=Math.sin(r)*z,o=e((h+i)/l,1),c=Math.max(-.98,Math.min(.98,(m.u+a)/(u*.5))),d=0,p=!1,g={r:74,g:112,b:68};if(E)try{let e=s(E,o,c);d=Number.isFinite(e.heightM)?e.heightM-B:0,p=!!e.water,g={r:Math.round(C(e.albedo[0])*255),g:Math.round(C(e.albedo[1])*255),b:Math.round(C(e.albedo[2])*255)}}catch{}R.push({x:n,relHeightM:d,water:p,color:g})}let V=[];if(E){let t=S(o,E,m,Math.min(16e3,Math.max(4e3,u*.05)));for(let n=0;n<t.length;n++){let r=t[n];if(!r?.pos)continue;let i=M(m,r.pos,l),a=r.pos.u-m.u,o=i*i+a*a,s=Number.isFinite(o)?Math.sqrt(o):1/0;if(!Number.isFinite(s))continue;let c=A(e(Math.atan2(a,i)*_,360)),u=(c-f)%360;u<=-180&&(u+=360),u>180&&(u-=360),V.push({id:`${r.kind}:${r.id}`,kind:r.kind,distKm:A(Math.round(s/1e3*10)/10),bearingDeg:A(Math.round(c*10)/10),relAngleDeg:A(Math.round(u*10)/10),elevM:Number.isFinite(r.pos.h)?A(Math.round(r.pos.h)):0})}V.sort((e,t)=>e.distKm-t.distKm||e.id.localeCompare(t.id)),V.length>6&&(V.length=6)}let H={name:typeof o.name==`string`&&o.name?o.name:`Unnamed Ring`,ringClass:typeof o.ringClass==`string`?o.ringClass:`ring`,radiusKm:Math.round(d/1e3),circumferenceKm:Math.round(l/1e3),widthKm:Math.round(u/1e3),gravityG:typeof o.gravityG==`number`&&Number.isFinite(o.gravityG)?Math.round(o.gravityG*100)/100:1,starClass:o.star?.starClass??`G`,lightKind:o.light?.kind??`squares`,atmosphereLabel:k(o),oceanPct:typeof o.oceanFraction==`number`&&Number.isFinite(o.oceanFraction)?Math.round(C(o.oceanFraction)*100):50,condition:typeof o.condition==`string`?o.condition:`pristine`,dayFraction:A(Math.round(w*1e3)/1e3),sunVisible:A(Math.round(T*100)/100)};return{summary:H,sky:D(o,T,w),arch:F,horizon:R,landmarks:V,azimuthDeg:A(Math.round(f*10)/10),dayFraction:H.dayFraction,webGpuGuidance:O(c.userAgent)}}var P=`aw-preview-fallback-style`,F=new WeakMap,I=`
.aw-preview-fallback {
  position: fixed;
  inset: 0;
  z-index: 42;
  display: flex;
  flex-direction: column;
  background: #080d18;
  color: #edf4ff;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  box-sizing: border-box;
}
.aw-preview-fallback[hidden] { display: none; }
.aw-preview-stage {
  position: relative;
  flex: 1 1 auto;
  min-height: 240px;
  overflow: hidden;
  cursor: grab;
  touch-action: none;
}
.aw-preview-stage:active { cursor: grabbing; }
.aw-preview-canvas {
  display: block;
  width: 100%;
  height: 100%;
}
.aw-preview-header {
  position: absolute;
  top: 12px;
  left: 12px;
  right: 12px;
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
  pointer-events: none;
}
.aw-preview-badge {
  pointer-events: auto;
  background: rgba(8, 14, 26, 0.82);
  border: 1px solid rgba(173, 206, 255, 0.28);
  border-radius: 10px;
  padding: 10px 14px;
  max-width: min(460px, calc(100dvw - 96px));
  backdrop-filter: blur(8px);
  box-sizing: border-box;
}
.aw-preview-title {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  letter-spacing: 0.02em;
}
.aw-preview-subtitle {
  margin: 4px 0 0;
  font-size: 12px;
  line-height: 1.4;
  color: #bfd4f2;
}
.aw-preview-dock {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 16px;
  padding: 12px 16px;
  background: rgba(10, 16, 28, 0.96);
  border-top: 1px solid rgba(173, 206, 255, 0.22);
  box-sizing: border-box;
}
.aw-preview-stats {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 14px;
  font-size: 12px;
  color: #cde0fa;
}
.aw-preview-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.aw-preview-btn {
  min-height: 38px;
  padding: 6px 12px;
  border-radius: 8px;
  border: 1px solid rgba(173, 206, 255, 0.35);
  background: rgba(25, 42, 72, 0.9);
  color: #f4f8ff;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  pointer-events: auto;
  box-sizing: border-box;
}
.aw-preview-btn:hover { background: rgba(42, 68, 114, 0.95); }
.aw-preview-btn[aria-pressed="true"] {
  background: rgba(46, 132, 108, 0.95);
  border-color: rgba(132, 240, 205, 0.7);
}
.aw-preview-btn:focus-visible,
.aw-preview-range:focus-visible {
  outline: 2px solid #8ac7ff;
  outline-offset: 2px;
}
.aw-preview-slider-wrap {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: #d6e6ff;
}
.aw-preview-status {
  font-size: 12px;
  color: #9ed8ff;
  min-width: 120px;
}
@media (max-width: 600px) {
  .aw-preview-badge { max-width: calc(100dvw - 24px); }
  .aw-preview-dock { padding: 10px 12px max(10px, env(safe-area-inset-bottom, 0px)); }
  .aw-preview-btn { min-height: 36px; }
}
@media (forced-colors: active) {
  .aw-preview-badge,
  .aw-preview-dock,
  .aw-preview-btn,
  .aw-preview-btn:hover,
  .aw-preview-btn[aria-pressed="true"] {
    forced-color-adjust: auto;
    border: 1px solid ButtonText;
    background: Canvas;
    color: CanvasText;
  }
  .aw-preview-btn:focus-visible,
  .aw-preview-range:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`;function L(e){let t=F.get(e)??0;if(F.set(e,t+1),e.getElementById?.(`aw-preview-fallback-style`))return;let n=e.createElement(`style`);n.id=P,n.textContent=I,(e.head??e.documentElement)?.appendChild?.(n)}function R(e){if(!e)return;let t=F.get(e)??0,n=t>0?t-1:0;if(n>0)F.set(e,n);else{F.delete(e);try{e.getElementById?.(P)?.remove?.()}catch{}}}function z(e,t){let n=e=>{if(!e||typeof e!=`object`)return!1;let t=e;if(t.isContentEditable===!0)return!0;if(typeof t.tagName==`string`){let e=t.tagName.toUpperCase();if(e===`INPUT`||e===`TEXTAREA`||e===`SELECT`)return!0}if(typeof t.getAttribute==`function`){let e=t.getAttribute(`contenteditable`);if(e===``||e===`true`||e===`plaintext-only`)return!0;let n=t.getAttribute(`role`);if(n===`textbox`||n===`combobox`||n===`searchbox`)return!0}return!1};if(n(e.target))return!0;if(typeof e.composedPath==`function`)try{for(let t of e.composedPath())if(n(t))return!0}catch{}if(t)try{if(n(t.activeElement)||t.querySelector?.(`dialog[open], [aria-modal="true"]:not([hidden])`))return!0}catch{}return!1}function B(e){if(typeof e!=`number`||!Number.isFinite(e))return`00:00`;let t=Math.round((e%1+1)%1*24*60)%1440;return`${String(Math.floor(t/60)).padStart(2,`0`)}:${String(t%60).padStart(2,`0`)}`}function V(e){let t=e&&typeof e==`object`&&!Array.isArray(e)?e:{},n=t.container?.ownerDocument??globalThis.document;L(n);let i=!0,a=t.spec,o=t.pos,s=typeof t.dayFraction==`number`&&Number.isFinite(t.dayFraction)?t.dayFraction:.38,c=typeof t.azimuthDeg==`number`&&Number.isFinite(t.azimuthDeg)?t.azimuthDeg:0,l=!1,u=!0,f=e=>{if(typeof t.createAcousticPlayer==`function`)try{return t.createAcousticPlayer(e)}catch{}return d(e)},p=f(a),m=n.createElement(`section`);m.className=`aw-preview-fallback`,m.dataset.panel=`preview-fallback`,m.setAttribute(`role`,`region`),m.setAttribute(`aria-label`,`Interactive Ringworld Preview and Acoustic Postcard`);let g=n.createElement(`div`);g.className=`aw-preview-stage`,g.tabIndex=0,g.setAttribute(`aria-label`,`Ringworld panoramic horizon (drag or use arrow keys to pan)`);let _=n.createElement(`canvas`);_.className=`aw-preview-canvas`,g.appendChild(_);let v=n.createElement(`div`);v.className=`aw-preview-header`;let y=n.createElement(`div`);y.className=`aw-preview-badge`;let b=n.createElement(`h2`);b.className=`aw-preview-title`;let x=n.createElement(`p`);x.className=`aw-preview-subtitle`,y.appendChild(b),y.appendChild(x),v.appendChild(y);let S=null;t.closable&&(S=n.createElement(`button`),S.type=`button`,S.className=`aw-preview-btn`,S.textContent=`Close Preview (Esc)`,v.appendChild(S)),g.appendChild(v),m.appendChild(g);let C=n.createElement(`div`);C.className=`aw-preview-dock`;let w=n.createElement(`div`);w.className=`aw-preview-stats`,C.appendChild(w);let T=n.createElement(`div`);T.className=`aw-preview-controls`;let E=n.createElement(`label`);E.className=`aw-preview-slider-wrap`;let D=n.createElement(`span`),O=n.createElement(`input`);O.type=`range`,O.className=`aw-preview-range`,O.min=`0`,O.max=`1000`,O.step=`1`,O.value=String(Math.round((s%1+1)%1*1e3)),O.setAttribute(`aria-label`,`Ring local time of day`),E.appendChild(D),E.appendChild(O),T.appendChild(E);let k=n.createElement(`button`);k.type=`button`,k.className=`aw-preview-btn`,k.setAttribute(`aria-pressed`,`false`),k.textContent=`Listen to Soundscape`,T.appendChild(k);let A=n.createElement(`button`);A.type=`button`,A.className=`aw-preview-btn`,A.textContent=`Copy Ring Link`,T.appendChild(A);let j=n.createElement(`span`);j.className=`aw-preview-status`,j.setAttribute(`aria-live`,`polite`),T.appendChild(j),C.appendChild(T),m.appendChild(C),(t.container??n.body)?.appendChild(m);let M=N(a,{dayFraction:s,azimuthDeg:c,pos:o,userAgent:t.userAgent??globalThis.navigator?.userAgent??``}),P=()=>{if(l)return;M=N(a,{dayFraction:s,azimuthDeg:c,pos:o,userAgent:t.userAgent??globalThis.navigator?.userAgent??``});let e=M.summary;for(b.textContent=`${e.name} · ${e.ringClass.toUpperCase()} Ring`,x.textContent=M.webGpuGuidance,D.textContent=`Time ${B(M.dayFraction)}`;w.firstChild;)w.removeChild(w.firstChild);let r=[`Radius ${e.radiusKm.toLocaleString()} km`,`Width ${e.widthKm.toLocaleString()} km`,`Gravity ${e.gravityG}g`,`Star ${e.starClass} (${e.lightKind})`,`Air: ${e.atmosphereLabel}`,`Ocean ${e.oceanPct}%`,`Bearing ${Math.round(M.azimuthDeg)}°`,M.landmarks.length>0?`Nearest: ${M.landmarks[0]?.kind} (${M.landmarks[0]?.distKm} km)`:`Open horizon`];for(let e of r){let t=n.createElement(`span`);t.textContent=e,w.appendChild(t)}let i=typeof g.getBoundingClientRect==`function`?g.getBoundingClientRect():{width:960,height:480},u=Math.max(320,Math.round(i.width||960)),d=Math.max(200,Math.round(i.height||480));_.width!==u&&(_.width=u),_.height!==d&&(_.height=d);try{let e=typeof _.getContext==`function`?_.getContext(`2d`):null;e&&h(e,u,d,M)}catch{}},F=!1,I=0,V=e=>{F=!0,I=e.clientX},H=e=>{if(!F)return;let t=e.clientX-I;I=e.clientX,c=((c-t*.25)%360+360)%360,P()},U=()=>{F=!1},W=e=>{e.key===`ArrowLeft`?(e.preventDefault(),c=((c-10)%360+360)%360,P()):e.key===`ArrowRight`&&(e.preventDefault(),c=((c+10)%360+360)%360,P())},G=()=>{let e=Number(O.value);Number.isFinite(e)&&(s=Math.max(0,Math.min(1,e/1e3)),p.setDayFraction(s),P())},K=()=>{if(!l){if(p.playing){try{p.stop()}catch{}k.setAttribute(`aria-pressed`,`false`),k.textContent=`Listen to Soundscape`,j.textContent=`Soundscape paused.`}else Promise.resolve().then(()=>p.start()).then(e=>{l||(k.setAttribute(`aria-pressed`,e?`true`:`false`),k.textContent=e?`Mute Soundscape`:`Audio Unavailable`,j.textContent=e?`Playing ring soundscape.`:`Web Audio unavailable here.`)},()=>{l||(k.setAttribute(`aria-pressed`,`false`),k.textContent=`Audio Unavailable`,j.textContent=`Web Audio unavailable here.`)})}},q=()=>{if(l)return;let e=typeof t.shareUrl==`string`?t.shareUrl:``;if(!e)try{e=globalThis.location?.href??``}catch{e=``}let n=globalThis.navigator?.clipboard;if(e&&n&&typeof n.writeText==`function`)try{Promise.resolve(n.writeText(e)).then(()=>{l||(j.textContent=`Ring link copied!`)},()=>{l||(j.textContent=`Copy from address bar.`)})}catch{l||(j.textContent=`Copy from address bar.`)}else j.textContent=`Copy link from your address bar.`},J=()=>{Q.stop();try{t.onClose?.()}catch{}},Y=e=>{!l&&t.closable&&(!e||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||e.key===`Escape`&&(z(e,n)||(e.preventDefault?.(),J())))},X=()=>{P()},Z=e=>{try{e()}catch{}};Z(()=>g.addEventListener(`pointerdown`,V)),Z(()=>globalThis.addEventListener?.(`pointermove`,H)),Z(()=>globalThis.addEventListener?.(`pointerup`,U)),Z(()=>g.addEventListener(`keydown`,W)),Z(()=>O.addEventListener(`input`,G)),Z(()=>k.addEventListener(`click`,K)),Z(()=>A.addEventListener(`click`,q)),Z(()=>S?.addEventListener(`click`,J)),Z(()=>globalThis.addEventListener?.(`keydown`,Y,!0)),Z(()=>globalThis.addEventListener?.(`resize`,X)),P();try{r.event(`fallback.preview.mount`,{ringClass:M.summary.ringClass,closable:!!t.closable})}catch{}let Q={element:m,get active(){return u},setRing(e,t){if(l||!e||typeof e!=`object`||Array.isArray(e))return;a=e,t&&(o=t);let n=p.playing;Z(()=>p.dispose()),p=f(a),n&&Promise.resolve().then(()=>p.start()).catch(()=>{}),P()},setDayFraction(e){!l&&typeof e==`number`&&Number.isFinite(e)&&(s=(e%1+1)%1,O.value=String(Math.round(s*1e3)),Z(()=>p.setDayFraction(s)),P())},setAzimuthDeg(e){!l&&typeof e==`number`&&Number.isFinite(e)&&(c=(e%360+360)%360,P())},getData(){return M},stop(){l||(l=!0,u=!1,Z(()=>p.dispose()),Z(()=>g.removeEventListener(`pointerdown`,V)),Z(()=>globalThis.removeEventListener?.(`pointermove`,H)),Z(()=>globalThis.removeEventListener?.(`pointerup`,U)),Z(()=>g.removeEventListener(`keydown`,W)),Z(()=>O.removeEventListener(`input`,G)),Z(()=>k.removeEventListener(`click`,K)),Z(()=>A.removeEventListener(`click`,q)),Z(()=>S?.removeEventListener(`click`,J)),Z(()=>globalThis.removeEventListener?.(`keydown`,Y,!0)),Z(()=>globalThis.removeEventListener?.(`resize`,X)),Z(()=>m.remove()),i&&(i=!1,R(n)))}};return Q}function H(e){if(!e?.spec)return null;let t,n=()=>{let e=t;t=void 0;try{e?.()}catch{}},r=V({spec:e.spec,closable:!0,onClose:n});try{t=e.onRingChange?.(e=>{e?.spec&&r.setRing(e.spec)})}catch{t=void 0}let i=r.stop.bind(r);return{element:r.element,get active(){return r.active},setRing:r.setRing.bind(r),setDayFraction:r.setDayFraction.bind(r),setAzimuthDeg:r.setAzimuthDeg.bind(r),getData:r.getData.bind(r),stop(){n(),i()}}}export{H as attachPreviewFallback};