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
import{G as e,H as t,U as n,W as r}from"./frame-yield-Ci6ZZjFz.js";var i=1e3,a=60;function o(e){if(!Number.isFinite(e))return 0;let t=Math.round(e*100)/100;return t===0?0:t}function s(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function c(e,t){let n=e.length;return n===0?0:e[Math.min(n-1,Math.max(0,Math.ceil(n*t)-1))]??0}var l=class{#e=new Float64Array(300);#t=[];#n=new Map;#r=0;#i=0;#a=0;#o=null;#s=null;pushFrame(e){return!Number.isFinite(e)||e<=0||e>i?!1:(this.#e[this.#r]=e,this.#r=(this.#r+1)%300,this.#i<300&&this.#i++,!0)}recordLongTask(e){!Number.isFinite(e)||e<=0||this.#a++}recordObsRecord(e){if(!e||typeof e!=`object`||Array.isArray(e))return;let t=e;if(s(t,`k`)!==`hist`)return;let n=s(t,`n`);if(typeof n!=`string`)return;let r=s(t,`p50`),i=s(t,`p95`),a=typeof r==`number`&&Number.isFinite(r)&&r>=0?r:null,c=typeof i==`number`&&Number.isFinite(i)&&i>=0?i:null;if(a!==null&&c!==null){if(n===`render.frame`)this.#o=a,this.#s=c;else if(n.startsWith(`gpu.`)){let e=n.slice(4);if(!e||e.length>64||!this.#n.has(e)&&this.#n.size>=64)return;let r=s(t,`count`);this.#n.set(e,{pass:e,p50Ms:o(a),p95Ms:o(c),count:typeof r==`number`&&Number.isFinite(r)&&r>=0?r:0})}}}reset(){this.#e.fill(0),this.#r=0,this.#i=0,this.#a=0,this.#o=null,this.#s=null,this.#n.clear()}snapshot(e={}){let t=e&&typeof e==`object`&&!Array.isArray(e)?e:{},n=s(t,`tsIso`),r=s(t,`ring`),i=this.#i,l=this.#t;l.length=i;let u=0,d=0,f=0,p=(this.#r-i+300)%300;for(let e=0;e<i;e++){let t=this.#e[(p+e)%300]??0;l[e]=t,u+=t,t>d&&(d=t),t>20&&f++}l.sort((e,t)=>e-t);let m=c(l,.5),h=c(l,.95),g=c(l,.99),_=i>0?u/i:0,ee=m>.1?Math.min(240,1e3/m):0,v=Math.min(i,a),y=(this.#r-v+300)%300,b=Array(v);for(let e=0;e<v;e++)b[e]=o(this.#e[(y+e)%300]??0);let x=[...this.#n.values()].sort((e,t)=>t.p50Ms-e.p50Ms||(e.pass<t.pass?-1:1)),S=0,C=0;for(let e of x)S+=e.p50Ms,C+=e.p95Ms;return{tsIso:typeof n==`string`&&n.length>0?n:new Date().toISOString(),ring:typeof r==`string`&&r.length>0?r:`unknown`,sampleCount:i,capacity:300,fpsEst:o(ee),p50Ms:o(m),p95Ms:o(h),p99Ms:o(g),meanMs:o(_),worstMs:o(d),hitchCount:f,hitchThresholdMs:20,longTaskCount:this.#a,renderCpuP50Ms:this.#o===null?null:o(this.#o),renderCpuP95Ms:this.#s===null?null:o(this.#s),gpuSumP50Ms:o(S),gpuSumP95Ms:o(C),passes:x,sparklineMs:b}}};function u(e){return JSON.stringify(e,null,2)}function d(e,t,n,r=33.4){if(!Array.isArray(e))return``;let i=e.length;if(i===0||!Number.isFinite(t)||t<=0||!Number.isFinite(n)||n<=0||!Number.isFinite(r)||r<=0)return``;if(i===1){let i=e[0],a=typeof i==`number`&&Number.isFinite(i)?Math.max(0,Math.min(r,i)):0,o=Math.max(1,Math.min(n-1,n-a/r*n));return`0,${o.toFixed(1)} ${t.toFixed(1)},${o.toFixed(1)}`}let a=Array(i),o=t/(i-1);for(let t=0;t<i;t++){let i=t*o,s=e[t],c=typeof s==`number`&&Number.isFinite(s)?Math.max(0,Math.min(r,s)):0,l=Math.max(1,Math.min(n-1,n-c/r*n));a[t]=`${i.toFixed(1)},${l.toFixed(1)}`}return a.join(` `)}var f=`aw-perf-profiler-style`,p=`http://www.w3.org/2000/svg`,m=264,h=44,g=33.4,_=250,ee=6,v=`
.aw-pp-root {
  position: fixed;
  left: 50%;
  bottom: 14px;
  transform: translateX(-50%);
  z-index: 12;
  max-width: calc(100dvw - 16px);
  box-sizing: border-box;
  font: 12px/1.35 ui-monospace, SFMono-Regular, Menlo, monospace;
  color: #f1f5f9;
  pointer-events: auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}
html.aw-clean .aw-pp-root,
body.aw-clean .aw-pp-root,
.aw-clean .aw-pp-root,
.aw-ui.aw-clean .aw-pp-root,
body:has(.aw-ui.aw-clean) .aw-pp-root {
  display: none;
}
.aw-pp-pill {
  appearance: none;
  border: 1px solid rgba(148, 163, 184, 0.45);
  border-radius: 999px;
  background: rgba(10, 14, 22, 0.88);
  color: #f8fafc;
  padding: 5px 10px;
  font: inherit;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.aw-pp-pill:hover {
  border-color: rgba(56, 189, 248, 0.85);
}
.aw-pp-pill:focus-visible,
.aw-pp-btn:focus-visible {
  outline: 2px solid #38bdf8;
  outline-offset: 2px;
}
.aw-pp-card {
  width: min(288px, calc(100dvw - 16px));
  box-sizing: border-box;
  border: 1px solid rgba(148, 163, 184, 0.42);
  border-radius: 10px;
  background: rgba(9, 13, 21, 0.94);
  padding: 10px 12px;
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.45);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.aw-pp-card[hidden] {
  display: none;
}
.aw-pp-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.aw-pp-title {
  font-weight: 700;
  font-size: 12px;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #e2e8f0;
}
.aw-pp-actions {
  display: inline-flex;
  gap: 4px;
}
.aw-pp-btn {
  appearance: none;
  border: 1px solid rgba(148, 163, 184, 0.4);
  border-radius: 6px;
  background: rgba(30, 41, 59, 0.85);
  color: #f8fafc;
  padding: 3px 7px;
  font: 11px/1.2 ui-monospace, SFMono-Regular, Menlo, monospace;
  cursor: pointer;
}
.aw-pp-btn:hover {
  border-color: #38bdf8;
}
.aw-pp-stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 4px 8px;
  font-size: 11px;
  color: #cbd5e1;
}
.aw-pp-spark {
  width: 100%;
  height: 44px;
  border-radius: 6px;
  background: rgba(15, 23, 42, 0.9);
  border: 1px solid rgba(71, 85, 105, 0.45);
  display: block;
}
.aw-pp-passes {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.aw-pp-pass-row {
  display: grid;
  grid-template-columns: 76px 1fr 78px;
  align-items: center;
  gap: 6px;
  font-size: 11px;
}
.aw-pp-bar-track {
  height: 6px;
  border-radius: 3px;
  background: rgba(51, 65, 85, 0.7);
  overflow: hidden;
}
.aw-pp-bar-fill {
  height: 100%;
  background: #38bdf8;
  border-radius: 3px;
}
.aw-pp-bar-fill[data-warn="true"] {
  background: #f59e0b;
}
.aw-pp-status {
  font-size: 11px;
  color: #94a3b8;
  min-height: 14px;
}
@media (max-width: 680px) {
  .aw-pp-pill,
  .aw-pp-btn {
    min-height: 36px;
  }
}
@media (forced-colors: active) {
  .aw-pp-card,
  .aw-pp-spark,
  .aw-pp-bar-track {
    forced-color-adjust: auto;
    border-color: CanvasText;
    background: Canvas;
    color: CanvasText;
    box-shadow: none;
  }
  .aw-pp-title,
  .aw-pp-stats,
  .aw-pp-pass-row,
  .aw-pp-status {
    color: CanvasText;
  }
  .aw-pp-pill,
  .aw-pp-pill:hover,
  .aw-pp-pill:focus-visible,
  .aw-pp-btn,
  .aw-pp-btn:hover,
  .aw-pp-btn:focus-visible {
    border-color: ButtonText;
    background: ButtonFace;
    color: ButtonText;
  }
  .aw-pp-pill[aria-expanded="true"],
  .aw-pp-pill[aria-expanded="true"]:hover,
  .aw-pp-pill[aria-expanded="true"]:focus-visible {
    border-color: Highlight;
    background: Highlight;
    color: HighlightText;
  }
  .aw-pp-pill:focus-visible,
  .aw-pp-btn:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
  .aw-pp-bar-fill,
  .aw-pp-bar-fill[data-warn="true"] {
    background: Highlight;
    forced-color-adjust: none;
  }
}
`,y=new WeakMap;function b(e){let t=(y.get(e)??0)+1;y.set(e,t);let n=e.getElementById(f);n||(n=e.createElement(`style`),n.id=f,n.textContent=v,(e.head??e.documentElement)?.append(n));let r=!1;return()=>{if(r)return;r=!0;let t=Math.max(0,(y.get(e)??1)-1);if(t===0){y.delete(e);try{e.getElementById(f)?.remove()}catch{}}else y.set(e,t)}}function x(e,i){return!!(!e||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||!e.altKey||!e.shiftKey||e.ctrlKey||e.metaKey||e.code!==`KeyO`||t(i)||r(e,i)||n(i))}function S(t,r={}){let i=r&&typeof r==`object`&&!Array.isArray(r)?r:{},a=i.doc??globalThis.document,o=i.win??globalThis.window,s=typeof i.nowMs==`function`?i.nowMs:()=>performance.now(),c=typeof i.copyText==`function`?i.copyText:async e=>{await globalThis.navigator?.clipboard?.writeText(e)},f=new l,v=()=>t?.address?.ring??`unknown`;if(!a||typeof a.createElement!=`function`)return{ring:f,snapshot:()=>f.snapshot({ring:v()}),setOpen(){},stop(){}};let y=!1,S=!1,C=0,w=-1,T=0,E=null,te=b(a),D=()=>{try{return!!a?.hidden}catch{return!1}},O={name:`perf-profiler`,write(e){if(!y&&Array.isArray(e))for(let t=0;t<e.length;t++){let n=e[t];n&&f.recordObsRecord(n)}}};try{t?.hub?.addSink?.(O)}catch{}if(typeof PerformanceObserver==`function`)try{let e=new PerformanceObserver(e=>{if(!y)for(let t of e.getEntries())f.recordLongTask(t.duration)});e.observe({type:`longtask`,buffered:!0}),E=e}catch{E=null}let k=a.createElement(`section`);k.className=`aw-pp-root`,k.dataset.panel=`perf-profiler`,k.setAttribute(`aria-label`,`Frame-Time and GPU Pass Profiler`);let A=a.createElement(`div`);A.className=`aw-pp-card`,A.hidden=!0;let j=a.createElement(`div`);j.className=`aw-pp-head`;let M=a.createElement(`span`);M.className=`aw-pp-title`,M.textContent=`Perf Profiler`;let N=a.createElement(`div`);N.className=`aw-pp-actions`;let P=a.createElement(`button`);P.type=`button`,P.className=`aw-pp-btn`,P.textContent=`Copy JSON`;let F=a.createElement(`button`);F.type=`button`,F.className=`aw-pp-btn`,F.textContent=`Reset`;let I=a.createElement(`button`);I.type=`button`,I.className=`aw-pp-btn`,I.textContent=`×`,I.setAttribute(`aria-label`,`Close Perf Profiler (Escape)`),N.append(P,F,I),j.append(M,N);let L=a.createElement(`div`);L.className=`aw-pp-stats`;let R=a.createElement(`span`),z=a.createElement(`span`),B=a.createElement(`span`),ne=a.createElement(`span`),re=a.createElement(`span`),ie=a.createElement(`span`);L.append(R,z,B,ne,re,ie);let V=a.createElementNS(p,`svg`);V.setAttribute(`class`,`aw-pp-spark`),V.setAttribute(`viewBox`,`0 0 ${m} ${h}`),V.setAttribute(`aria-hidden`,`true`);let H=a.createElementNS(p,`line`),U=(h-16.67/g*h).toFixed(1);H.setAttribute(`x1`,`0`),H.setAttribute(`x2`,String(m)),H.setAttribute(`y1`,U),H.setAttribute(`y2`,U),H.setAttribute(`stroke`,`rgba(52, 211, 153, 0.35)`),H.setAttribute(`stroke-dasharray`,`3 3`);let W=a.createElementNS(p,`line`),G=(h-20/g*h).toFixed(1);W.setAttribute(`x1`,`0`),W.setAttribute(`x2`,String(m)),W.setAttribute(`y1`,G),W.setAttribute(`y2`,G),W.setAttribute(`stroke`,`rgba(245, 158, 11, 0.4)`),W.setAttribute(`stroke-dasharray`,`2 2`);let K=a.createElementNS(p,`polyline`);K.setAttribute(`fill`,`none`),K.setAttribute(`stroke`,`#38bdf8`),K.setAttribute(`stroke-width`,`1.6`),V.append(H,W,K);let q=a.createElement(`div`);q.className=`aw-pp-passes`;let J=a.createElement(`div`);J.className=`aw-pp-status`,J.setAttribute(`role`,`status`),J.setAttribute(`aria-live`,`polite`),A.append(j,L,V,q,J);let Y=a.createElement(`button`);Y.type=`button`,Y.className=`aw-pp-pill`,Y.setAttribute(`aria-expanded`,`false`),Y.textContent=`Perf · -- fps · Alt+Shift+O`,k.append(A,Y),a.body?.append(k);let X=()=>{if(y)return;let e=f.snapshot({ring:v()}),t=e.sampleCount>0?`${Math.round(e.fpsEst)} fps`:`-- fps`;if(Y.textContent=`Perf · ${t} · Alt+Shift+O`,!S)return;R.textContent=`p50 ${e.p50Ms.toFixed(1)}ms`,z.textContent=`p95 ${e.p95Ms.toFixed(1)}ms`,B.textContent=`p99 ${e.p99Ms.toFixed(1)}ms`,ne.textContent=`max ${e.worstMs.toFixed(1)}ms`,re.textContent=`>20ms ${e.hitchCount}`,ie.textContent=e.passes.length>0?`gpu ${e.gpuSumP50Ms.toFixed(2)}ms`:`gpu n/a`,K.setAttribute(`points`,d(e.sparklineMs,m,h,g)),q.replaceChildren();let n=e.passes.slice(0,ee);if(n.length===0){let e=a.createElement(`div`);e.className=`aw-pp-status`,e.textContent=`Waiting for GPU pass telemetry…`,q.append(e)}else{let e=Math.max(4,n[0]?.p50Ms??4);for(let t of n){let n=a.createElement(`div`);n.className=`aw-pp-pass-row`;let r=a.createElement(`span`);r.textContent=t.pass;let i=a.createElement(`div`);i.className=`aw-pp-bar-track`;let o=a.createElement(`div`);o.className=`aw-pp-bar-fill`,o.style.width=`${Math.max(4,Math.min(100,t.p50Ms/e*100)).toFixed(1)}%`,t.p95Ms>=4&&(o.dataset.warn=`true`),i.append(o);let s=a.createElement(`span`);s.textContent=`${t.p50Ms.toFixed(2)}/${t.p95Ms.toFixed(2)}`,n.append(r,i,s),q.append(n)}}},Z=e=>{y||(S=!!e,A.hidden=!S,Y.setAttribute(`aria-expanded`,S?`true`:`false`),S&&X())};Y.addEventListener(`click`,()=>Z(!S)),I.addEventListener(`click`,()=>{Z(!1),n(a)||Y.focus?.()}),F.addEventListener(`click`,()=>{f.reset(),J.textContent=`Profiler ring cleared.`,X()}),P.addEventListener(`click`,()=>{let e=u(f.snapshot({ring:v()}));Promise.resolve().then(()=>c(e)).then(()=>{y||(J.textContent=`Copied JSON (${e.length} B).`)},()=>{y||(J.textContent=`Clipboard unavailable; use __arcwardPerfProfiler.json().`)})});let ae=e=>{let t=e;t.key===`Escape`||t.code===`Escape`||t.altKey&&t.shiftKey&&t.code===`KeyO`||e.stopPropagation()};k.addEventListener(`keydown`,ae);let oe=t=>{if(y)return;let r=t;S&&e(r,a)?(r.preventDefault?.(),r.stopPropagation?.(),Z(!1),n(a)||Y.focus?.()):x(r,a)||(r.preventDefault?.(),Z(!S))};try{o?.addEventListener?.(`keydown`,oe,!0)}catch{}let se=()=>{if(C&&typeof o?.cancelAnimationFrame==`function`){try{o.cancelAnimationFrame(C)}catch{}C=0}},Q=e=>{if(C=0,y||D())return;let t=Number.isFinite(e)?e:s();w>=0&&f.pushFrame(t-w),w=t,t-T>=_&&(T=t,X()),!y&&!D()&&typeof o?.requestAnimationFrame==`function`&&(C=o.requestAnimationFrame(Q))},ce=()=>{y||D()||C||typeof o?.requestAnimationFrame==`function`&&(C=o.requestAnimationFrame(Q))},le=()=>{y||(D()?(se(),w=-1):ce())};try{a.addEventListener?.(`visibilitychange`,le)}catch{}ce();let ue={snapshot:()=>f.snapshot({ring:v()}),json:()=>u(f.snapshot({ring:v()})),toggle:e=>(Z(e===void 0?!S:e),S),reset:()=>{f.reset(),X()}},$=globalThis,de=$.__arcwardPerfProfiler;return $.__arcwardPerfProfiler=ue,{ring:f,snapshot:()=>f.snapshot({ring:v()}),setOpen:Z,stop(){if(!y){y=!0,se();for(let e of[()=>a.removeEventListener?.(`visibilitychange`,le),()=>E?.disconnect(),()=>t?.hub?.removeSink?.(O),()=>o?.removeEventListener?.(`keydown`,oe,!0),()=>k.removeEventListener(`keydown`,ae),()=>k.remove(),()=>te()])try{e()}catch{}E=null,$.__arcwardPerfProfiler===ue&&(de===void 0?delete $.__arcwardPerfProfiler:$.__arcwardPerfProfiler=de)}}}}export{S as attachPerfProfiler};