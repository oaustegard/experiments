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
import{st as e,w as t}from"./frame-yield-Ci6ZZjFz.js";var n=16e3;function r(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function i(e){return typeof e!=`string`||e.length===0||e.length>256?null:e}function a(e,t,n,r){if(typeof e!=`number`||!Number.isFinite(e))return r;let i=Math.min(Math.max(e,t),n);return i===0?0:i}function o(e){if(!e||typeof e!=`object`||Array.isArray(e))return{enabled:!0,reducedMotion:!1,drawDistM:n,intensity:1,underground:!1,surfaceHeightM:null,enclosure:0};let t=r(e,`surfaceHeightM`),i=typeof t==`number`&&Number.isFinite(t)?t===0?0:t:null;return{enabled:r(e,`enabled`)!==!1,reducedMotion:!!r(e,`reducedMotion`),drawDistM:a(r(e,`drawDistM`),800,48e3,n),intensity:a(r(e,`intensity`),0,2,1),underground:!!r(e,`underground`),surfaceHeightM:i,enclosure:a(r(e,`enclosure`),0,1,0)}}function s(e){let t=!1,n=n=>{if(!t&&e&&typeof e.postMessage==`function`)try{e.postMessage(n)}catch{}};return{send(e,t){let r=i(e);r&&n({type:`setSpaceTethers`,ringKey:r,config:o(t)})},setReducedMotion(e){n({type:`setReducedMotion`,reducedMotion:!!e})},clear(e){let t=i(e);n({type:`clear`,...t?{ringKey:t}:{}})},close(){if(!t){t=!0;try{e?.close?.()}catch{}}}}}function c(t){if(!t||typeof t!=`object`||Array.isArray(t))return``;try{return e(t)}catch{return``}}function l(e){return e===`low`?12e3:n}function u(e,n={}){let r=n&&typeof n==`object`&&!Array.isArray(n)?n:{},i=r.win??(globalThis.window===void 0?void 0:globalThis.window),a=r.renderSender??(r.renderPort?s(r.renderPort):null),o=!1,u=c(e?.spec),d=!1,f=!1,p=!1,m=l(e?.quality),h=null,g=e=>{if(!o){d=!!e?.matches;try{a?.setReducedMotion(d||f)}catch{}}};if(typeof i?.matchMedia==`function`)try{h=i.matchMedia(`(prefers-reduced-motion: reduce)`),d=!!h.matches,h.addEventListener?.(`change`,g)}catch{h=null}let _=()=>{if(!o&&a&&(!u&&e?.spec&&(u=c(e.spec)),u))try{a.send(u,{enabled:!0,reducedMotion:d||f,drawDistM:m,intensity:1,underground:p})}catch{}},v;try{v=e?.onQualityChange?.(e=>{if(o)return;let t=l(e?.quality);t!==m&&(m=t,_())})}catch{v=void 0}let y;try{y=t(e,e=>{if(o||!e||typeof e!=`object`)return;let t=Number.isFinite(e.altAglM)&&e.altAglM<-25,n=!!e.reducedMotion;(t!==p||n!==f)&&(p=t,f=n,_())})}catch{y=void 0}let b;try{b=e?.onRingChange?.(e=>{o||(u=c(e?.spec),_())})}catch{b=void 0}return!u&&e?.started&&Promise.resolve(e.started).then(t=>{!o&&t&&e?.spec&&(u=c(e.spec),_())}).catch(()=>{}),_(),{refreshNow:_,stop(){if(!o){o=!0;try{v?.()}catch{}try{y?.()}catch{}try{b?.()}catch{}try{h?.removeEventListener?.(`change`,g)}catch{}try{a?.clear(u||void 0)}catch{}try{a?.close()}catch{}}}}}export{u as attachSpaceTethers};