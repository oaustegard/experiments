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
import{Gn as e,H as t,Kn as n,L as r,P as i,R as a,W as o,Wn as s,bt as c,st as l,un as u,wt as d}from"./frame-yield-Ci6ZZjFz.js";import{Ct as f,Et as p,St as m,Tt as h,_t as g,at as _,bt as v,ct as y,dt as b,gt as x,ht as S,lt as C,mt as w,ot as ee,pt as T,st as E,ut as te,vt as D,wt as ne,xt as O,yt as k}from"./src-B7L4aCzj.js";import{C as A,S as j,b as M,x as N,y as P}from"./src-DlZtHt8e.js";var F=`arcward:survival-audio-cue`,I=.55,re=8e3,ie=12e3;function L(e){return e>0?Math.min(1,e):0}function R(e,t,n,r){return Number.isFinite(e)?e<=t?t:e>=n?n:e:r}function z(e){if(e)try{e()}catch{}}function B(e){try{Promise.resolve(e()).catch(()=>{})}catch{}}function V(e,t,n){z(()=>{typeof CustomEvent==`function`?e.dispatchEvent(new CustomEvent(t,{detail:n})):e.dispatchEvent({type:t,detail:n})})}function H(e,t){return t?e.pressurized?!0:e.airDensity>.005?e.shelterEnclosure>.05||L((.45-e.warmth)*1.8)*.85+L((.35-e.oxygen)*2.2)*.9>.25:!1:!1}function ae(e={}){let t=e&&typeof e==`object`&&!Array.isArray(e)?e:{},n=t.doc===void 0?typeof document<`u`?document:null:t.doc,o=t.win===void 0?typeof window<`u`?window:null:t.win,s=typeof AudioContext<`u`?AudioContext:globalThis.webkitAudioContext,c=t.enableAudio??(typeof s==`function`||!!t.createAudio),l=t.volume===void 0?I:R(t.volume,0,2,I),u=t.spec,d=!1,f=!1,p=!1,m=!1,h=null,g=null,_=r(t.storage),v=N();v.mono=_.monoAudio;let y=!0,b=!1,x=!1,S=!1,C=!1,w=!1,ee=0,T=new Map,E=(e=_)=>L(l*e.effectsGain),te=e=>{!d&&n&&(V(n,F,e),V(n,i,{kind:e.kind,label:e.label,direction:e.direction,pan:e.pan,intensity:.75,tsMs:Date.now()}))},D=()=>{if(g){try{g.stop()}catch{}g=null}if(h){let e=h;h=null,B(()=>e.close())}p=!1},ne=()=>!d&&E()>0&&H(v,y),O=(e=!1)=>{if(d||!c||!f)return null;let n=E();if(n<=0||!e&&!H(v,y))return null;if(p){if(h?.state===`suspended`){let e=h;B(()=>e.resume())}return g}p=!0;let r={seed:u?.seed,volume:n,active:e||H(v,y),initialParams:{...v},onCue:te};if(t.createAudio){try{g=t.createAudio(u,r)}catch{g=null}return g||(p=!1),g}if(typeof s!=`function`)return p=!1,null;try{let e=new s;h=e;let t=P(e,r);return g=t,Promise.resolve(t.ready).catch(()=>{g===t&&D()}),e.state===`suspended`&&B(()=>e.resume()),t}catch{return D(),null}},k=(e,t=0,n=.85,r)=>{if(d||!y||!(v.airDensity>.005)&&!v.pressurized)return;let i=e===`hypothermia-chime`?ie:re;if(r!==void 0&&Number.isFinite(r)){let t=T.get(e);if(t!==void 0){let e=r-t;if(e>=0&&e<i)return}T.set(e,r)}let a=E()<=0?null:O(!0);if(a)try{a.triggerCue(e,t,n);return}catch{}te(j(e,t))},ae=()=>{let e=ne();if(g){let t=g;z(()=>t.setVolume(E())),z(()=>t.setActive(e)),e&&z(()=>t.setParams(v))}else e&&O()},oe=a(e=>{_=e,v.mono=e.monoAudio,ae()},{doc:n,storage:t.storage}),U=()=>{d||(f=!0,O())},se=o??n;return z(()=>se?.addEventListener?.(`pointerdown`,U,{capture:!0,passive:!0})),z(()=>se?.addEventListener?.(`keydown`,U,{capture:!0,passive:!0})),{isStarted:()=>p&&g!==null,lastParams:()=>({...v}),unlock(){U()},sync(e){if(d||!e||typeof e!=`object`)return{...v};y=e.active??!0;let t=R(e.airDensity,0,5,1.2),n=!!e.pressurized,r=!!e.sheltered,i=Number.isFinite(e.warmth)?L(e.warmth/100):.75,a=Number.isFinite(e.oxygen)?L(e.oxygen/100):1,o=L(Number.isFinite(e.exertion)?e.exertion:0);A(v,{airDensity:t,pressurized:n,shelterEnclosure:+!!r,warmth:i,exertion:o,oxygen:a,mono:_.monoAudio}),m&&y&&f&&!p&&(m=!1,O()),ae(),ee+=500;let s=e.nowMs!==void 0&&Number.isFinite(e.nowMs)?e.nowMs:ee,c=!!e.chilled||i<=.25,l=o>=.55,u=t>M;return b?(!x&&n?k(`pressurize`,0,.85,s):x&&!n&&u&&k(`depressurize`,0,.8,s),!S&&r&&(u||n)&&k(`shelter-warmth`,0,.78,s),!C&&c&&(u||n)&&k(`hypothermia-chime`,0,.85,s),w&&o<.25&&(u||n)&&k(`stamina-recover`,0,.72,s),x=n,S=r,C=c,w=o>=.55?!0:o<.25?!1:w,{...v}):(b=!0,x=n,S=r,C=c,w=l,{...v})},triggerActionCue(e,t=0,n=.85){k(e,R(t,-1,1,0),R(n,.05,1.25,.85))},onRingSwap(e){u=e,b=!1,x=!1,S=!1,C=!1,w=!1,T.clear(),p?(m=!!e,D()):m=!1},stop(){d||(d=!0,z(()=>se?.removeEventListener?.(`pointerdown`,U,!0)),z(()=>se?.removeEventListener?.(`keydown`,U,!0)),z(()=>oe.stop()),D())}}}var oe=`arcward:survival-progression`,U=`arcward:survival-field-action`,se=`arcward:building-enclosure`,ce=`arcward:ecology`,le=`arcward:craft-flight-envelope`,ue=`arcward.survival.progress.v1.`,W=262144,G=2e3,de=typeof TextEncoder==`function`?new TextEncoder:null;function fe(e){return e.length>262144?!0:de&&e.length>87381?de.encode(e).byteLength>W:!1}function K(e,t){return Object.hasOwn(e,t)?e[t]:void 0}var q={id:`ring-v1`,label:`Classic Ringworld`,biomeHeatC:0,floraPool:[`reed-fibre`,`native-fruit`,`resin-wood`,`moss-kelp`],terrainPool:[`soil`,`clay`,`stone`,`sand`],salvagePool:[`builder-alloy`,`conduit-cell`,`resonator-shard`],climateHint:`Temperate ring plains & river valleys`},J={"ring-v1":q,"oneill-habitat-v1":{id:`oneill-habitat-v1`,label:`O'Neill Cylinder`,biomeHeatC:1,floraPool:[`reed-fibre`,`native-fruit`,`resin-wood`],terrainPool:[`soil`,`clay`,`stone`],salvagePool:[`builder-alloy`,`conduit-cell`,`resonator-shard`],climateHint:`Regulated pressurized habitat valley`},"oneill-banded-v1":{id:`oneill-banded-v1`,label:`O'Neill 3+3 Banded`,biomeHeatC:1,floraPool:[`reed-fibre`,`native-fruit`,`resin-wood`,`moss-kelp`],terrainPool:[`soil`,`clay`,`stone`],salvagePool:[`builder-alloy`,`conduit-cell`,`resonator-shard`],climateHint:`Alternating sunlit land strips & glass windows`},"archipelago-v1":{id:`archipelago-v1`,label:`Volcanic Archipelago`,biomeHeatC:5,floraPool:[`moss-kelp`,`native-fruit`,`reed-fibre`,`resin-wood`],terrainPool:[`sand`,`basalt`,`clay`],salvagePool:[`builder-alloy`,`resonator-shard`,`conduit-cell`],climateHint:`Warm maritime islands & basalt shoals`},"canyon-rift-v1":{id:`canyon-rift-v1`,label:`Grand Canyon Rift`,biomeHeatC:7,floraPool:[`reed-fibre`,`resin-wood`,`native-fruit`],terrainPool:[`stone`,`sand`,`clay`],salvagePool:[`builder-alloy`,`conduit-cell`,`resonator-shard`],climateHint:`Warm sun-baked gorges & sandstone rims`},"alpine-fjord-v1":{id:`alpine-fjord-v1`,label:`Alpine Fjord`,biomeHeatC:-6,floraPool:[`resin-wood`,`moss-kelp`,`reed-fibre`],terrainPool:[`stone`,`basalt`,`clay`],salvagePool:[`builder-alloy`,`conduit-cell`,`resonator-shard`],climateHint:`Crisp high-relief peaks & frigid inlets`},"terraced-garden-v1":{id:`terraced-garden-v1`,label:`Terraced Garden`,biomeHeatC:3,floraPool:[`native-fruit`,`reed-fibre`,`resin-wood`,`moss-kelp`],terrainPool:[`soil`,`clay`,`stone`],salvagePool:[`resonator-shard`,`builder-alloy`,`conduit-cell`],climateHint:`Fertile irrigated steps & orchard groves`},"volcanic-caldera-v1":{id:`volcanic-caldera-v1`,label:`Volcanic Caldera`,biomeHeatC:15,floraPool:[`resin-wood`,`reed-fibre`],terrainPool:[`basalt`,`stone`,`sand`],salvagePool:[`conduit-cell`,`builder-alloy`,`resonator-shard`],climateHint:`Geothermal basalt rim & cinder heat`},"coral-atoll-v1":{id:`coral-atoll-v1`,label:`Coral Atoll`,biomeHeatC:6,floraPool:[`moss-kelp`,`native-fruit`,`reed-fibre`],terrainPool:[`sand`,`clay`,`stone`],salvagePool:[`resonator-shard`,`builder-alloy`,`conduit-cell`],climateHint:`Warm turquoise lagoons & barrier sands`},"desert-dunes-v1":{id:`desert-dunes-v1`,label:`Desert Dunes`,biomeHeatC:14,floraPool:[`reed-fibre`,`native-fruit`],terrainPool:[`sand`,`stone`,`clay`],salvagePool:[`builder-alloy`,`conduit-cell`,`resonator-shard`],climateHint:`Arid ergs — conserve hydration & carry cloak for nights`},"glacial-icecap-v1":{id:`glacial-icecap-v1`,label:`Glacial Icecap`,biomeHeatC:-16,floraPool:[`moss-kelp`,`resin-wood`],terrainPool:[`stone`,`basalt`,`clay`],salvagePool:[`conduit-cell`,`builder-alloy`,`resonator-shard`],climateHint:`Severe polar cold — craft Insulated Rim Cloak & Ember Torches`},"karst-towers-v1":{id:`karst-towers-v1`,label:`Karst Towers`,biomeHeatC:2,floraPool:[`reed-fibre`,`resin-wood`,`native-fruit`],terrainPool:[`stone`,`clay`,`soil`],salvagePool:[`resonator-shard`,`builder-alloy`,`conduit-cell`],climateHint:`Humid limestone spires & mossy valleys`},"braided-delta-v1":{id:`braided-delta-v1`,label:`Braided Delta`,biomeHeatC:4,floraPool:[`reed-fibre`,`moss-kelp`,`native-fruit`],terrainPool:[`clay`,`sand`,`soil`],salvagePool:[`builder-alloy`,`resonator-shard`,`conduit-cell`],climateHint:`Rich alluvial siltbars & freshwater channels`},"fist-of-god-v1":{id:`fist-of-god-v1`,label:`Fist-of-God Spire`,biomeHeatC:-4,floraPool:[`resin-wood`,`reed-fibre`],terrainPool:[`basalt`,`stone`],salvagePool:[`builder-alloy`,`conduit-cell`,`resonator-shard`],climateHint:`High-altitude impact massif — thin air near summit`},"mesa-buttes-v1":{id:`mesa-buttes-v1`,label:`Mesa Buttes`,biomeHeatC:9,floraPool:[`reed-fibre`,`resin-wood`,`native-fruit`],terrainPool:[`stone`,`sand`,`clay`],salvagePool:[`builder-alloy`,`conduit-cell`,`resonator-shard`],climateHint:`Dry flat-topped sandstone plateaus`},"basalt-columns-v1":{id:`basalt-columns-v1`,label:`Basalt Columns`,biomeHeatC:-2,floraPool:[`moss-kelp`,`resin-wood`,`reed-fibre`],terrainPool:[`basalt`,`stone`,`clay`],salvagePool:[`conduit-cell`,`builder-alloy`,`resonator-shard`],climateHint:`Cool volcanic headlands & hexagonal cliffs`},"salt-flats-v1":{id:`salt-flats-v1`,label:`Salar Salt Flats`,biomeHeatC:12,floraPool:[`reed-fibre`,`moss-kelp`],terrainPool:[`sand`,`clay`,`stone`],salvagePool:[`resonator-shard`,`conduit-cell`,`builder-alloy`],climateHint:`Sun-blasted evaporite crust — high daytime glare`},"cloud-forest-v1":{id:`cloud-forest-v1`,label:`Tepui Cloud Forest`,biomeHeatC:2,floraPool:[`native-fruit`,`resin-wood`,`reed-fibre`,`moss-kelp`],terrainPool:[`soil`,`clay`,`stone`],salvagePool:[`resonator-shard`,`builder-alloy`,`conduit-cell`],climateHint:`Mist-drenched emerald tablelands & abundant flora`},"badlands-hoodoos-v1":{id:`badlands-hoodoos-v1`,label:`Painted Badlands & Hoodoos`,biomeHeatC:11,floraPool:[`reed-fibre`,`native-fruit`],terrainPool:[`clay`,`stone`,`sand`],salvagePool:[`builder-alloy`,`conduit-cell`,`resonator-shard`],climateHint:`Hot banded ochre spires & dry arroyos`},"glacial-lagoons-v1":{id:`glacial-lagoons-v1`,label:`Iceberg Glacial Lagoons`,biomeHeatC:-11,floraPool:[`moss-kelp`,`resin-wood`,`reed-fibre`],terrainPool:[`stone`,`clay`,`basalt`],salvagePool:[`conduit-cell`,`builder-alloy`,`resonator-shard`],climateHint:`Sub-zero calving lagoons — keep shelter beacons nearby`},"sea-stacks-v1":{id:`sea-stacks-v1`,label:`Sea-Stack Headland Coast`,biomeHeatC:1,floraPool:[`moss-kelp`,`reed-fibre`,`resin-wood`],terrainPool:[`basalt`,`sand`,`stone`],salvagePool:[`builder-alloy`,`conduit-cell`,`resonator-shard`],climateHint:`Brisk coastal headlands, spray bluffs & sheltered sand coves`},"limestone-cenotes-v1":{id:`limestone-cenotes-v1`,label:`Turquoise Cenote Karst`,biomeHeatC:6,floraPool:[`native-fruit`,`moss-kelp`,`reed-fibre`,`resin-wood`],terrainPool:[`stone`,`clay`,`soil`],salvagePool:[`resonator-shard`,`builder-alloy`,`conduit-cell`],climateHint:`Warm sunlit limestone sinkholes & abundant freshwater cenotes`},"mangrove-deltas-v1":{id:`mangrove-deltas-v1`,label:`Tidal Mangrove Deltas`,biomeHeatC:7,floraPool:[`moss-kelp`,`reed-fibre`,`native-fruit`,`resin-wood`],terrainPool:[`clay`,`soil`,`sand`],salvagePool:[`builder-alloy`,`resonator-shard`,`conduit-cell`],climateHint:`Humid estuarine delta channels & dense mangrove hummocks`},"obsidian-steppes-v1":{id:`obsidian-steppes-v1`,label:`Obsidian Basalt Steppes`,biomeHeatC:-3,floraPool:[`resin-wood`,`reed-fibre`],terrainPool:[`basalt`,`stone`,`clay`],salvagePool:[`conduit-cell`,`builder-alloy`,`resonator-shard`],climateHint:`Windswept volcanic tablelands & cold tectonic rift lakes`},"bioluminescent-fjords-v1":{id:`bioluminescent-fjords-v1`,label:`Bioluminescent Glacial Fjords`,biomeHeatC:-4,floraPool:[`moss-kelp`,`resin-wood`,`reed-fibre`],terrainPool:[`basalt`,`stone`,`clay`],salvagePool:[`resonator-shard`,`conduit-cell`,`builder-alloy`],climateHint:`Phosphorescent tidal fjords — watch cold spray along cliff ledges`},"redwood-calderas-v1":{id:`redwood-calderas-v1`,label:`Redwood Mist Calderas`,biomeHeatC:4,floraPool:[`resin-wood`,`native-fruit`,`moss-kelp`,`reed-fibre`],terrainPool:[`soil`,`stone`,`basalt`],salvagePool:[`builder-alloy`,`resonator-shard`,`conduit-cell`],climateHint:`Towering coastal redwoods & warm caldera springs — rich timber & forage`}},pe=128;function Y(e){let t=``;for(let n=0;n<e.length;n++){let r=e.charCodeAt(n);r<32||r>=127&&r<=159||(t+=e[n])}return t}function me(e){let t=e.replace(/-v\d+$/i,``).replace(/[-_]+/g,` `).trim();return t?t.replace(/\b[a-z]/g,e=>e.toUpperCase()):q.label}function he(e){let t=e&&typeof e==`object`&&!Array.isArray(e)?e:null,n=(typeof t?.generator==`string`?Y(t.generator).trim().slice(0,pe).toLowerCase():``)||`ring-v1`;return Object.hasOwn(J,n)?J[n]:{...q,id:n,label:me(n)}}function ge(e){if(!e||typeof e!=`object`||Array.isArray(e)||e.ends!==`caps`)return 0;if(typeof e.bands==`number`&&Number.isFinite(e.bands)){let t=Math.floor(e.bands);if(t<2)return 0;let n=t%2==0?t:t*2;return Math.min(24,n)}return(typeof e.generator==`string`?e.generator.trim().toLowerCase():``)===`oneill-banded-v1`?6:0}function _e(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=e;if(K(t,`active`)===!1)return{active:!1,sheltered:!1,enclosure:0,hearthWarmth:0,hasBeacon:!1,material:`timber`};let n=K(t,`enclosure`),r=K(t,`sheltered`),i=K(t,`hearthWarmth`),a=K(t,`hasBeacon`),o=K(t,`material`),s=typeof n==`number`&&Number.isFinite(n)?Math.max(0,Math.min(1,n)):+(r===!0);return{active:!0,sheltered:r===!0||s>=.5,enclosure:s,hearthWarmth:typeof i==`number`&&Number.isFinite(i)?Math.max(0,Math.min(1,i)):0,hasBeacon:a===!0,material:typeof o==`string`&&o.trim()?o.trim().slice(0,24):`timber`}}var ve={"spring-bloom":`Spring Bloom`,"summer-peak":`Summer Peak`,"autumn-drift":`Autumn Drift`,"winter-refuge":`Winter Refuge`},ye=[`spring-bloom`,`summer-peak`,`autumn-drift`,`winter-refuge`];function be(e,t){if(typeof e==`string`){let t=e.trim().toLowerCase();if(t===`spring-bloom`||t===`summer-peak`||t===`autumn-drift`||t===`winter-refuge`)return t;if(t===`spring`)return`spring-bloom`;if(t===`summer`)return`summer-peak`;if(t===`autumn`||t===`fall`)return`autumn-drift`;if(t===`winter`)return`winter-refuge`}else if(typeof e==`number`&&Number.isFinite(e))return ye[n(Math.floor(e),4)]??null;return t===null?null:ye[n(Math.floor(t/90),4)]??null}function xe(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=e,r=K(t,`seasonKind`),i=K(t,`seasonPhaseDeg`),a=K(t,`seasonQuarter`),o=K(t,`tempDeltaC`),s=K(t,`wetnessScale`),c=typeof r==`string`?r.trim().toLowerCase():``,l=c===`orbital`||c===`squares`||c===`artificial`?c:`none`,u=typeof i==`number`&&Number.isFinite(i)?n(i,360):null,d=be(a,u);return{seasonKind:l,seasonQuarter:d,seasonPhaseDeg:u,tempDeltaC:typeof o==`number`&&Number.isFinite(o)?Math.max(-25,Math.min(25,o)):0,wetnessScale:typeof s==`number`&&Number.isFinite(s)?Math.max(.25,Math.min(2.5,s)):1,seasonLabel:d?ve[d]:l===`orbital`?`Orbital Season`:l===`squares`?`Shadow-Square Season`:l===`artificial`?`Artificial Season`:`Equinox`}}var Se=new Set([`surface-aero`,`stratosphere-blend`,`exosphere-rcs`,`orbital-handoff`,`oneill-axial-lowg`]),Ce={"surface-aero":`Surface Aero`,"stratosphere-blend":`Aero/RCS Blend`,"exosphere-rcs":`RCS Exosphere`,"orbital-handoff":`Orbital Handoff`,"oneill-axial-lowg":`Axial Low-G`};function we(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=e,n=K(t,`regime`),r=typeof n==`string`?n.trim().toLowerCase():``;if(!Se.has(r))return null;let i=r,a=K(t,`mounted`)!==!1;return{regime:i,mounted:a,shielded:a&&i!==`surface-aero`,label:Ce[i]}}function Te(e,t){let r=ge(e);if(r<2)return!1;let i=typeof e?.circumferenceM==`number`&&Number.isFinite(e.circumferenceM)&&e.circumferenceM>0?e.circumferenceM:0;if(i<=0||!Number.isFinite(t))return!1;let a=n(t,i)/i;return Math.floor(a*r)%r%2==1}function Ee(e,t){if(e?.ends!==`caps`)return`Open Ring`;let n=ge(e);if(n<2)return`O'Neill Solid`;let r=Math.floor(n/2);return Te(e,t)?`O'Neill ${r}+${r} · Glass Window`:`O'Neill ${r}+${r} · Land Strip`}function X(e,t){if(!(t>0)||!Number.isFinite(t))return 0;let r=t/64;if(r>0&&Number.isFinite(r)){let i=n(n(e.ts0,r)*64+n(e.s,t),t);if(Number.isFinite(i))return i}let i=s(e);return Number.isFinite(i)?n(i,t):0}function De(t,r,i){if(!(i>0)||!Number.isFinite(i))return 0;if(Math.abs(t.ts0)<1e11&&Math.abs(r.ts0)<1e11){let n=e(t,r,i);if(Number.isFinite(n))return n}let a=X(t,i),o=X(r,i),s=i*.5;return n(a-o+s,i)-s}function Oe(e){let t=2166136261;for(let n=0;n<e.length;n++)t^=e.charCodeAt(n),t=Math.imul(t,16777619)>>>0;return t>>>0}function ke(e,t,r){let i=typeof t.circumferenceM==`number`&&Number.isFinite(t.circumferenceM)&&t.circumferenceM>0?t.circumferenceM:262144,a=X(r,i),o=Math.max(1,Math.round(i/120));return`${e}:${n(Math.floor(a/120),o)}:${Math.floor((Number.isFinite(r.u)?r.u:0)/120)}`}function Ae(e,t){let r=typeof e.circumferenceM==`number`&&Number.isFinite(e.circumferenceM)&&e.circumferenceM>0?e.circumferenceM:262144,i=X(t,r),a=Math.max(1,Math.round(r/G));return`S${n(Math.floor(i/G),a)}:U${Math.round((Number.isFinite(t.u)?t.u:0)/G)}`}function je(){return{camps:[],repairedRelays:[],depletedCells:[],torchesLit:0}}function Me(e,t){let n=je(),r=t===void 0?globalThis.localStorage:t;if(typeof e!=`string`||!e||!r)return n;try{let t=r.getItem(`${ue}${e}`);if(typeof t!=`string`||!t||fe(t))return n;let i=JSON.parse(t);if(!i||typeof i!=`object`||Array.isArray(i))return n;let a=i,o=K(a,`camps`);if(Array.isArray(o))for(let e of o){if(n.camps.length>=12)break;if(!e||typeof e!=`object`||Array.isArray(e))continue;let t=e,r=K(t,`id`),i=K(t,`label`),a=K(t,`pos`),o=K(t,`placedAt`);if(!a||typeof a!=`object`||Array.isArray(a))continue;let s=a,c=K(s,`ts0`),l=K(s,`s`),u=K(s,`u`),d=K(s,`h`);typeof r==`string`&&typeof i==`string`&&typeof c==`number`&&Number.isFinite(c)&&typeof l==`number`&&Number.isFinite(l)&&typeof u==`number`&&Number.isFinite(u)&&typeof d==`number`&&Number.isFinite(d)&&n.camps.push({id:r.slice(0,48),label:i.slice(0,48)||`Shelter Camp`,pos:{ts0:c,s:l,u,h:d},placedAt:typeof o==`number`&&Number.isFinite(o)?o:0})}let s=K(a,`repairedRelays`);if(Array.isArray(s)){let e=new Set;for(let t of s){if(n.repairedRelays.length>=24)break;if(!t||typeof t!=`object`||Array.isArray(t))continue;let r=t,i=K(r,`sectorId`);if(typeof i!=`string`||!i||e.has(i))continue;e.add(i);let a=K(r,`label`),o=K(r,`sAbsM`),s=K(r,`uM`),c=K(r,`repairedAt`);n.repairedRelays.push({sectorId:i.slice(0,32),label:typeof a==`string`&&a?a.slice(0,48):i,sAbsM:typeof o==`number`&&Number.isFinite(o)?o:0,uM:typeof s==`number`&&Number.isFinite(s)?s:0,repairedAt:typeof c==`number`&&Number.isFinite(c)?c:0})}}let c=K(a,`depletedCells`);if(Array.isArray(c))for(let e of c){if(n.depletedCells.length>=256)break;typeof e==`string`&&e.length>0&&e.length<=48&&n.depletedCells.push(e)}let l=K(a,`torchesLit`);typeof l==`number`&&Number.isFinite(l)&&l>0&&(n.torchesLit=Math.min(1e5,Math.floor(l)))}catch{return je()}return n}function Ne(e,t,n){let r=n===void 0?globalThis.localStorage:n;if(typeof e==`string`&&e&&r)try{r.setItem(`${ue}${e}`,JSON.stringify({v:1,camps:t.camps.slice(-12),repairedRelays:t.repairedRelays.slice(-24),depletedCells:t.depletedCells.slice(-256),torchesLit:t.torchesLit}))}catch{}}function Pe(e,t){return w(e,`insulated-wrap`)<=0?0:t<4?Math.min(10,4-t+4):0}function Fe(e,t,n,r,i,a,o){if(Te(t,X(n,typeof t.circumferenceM==`number`&&Number.isFinite(t.circumferenceM)&&t.circumferenceM>0?t.circumferenceM:262144)))return{ok:!1,action:e,message:`Standing on O'Neill glass window strip — move onto a solid Land Strip to harvest.`};let s=Number.isFinite(r)?r:0,c=Number.isFinite(i)?i:0;if(e===`gather`&&s<c-2)return{ok:!1,action:e,message:`Deep water below — gather terrain along shorelines or dry land.`};let l=ke(e,t,n);if(o.depletedCells.includes(l))return{ok:!1,action:e,message:`Local 120 m sector already ${e===`salvage`?`salvaged`:`harvested`} — explore further along the ring.`};let u=he(t),d=Oe(`${t.name??`ring`}|${u.id}|${l}`),f=e===`forage`?u.floraPool:e===`gather`?u.terrainPool:u.salvagePool,m=f[d%f.length]??`reed-fibre`;e===`forage`&&s<=c+2.5&&f.includes(`moss-kelp`)&&(m=`moss-kelp`);let h=e===`salvage`?1+(d>>>8)%2:2+(d>>>8)%2,g=k(a,m,h,!0);if(g.granted<=0)return{ok:!1,action:e,message:g.reason===`weight-limit`?`Pack weight limit reached — consume, craft, or drop items first.`:`Pack is full — clear a slot or craft items first.`};e===`salvage`?a.salvagedCount+=g.granted:a.harvestedCount+=g.granted,o.depletedCells.push(l),o.depletedCells.length>256&&o.depletedCells.splice(0,o.depletedCells.length-256);let _=p(m)?.label??m,v=e===`salvage`?`Salvaged`:e===`gather`?`Gathered`:`Foraged`;return{ok:!0,action:e,itemId:m,count:g.granted,message:`${v} ${g.granted}× ${_} (${u.label}).`}}function Ie(e,t,n,r,i,a,o,s){if(Te(e,X(t,typeof e.circumferenceM==`number`&&Number.isFinite(e.circumferenceM)&&e.circumferenceM>0?e.circumferenceM:262144)))return{outcome:{ok:!1,action:`deploy-beacon`,message:`Cannot anchor Shelter Beacon on an O'Neill glass window strip — step onto solid land.`}};if((Number.isFinite(n)?n:0)<(Number.isFinite(r)?r:0)-.5)return{outcome:{ok:!1,action:`deploy-beacon`,message:`Cannot anchor Shelter Beacon over water — move onto dry terrain.`}};if(w(i,`shelter-beacon`)<1)return{outcome:{ok:!1,action:`deploy-beacon`,message:`Craft a Shelter Respawn Beacon first (4 Stone + 2 Resin Wood + 1 Builder Alloy at shelter).`}};if(O(i,`shelter-beacon`,1)<1)return{outcome:{ok:!1,action:`deploy-beacon`,message:`Shelter Respawn Beacon unavailable in pack.`}};let c=he(e),l=a.camps.length+1,u=Number.isFinite(o)?Math.max(0,Math.floor(o)):0,d=(typeof s==`string`&&s.trim()?s.trim():`${c.label} Camp ${l}`).slice(0,48),f={id:`camp-${u.toString(36)}-${l}`,label:d,pos:{ts0:t.ts0,s:t.s,u:t.u,h:t.h},placedAt:u};return a.camps.push(f),a.camps.length>12&&a.camps.splice(0,a.camps.length-12),{camp:f,outcome:{ok:!0,action:`deploy-beacon`,itemId:`shelter-beacon`,count:1,message:`Anchored ${d} — active shelter & respawn camp relocated.`}}}function Le(e,t,n,r,i){let a=X(t,typeof e.circumferenceM==`number`&&Number.isFinite(e.circumferenceM)&&e.circumferenceM>0?e.circumferenceM:262144);if(Te(e,a))return{ok:!1,action:`repair-relay`,message:`No Transit Relay conduit under glass window strip — step onto solid Land Strip.`};let o=Ae(e,t);if(r.repairedRelays.some(e=>e.sectorId===o))return{ok:!1,action:`repair-relay`,message:`Transit Relay ${o} is already online — travel 2 km to restore another sector.`};if(w(n,`transit-relay-kit`)<1)return{ok:!1,action:`repair-relay`,message:`Craft a Transit Relay Repair Kit first (2 Builder Alloy + 1 Conduit Cell + 1 Resonator Shard at shelter).`};if(O(n,`transit-relay-kit`,1)<1)return{ok:!1,action:`repair-relay`,message:`Transit Relay Repair Kit unavailable in pack.`};let s=he(e),c=Number.isFinite(i)?Math.max(0,Math.floor(i)):0;return r.repairedRelays.push({sectorId:o,label:`${s.label} Relay ${o}`,sAbsM:Math.round(a),uM:Math.round(Number.isFinite(t.u)?t.u:0),repairedAt:c}),r.repairedRelays.length>24&&r.repairedRelays.splice(0,r.repairedRelays.length-24),{ok:!0,action:`repair-relay`,itemId:`transit-relay-kit`,count:1,message:`Transit Relay ${o} restored online (${r.repairedRelays.length} total)!`}}function Re(e,t){return[{id:`forager`,label:`Field Forager`,detail:`Forage or gather 3+ resources`,done:e.harvestedCount>=3},{id:`hand-crafter`,label:`Field Crafter`,detail:`Craft 1+ hand or shelter item`,done:e.craftedCount>=1},{id:`salvager`,label:`Builders’ Salvager`,detail:`Salvage 2+ ancient ruin components`,done:e.salvagedCount>=2},{id:`homesteader`,label:`Shelter Homesteader`,detail:`Deploy a Shelter Respawn Beacon`,done:t.camps.length>=1},{id:`relay-engineer`,label:`Transit Relay Engineer`,detail:`Repair a sector Transit Relay`,done:t.repairedRelays.length>=1}]}function ze(e,t,n){if(!e||!t||!n)return 0;let r=De(t,n,typeof e.circumferenceM==`number`&&Number.isFinite(e.circumferenceM)&&e.circumferenceM>0?e.circumferenceM:262144),i=t.u-n.u,a=Math.hypot(r,i);return Number.isFinite(a)?Math.max(0,Math.round(a)):0}var Be=`data-aw-survival-field-style`,Ve=`
.aw-sf-trigger {
  position: fixed;
  top: 60px;
  left: 50%;
  transform: translateX(-50%);
  max-width: calc(100vw - 24px);
  box-sizing: border-box;
  z-index: 14;
  appearance: none;
  border: 1px solid rgba(148, 163, 184, 0.52);
  border-radius: 999px;
  background: rgba(12, 18, 28, 0.94);
  color: #f8fafc;
  padding: 6px 12px;
  font-family: ui-sans-serif, system-ui, -apple-system, sans-serif;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  min-height: 32px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.aw-sf-trigger:hover {
  background: rgba(20, 32, 48, 0.98);
  border-color: #7dd3fc;
}
:where(body:has(.aw-oneill-pill:not([hidden]))) .aw-sf-trigger,
:where(body:has(.aw-first-light:not([hidden]))) .aw-sf-trigger,
:where(body:has(.aw-live-presence:not([hidden]))) .aw-sf-trigger,
:where(body:has(.aw-mcpc-trigger:not([hidden]))) .aw-sf-trigger {
  top: 108px;
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden]))) .aw-sf-trigger,
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-live-presence:not([hidden]))) .aw-sf-trigger,
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-mcpc-trigger:not([hidden]))) .aw-sf-trigger,
:where(body:has(.aw-first-light:not([hidden])):has(.aw-live-presence:not([hidden]))) .aw-sf-trigger,
:where(body:has(.aw-first-light:not([hidden])):has(.aw-mcpc-trigger:not([hidden]))) .aw-sf-trigger,
:where(body:has(.aw-live-presence:not([hidden])):has(.aw-mcpc-trigger:not([hidden]))) .aw-sf-trigger {
  top: 152px;
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-live-presence:not([hidden]))) .aw-sf-trigger,
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-mcpc-trigger:not([hidden]))) .aw-sf-trigger,
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-live-presence:not([hidden])):has(.aw-mcpc-trigger:not([hidden]))) .aw-sf-trigger,
:where(body:has(.aw-first-light:not([hidden])):has(.aw-live-presence:not([hidden])):has(.aw-mcpc-trigger:not([hidden]))) .aw-sf-trigger {
  top: 196px;
}
html.aw-clean .aw-sf-trigger,
body.aw-clean .aw-sf-trigger,
.aw-clean .aw-sf-trigger,
.aw-ui.aw-clean .aw-sf-trigger,
body:has(.aw-ui.aw-clean) .aw-sf-trigger,
html.aw-clean dialog.aw-sf-dialog,
body.aw-clean dialog.aw-sf-dialog,
.aw-clean dialog.aw-sf-dialog,
.aw-ui.aw-clean dialog.aw-sf-dialog,
body:has(.aw-ui.aw-clean) dialog.aw-sf-dialog {
  display: none;
}
.aw-sf-trigger:focus-visible,
.aw-sf-btn:focus-visible,
.aw-sf-btn-primary:focus-visible,
.aw-sf-craft-btn:focus-visible {
  outline: 2px solid #38bdf8;
  outline-offset: 2px;
}
dialog.aw-sf-dialog {
  box-sizing: border-box;
  width: min(600px, calc(100vw - 28px));
  max-width: calc(100vw - 20px);
  max-height: calc(100dvh - 140px);
  overflow-y: auto;
  overscroll-behavior: contain;
  border-radius: 14px;
  border: 1px solid rgba(148, 163, 184, 0.45);
  background: #0c121a;
  color: #f1f5f9;
  padding: 16px;
  font-family: ui-sans-serif, system-ui, -apple-system, sans-serif;
  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.65);
}
@media (max-width: 600px) {
  dialog.aw-sf-dialog {
    width: min(600px, calc(100vw - 20px));
    padding: 12px;
    max-height: calc(100dvh - 80px);
  }
}
dialog.aw-sf-dialog::backdrop {
  background: rgba(2, 6, 14, 0.68);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) dialog.aw-sf-dialog,
:where(body:has(.aw-toast.aw-show)) dialog.aw-sf-dialog {
  max-height: calc(100dvh - 196px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden]))) dialog.aw-sf-dialog,
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) dialog.aw-sf-dialog {
  max-height: calc(100dvh - 248px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) dialog.aw-sf-dialog {
  max-height: calc(100dvh - 300px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden]))) dialog.aw-sf-dialog {
  max-height: calc(100dvh - 220px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) dialog.aw-sf-dialog,
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-toast.aw-show)) dialog.aw-sf-dialog {
  max-height: calc(100dvh - 276px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) dialog.aw-sf-dialog {
  max-height: calc(100dvh - 328px);
}
.aw-sf-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}
.aw-sf-title {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  color: #f8fafc;
}
.aw-sf-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 6px;
}
.aw-sf-badge {
  font-size: 11px;
  font-weight: 600;
  color: #e0f2fe;
  background: #10253c;
  border: 1px solid rgba(125, 211, 252, 0.45);
  border-radius: 999px;
  padding: 2px 8px;
}
.aw-sf-meta {
  font-size: 12px;
  color: #cbd5e1;
  margin: 0 0 10px 0;
  line-height: 1.45;
  overflow-wrap: anywhere;
}
.aw-sf-section {
  margin-top: 12px;
}
.aw-sf-section-title {
  margin: 0 0 8px 0;
  font-size: 12px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: #e2e8f0;
}
.aw-sf-actions-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
  gap: 8px;
}
.aw-sf-btn {
  appearance: none;
  border: 1px solid rgba(148, 163, 184, 0.48);
  border-radius: 8px;
  background: #1e293b;
  color: #f8fafc;
  padding: 7px 10px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  min-height: 34px;
  text-align: left;
}
.aw-sf-btn:hover:not(:disabled) {
  background: #334155;
  border-color: #7dd3fc;
}
.aw-sf-btn:disabled {
  background: #172030;
  color: #94a3b8;
  border-color: rgba(148, 163, 184, 0.24);
  cursor: not-allowed;
}
.aw-sf-btn-primary {
  appearance: none;
  border: 1px solid #7dd3fc;
  border-radius: 8px;
  background: #075985;
  color: #f8fafc;
  padding: 7px 10px;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  min-height: 34px;
  text-align: left;
}
.aw-sf-btn-primary:hover:not(:disabled) {
  background: #0369a1;
  border-color: #bae6fd;
}
.aw-sf-btn-primary:disabled {
  background: #172030;
  color: #94a3b8;
  border-color: rgba(148, 163, 184, 0.24);
  cursor: not-allowed;
}
.aw-sf-recipe-list,
.aw-sf-milestone-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.aw-sf-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 10px;
  border-radius: 8px;
  border: 1px solid rgba(148, 163, 184, 0.28);
  background: #111b2b;
  font-size: 12px;
  min-width: 0;
}
.aw-sf-row > div {
  min-width: 0;
}
.aw-sf-row-label {
  font-weight: 600;
  color: #f8fafc;
  overflow-wrap: anywhere;
}
.aw-sf-row-detail {
  color: #cbd5e1;
  font-size: 11px;
  overflow-wrap: anywhere;
}
.aw-sf-craft-btn {
  appearance: none;
  border: 1px solid #7dd3fc;
  border-radius: 7px;
  background: #075985;
  color: #f8fafc;
  padding: 4px 10px;
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
  min-height: 28px;
  white-space: nowrap;
}
.aw-sf-craft-btn:hover:not(:disabled) {
  background: #0369a1;
}
.aw-sf-craft-btn:disabled {
  background: #172030;
  color: #94a3b8;
  border-color: rgba(148, 163, 184, 0.24);
  cursor: not-allowed;
}
.aw-sf-pill-done {
  font-size: 11px;
  font-weight: 700;
  padding: 2px 7px;
  border-radius: 999px;
  background: #064e3b;
  color: #ecfdf5;
  border: 1px solid #6ee7b7;
}
.aw-sf-pill-open {
  font-size: 11px;
  font-weight: 700;
  padding: 2px 7px;
  border-radius: 999px;
  background: #1e293b;
  color: #e2e8f0;
  border: 1px solid rgba(148, 163, 184, 0.45);
}
.aw-sf-status {
  margin-top: 10px;
  min-height: 18px;
  font-size: 12px;
  color: #fde68a;
  overflow-wrap: anywhere;
}
@media (max-width: 600px) {
  .aw-sf-trigger,
  .aw-sf-btn,
  .aw-sf-btn-primary,
  .aw-sf-craft-btn {
    min-height: 36px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .aw-sf-trigger,
  .aw-sf-btn,
  .aw-sf-btn-primary,
  .aw-sf-craft-btn {
    transition: none;
  }
}
@media (forced-colors: active) {
  dialog.aw-sf-dialog,
  .aw-sf-row,
  .aw-sf-badge,
  .aw-sf-pill-open {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border: 1px solid CanvasText;
  }
  .aw-sf-title,
  .aw-sf-meta,
  .aw-sf-section-title,
  .aw-sf-row-label,
  .aw-sf-row-detail,
  .aw-sf-status {
    color: CanvasText;
  }
  .aw-sf-pill-done {
    forced-color-adjust: auto;
    background: Highlight;
    color: HighlightText;
    border: 1px solid Highlight;
  }
  .aw-sf-trigger,
  .aw-sf-trigger:hover,
  .aw-sf-btn,
  .aw-sf-btn:hover:not(:disabled),
  .aw-sf-btn-primary,
  .aw-sf-btn-primary:hover:not(:disabled),
  .aw-sf-craft-btn,
  .aw-sf-craft-btn:hover:not(:disabled) {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border: 1px solid ButtonText;
  }
  .aw-sf-trigger:disabled,
  .aw-sf-btn:disabled,
  .aw-sf-btn-primary:disabled,
  .aw-sf-craft-btn:disabled {
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-sf-trigger:hover,
  .aw-sf-btn:hover:not(:disabled),
  .aw-sf-btn-primary:hover:not(:disabled),
  .aw-sf-craft-btn:hover:not(:disabled) {
    border-color: Highlight;
  }
  .aw-sf-trigger:focus-visible,
  .aw-sf-btn:focus-visible,
  .aw-sf-btn-primary:focus-visible,
  .aw-sf-craft-btn:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`,He=new WeakMap;function Ue(e){let t=He.get(e);if(t)return t.refs+=1,()=>We(e);let n=e.createElement(`style`);return n.setAttribute(Be,`1`),n.textContent=Ve,(e.head??e.documentElement)?.appendChild(n),He.set(e,{node:n,refs:1}),()=>We(e)}function We(e){let t=He.get(e);if(t&&(--t.refs,t.refs<=0)){He.delete(e);try{t.node.remove()}catch{}}}function Z(e){if(!e)return!1;try{if(e.documentElement?.classList?.contains?.(`aw-clean`)||e.body?.classList?.contains?.(`aw-clean`)||typeof e.querySelector==`function`&&e.querySelector(`.aw-ui.aw-clean`)!==null)return!0}catch{return!1}return!1}function Ge(e){if(!e||typeof e!=`object`)return!1;let t=e;if(t.isContentEditable)return!0;let n=typeof t.tagName==`string`?t.tagName.toUpperCase():``;if(n===`INPUT`||n===`TEXTAREA`||n===`SELECT`)return!0;if(typeof t.getAttribute==`function`){let e=t.getAttribute(`role`);if(e===`textbox`||e===`searchbox`||e===`combobox`)return!0}return!1}function Ke(e,t,n){if(!e||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||e.code!==`Escape`&&e.key!==`Escape`||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||Z(t))return!1;if(typeof t.querySelectorAll==`function`&&n){let e=Array.from(t.querySelectorAll(`dialog[open], [aria-modal="true"]:not([hidden])`));if(e.length>0){let t=e.indexOf(n);if(t<0||t<e.length-1)return!1}}return!0}function qe(e,t,n){if(!e||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||e.code!==`KeyB`||!e.altKey||!e.shiftKey||e.ctrlKey||e.metaKey||Ge(e.target)||Ge(t.activeElement)||Z(t))return!1;if(typeof t.querySelector==`function`){let e=t.querySelector(`dialog[open], [aria-modal="true"]:not([hidden])`);if(e!==null&&e!==n)return!1}return!0}function Je(e,t,n){let r=!1,i=!1,a=Ue(e),o=e.createElement(`button`);o.type=`button`,o.className=`aw-sf-trigger`,o.setAttribute(`data-panel`,`survival-field`),o.setAttribute(`aria-haspopup`,`dialog`),o.setAttribute(`aria-expanded`,`false`),o.textContent=`Field Craft · 0/5`;let s=e.createElement(`dialog`);s.className=`aw-sf-dialog`,s.setAttribute(`aria-label`,`M5 Survival Field Craft & Progression`);let c=e.createElement(`div`);c.className=`aw-sf-head`;let l=e.createElement(`div`),u=e.createElement(`h2`);u.className=`aw-sf-title`,u.textContent=`Survival Field Craft & Progression`;let d=e.createElement(`div`);d.className=`aw-sf-badges`;let p=e.createElement(`span`);p.className=`aw-sf-badge`,p.setAttribute(`data-sf-badge`,`biome`);let m=e.createElement(`span`);m.className=`aw-sf-badge`,m.setAttribute(`data-sf-badge`,`habitat`);let h=e.createElement(`span`);h.className=`aw-sf-badge`,h.setAttribute(`data-sf-badge`,`camp`);let g=e.createElement(`span`);g.className=`aw-sf-badge`,g.setAttribute(`data-sf-badge`,`relays`);let _=e.createElement(`span`);_.className=`aw-sf-badge`,_.setAttribute(`data-sf-badge`,`live-env`),_.hidden=!0,d.append(p,m,h,g,_),l.append(u,d);let v=e.createElement(`button`);v.type=`button`,v.className=`aw-sf-btn`,v.textContent=`Close`,v.setAttribute(`aria-label`,`Close Survival Field Craft`),c.append(l,v);let y=e.createElement(`p`);y.className=`aw-sf-meta`,y.setAttribute(`data-sf-climate`,`true`);let b=e.createElement(`section`);b.className=`aw-sf-section`;let x=e.createElement(`h3`);x.className=`aw-sf-section-title`,x.textContent=`Field Operations`;let S=e.createElement(`div`);S.className=`aw-sf-actions-grid`;let C=(t,n,r=!1)=>{let i=e.createElement(`button`);return i.type=`button`,i.className=r?`aw-sf-btn-primary`:`aw-sf-btn`,i.setAttribute(`data-sf-action`,t),i.textContent=n,i.addEventListener(`click`,()=>{let n={action:t};e.dispatchEvent(new CustomEvent(U,{detail:n}))}),i},w=C(`forage`,`Forage Native Flora`,!0),ee=C(`gather`,`Gather Local Terrain`,!0),T=C(`salvage`,`Salvage Builders’ Ruins`,!0),E=C(`light-torch`,`Light Ember Torch (0)`),te=C(`deploy-beacon`,`Deploy Shelter Beacon (0)`),D=C(`repair-relay`,`Repair Transit Relay (0)`);S.append(w,ee,T,E,te,D),b.append(x,S);let ne=e.createElement(`section`);ne.className=`aw-sf-section`;let O=e.createElement(`h3`);O.className=`aw-sf-section-title`,O.textContent=`Field & Shelter Recipes`;let k=e.createElement(`div`);k.className=`aw-sf-recipe-list`,k.setAttribute(`data-sf-recipes`,`true`),ne.append(O,k);let A=e.createElement(`section`);A.className=`aw-sf-section`;let j=e.createElement(`h3`);j.className=`aw-sf-section-title`,j.textContent=`M5 Progression Milestones`;let M=e.createElement(`div`);M.className=`aw-sf-milestone-list`,M.setAttribute(`data-sf-milestones`,`true`),A.append(j,M);let N=e.createElement(`div`);N.className=`aw-sf-status`,N.setAttribute(`role`,`status`),N.setAttribute(`aria-live`,`polite`),s.append(c,y,b,ne,A,N);let P=()=>{if(!Z(e)&&o.isConnected!==!1&&!o.hidden)try{o.focus()}catch{}},F=e=>{if(r)return;let t=!!e;if(t!==i){if(i=t,o.setAttribute(`aria-expanded`,i?`true`:`false`),i){try{n?.()}catch{}try{typeof s.showModal==`function`&&!s.open?s.showModal():s.setAttribute(`open`,``)}catch{s.setAttribute(`open`,``)}}else{try{typeof s.close==`function`&&s.open?s.close():s.removeAttribute(`open`)}catch{s.removeAttribute(`open`)}P()}}},I=()=>F(!i),re=()=>F(!1),ie=e=>{if(e.target!==s||!i)return;let t=e;if(typeof s.getBoundingClientRect==`function`&&typeof t.clientX==`number`&&typeof t.clientY==`number`){let e=s.getBoundingClientRect();if(e.width>0&&e.height>0&&t.clientX>=e.left&&t.clientX<=e.right&&t.clientY>=e.top&&t.clientY<=e.bottom)return}F(!1)},L=e=>{e.preventDefault?.(),F(!1)},R=()=>{!r&&i&&(i=!1,o.setAttribute(`aria-expanded`,`false`),P())},z=t=>{if(r)return;let n=t;if((n.code===`Escape`||n.key===`Escape`)&&i){if(!Ke(n,e,s))return;n.preventDefault?.(),n.stopPropagation?.(),F(!1)}else qe(n,e,s)&&(n.preventDefault?.(),F(!i))};o.addEventListener(`click`,I),v.addEventListener(`click`,re),s.addEventListener(`click`,ie),s.addEventListener(`cancel`,L),s.addEventListener(`close`,R),t?.addEventListener?.(`keydown`,z,!0),(e.body??e.documentElement)?.append(o,s);let B=new Map,V=new Map;return{get open(){return i&&!r},setOpen:F,update:t=>{if(r)return;o.hidden=!t.active||!t.visible,o.textContent=`Field Craft · ${t.completedMilestones}/${t.totalMilestones}`,p.textContent=`${t.biomeLabel} (${t.biomeHeatC>=0?`+`:``}${t.biomeHeatC}°C)`,m.textContent=t.habitatLabel,h.textContent=t.sheltered?t.buildingSheltered?(t.hearthWarmth??0)>=.25?`Hearth Shelter`:`Modular Shelter`:`Sheltered · ${t.activeCampLabel}`:`Camp ${t.shelterDistanceM} m`,g.textContent=`Relays: ${t.repairedRelayCount}`;let n=[];if(t.craftEnvelopeShielded&&t.craftEnvelopeRegime&&n.push(`Cabin Shield · ${t.craftEnvelopeRegime}`),t.seasonLabel&&t.seasonTempDeltaC!==void 0){let e=t.seasonTempDeltaC>=0?`+`:``;n.push(`${t.seasonLabel} ${e}${Math.round(t.seasonTempDeltaC)}°C`)}n.length>0?(_.hidden=!1,_.textContent=n.join(` · `)):(_.hidden=!0,_.textContent=``),y.textContent=`${t.climateHint}${t.hasInsulatedCloak?` · Insulated Rim Cloak active`:``}`,w.disabled=!t.active||t.onOptionBWindow,ee.disabled=!t.active||t.onOptionBWindow,T.disabled=!t.active||t.onOptionBWindow,E.textContent=`Light Ember Torch (${t.torchCount})`,E.disabled=!t.active||t.torchCount<1,te.textContent=`Deploy Shelter Beacon (${t.beaconCount})`,te.disabled=!t.active||t.onOptionBWindow||t.beaconCount<1,D.textContent=t.currentSectorRepaired?`Relay ${t.currentSectorId} Online`:`Repair Transit Relay (${t.relayKitCount})`,D.disabled=!t.active||t.onOptionBWindow||t.currentSectorRepaired||t.relayKitCount<1;let i=new Set;for(let n of t.recipes){i.add(n.id);let r=n.inputs.map(e=>`${e.count}× ${e.itemId}`).join(`, `),a=`${n.station===`shelter`?`Shelter`:`Hand`} · ${r}`,o=B.get(n.id);if(o){o.nameEl.textContent!==n.label&&(o.nameEl.textContent=n.label),o.detailEl.textContent!==a&&(o.detailEl.textContent=a),o.craftBtn.disabled=!t.active||!n.craftable;continue}let s=e.createElement(`div`);s.className=`aw-sf-row`;let c=e.createElement(`div`),l=e.createElement(`div`);l.className=`aw-sf-row-label`,l.textContent=n.label;let u=e.createElement(`div`);u.className=`aw-sf-row-detail`,u.textContent=a,c.append(l,u);let d=e.createElement(`button`);d.type=`button`,d.className=`aw-sf-craft-btn`,d.setAttribute(`data-sf-craft`,n.id),d.textContent=`Craft`,d.disabled=!t.active||!n.craftable;let p=n.id;d.addEventListener(`click`,()=>{let t={action:`craft`,recipeId:p};e.dispatchEvent(new CustomEvent(f,{detail:t}))}),s.append(c,d),k.append(s),B.set(n.id,{row:s,nameEl:l,detailEl:u,craftBtn:d})}for(let[e,t]of B)i.has(e)||(t.row.remove(),B.delete(e));let a=new Set;for(let n of t.milestones){a.add(n.id);let t=n.done?`aw-sf-pill-done`:`aw-sf-pill-open`,r=n.done?`DONE`:`OPEN`,i=V.get(n.id);if(i){i.nameEl.textContent!==n.label&&(i.nameEl.textContent=n.label),i.detailEl.textContent!==n.detail&&(i.detailEl.textContent=n.detail),i.pillEl.className!==t&&(i.pillEl.className=t),i.pillEl.textContent!==r&&(i.pillEl.textContent=r);continue}let o=e.createElement(`div`);o.className=`aw-sf-row`,o.setAttribute(`data-sf-milestone`,n.id);let s=e.createElement(`div`),c=e.createElement(`div`);c.className=`aw-sf-row-label`,c.textContent=n.label;let l=e.createElement(`div`);l.className=`aw-sf-row-detail`,l.textContent=n.detail,s.append(c,l);let u=e.createElement(`span`);u.className=t,u.textContent=r,o.append(s,u),M.append(o),V.set(n.id,{row:o,nameEl:c,detailEl:l,pillEl:u})}for(let[e,t]of V)a.has(e)||(t.row.remove(),V.delete(e));N.textContent=t.notice},stop(){if(!r){if(r=!0,i)try{typeof s.close==`function`&&s.open?s.close():s.removeAttribute(`open`)}catch{}i=!1,o.removeEventListener(`click`,I),v.removeEventListener(`click`,re),s.removeEventListener(`click`,ie),s.removeEventListener(`cancel`,L),s.removeEventListener(`close`,R),t?.removeEventListener?.(`keydown`,z,!0);try{o.remove()}catch{}try{s.remove()}catch{}B.clear(),V.clear(),a?.(),a=null}}}}var Ye=b.defaultShelterRadiusM,Xe=`arcward.survival.v1.`;function Ze(e){return!!e&&Number.isFinite(e.ts0)&&Number.isFinite(e.s)&&Number.isFinite(e.u)&&Number.isFinite(e.h)}function Q(e){if(e)try{e()}catch{}}function Qe(e){if(!e)return``;try{return l(e)}catch{return``}}function $(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function $e(e){return!!e&&typeof e==`object`&&!Array.isArray(e)}function et(e,n){if(!e||typeof e!=`object`||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||o(e.target)||o(n?.activeElement)||t(n)||n?.documentElement?.classList?.contains?.(`aw-clean`)||n?.body?.classList?.contains?.(`aw-clean`))return!0;if(typeof n?.querySelector==`function`)try{if(n.querySelector(`.aw-ui.aw-clean`)!=null||n.querySelector(`[aria-modal="true"]:not([hidden])`)!=null)return!0}catch{}return!1}function tt(e,t){let n=e?.atmosphere?.density,r=typeof n==`number`&&Number.isFinite(n)?Math.max(0,Math.min(1.5,n)):0;if(r<=0)return 0;let i=e.gravityG,a=8500/Math.max(.25,typeof i==`number`&&Number.isFinite(i)?i:1),o=r*Math.exp(-(Number.isFinite(t)?Math.max(0,t):0)/a);return Number.isFinite(o)?Math.max(0,Math.min(1,o)):0}function nt(e){e.slots.length>0||(k(e,`freshwater-flask`,1,!0),k(e,`trail-ration`,1,!0),k(e,`native-fruit`,3,!0),k(e,`moss-kelp`,1,!0),k(e,`reed-fibre`,3,!0),k(e,`clay`,2,!0),k(e,`resin-wood`,2,!0))}function rt(e,t,n){if(!e||!n)nt(t);else try{let r=n.getItem(`${Xe}${e}`);if(typeof r!=`string`||!r||fe(r)){nt(t);return}let i=JSON.parse(r);v(t,i)||nt(t)}catch{nt(t)}}function it(e,t,n){if(e&&n)try{n.setItem(`${Xe}${e}`,JSON.stringify(D(t)))}catch{}}function at(e,t,n,r){e.active=n,e.visible=r,e.hydration=t.hydration,e.nutrition=t.nutrition,e.warmth=t.warmth,e.air=t.air,e.health=t.health,e.ambientTempC=t.ambientTempC,e.airDensity=t.airDensity,e.wetness=t.wetness,e.sheltered=t.sheltered,e.pressurized=t.pressurized,e.alert=t.alert,e.hazards=t.hazards,e.needsRespawn=t.needsRespawn,e.lastFallSpeedMps=t.lastFallSpeedMps,e.lastFallDamage=t.lastFallDamage,e.respawnCount=t.respawnCount}function ot(e,t={}){let n=t.doc??globalThis.document,r=t.win??globalThis.window,i=t.intervalMs??500,a=i===0?0:Number.isFinite(i)&&i>0?Math.min(2147483647,Math.max(50,i)):500,o=typeof t.waterLevelM==`number`&&Number.isFinite(t.waterLevelM)?t.waterLevelM:0,s=!0,l=!0,p=!1,v=c(),D=[],k=C(!0),A=x(),j=je(),M=e.spec,N=Qe(M),P=null,F=null,I=!1,re=null,ie=0,L=0,R=null,z=null,B=null,V=new WeakSet,H=``,ue=t.now??(()=>Date.now()),W=t.storage===void 0?globalThis.localStorage:t.storage,G=t.audio===void 0?ae({spec:M,doc:n,win:r,...t.audioOptions}):t.audio,de=null;t.mountFieldHud!==!1&&n&&typeof n.createElement==`function`&&(de=Je(n,r,()=>{Q(()=>e.exitPointerLock?.())}));let fe=t=>{M=t,N=Qe(t);let n=C(!0);Object.assign(k,n),Object.assign(k.hazards,n.hazards),k.sheltered=!0,k.hazards.sheltered=!0,A=x(),t&&rt(N,A,W),j=t?Me(N,W):je();let r=e.readCurrentView?.(),i=j.camps[j.camps.length-1];P=i?{...i.pos}:r&&Ze(r.pos)?{...r.pos}:{ts0:0,s:0,u:0,h:0},F=r&&Ze(r.pos)?{...r.pos}:null,I=!1,ie=0,L=0,R=null,z=null,B=null,H=i?`Active camp restored: ${i.label}.`:``,re=r&&Number.isFinite(r.timeS)?r.timeS:0};fe(M);let K={active:!0,visible:!0,hydration:k.hydration,nutrition:k.nutrition,warmth:k.warmth,air:k.air,health:k.health,ambientTempC:k.ambientTempC,airDensity:k.airDensity,wetness:k.wetness,sheltered:k.sheltered,pressurized:k.pressurized,alert:k.alert,hazards:k.hazards,needsRespawn:k.needsRespawn,lastFallSpeedMps:k.lastFallSpeedMps,lastFallDamage:k.lastFallDamage,respawnCount:k.respawnCount},q={active:!0,visible:!0,maxSlots:A.maxSlots,usedSlots:A.slots.length,weightKg:A.weightKg,maxWeightKg:A.maxWeightKg,overloaded:A.weightKg>A.maxWeightKg,sheltered:k.sheltered,slots:A.slots,recipes:D,harvestedCount:A.harvestedCount,craftedCount:A.craftedCount,salvagedCount:A.salvagedCount,dropOnDeathPolicy:`drop-shelter`},J={altitudeM:0,exerting:!1,inWater:!1,inFreshwater:!1,sheltered:!0,pressurized:!1,airDensity:1,sunVisible:1,biomeHeatC:0,precipCooling:0,windMps:3,stalledPlate:!1,breachProximity:0,landingSpeedMps:0,fallDampingFactor:1,crouchDrink:!1},pe=()=>{let t=e.readCurrentView?.(),n=t&&Ze(t.pos)?t.pos:F??{ts0:0,s:0,u:0,h:0},r=M,i=X(n,r&&Number.isFinite(r.circumferenceM)&&r.circumferenceM>0?r.circumferenceM:262144),a=he(r),o=Te(r,i),c=r?Ae(r,n):`S0:U0`,u=j.repairedRelays.some(e=>e.sectorId===c),d=Re(A,j),f=0;for(let e=0;e<d.length;e++)d[e]?.done&&(f+=1);let p=j.camps[j.camps.length-1];return{active:s,visible:l,ringKey:N,biomeId:a.id,biomeLabel:a.label,biomeHeatC:a.biomeHeatC,climateHint:a.climateHint,habitatLabel:Ee(r,i),onOptionBWindow:o,sheltered:k.sheltered,shelterDistanceM:ze(r,n,P),campCount:j.camps.length,activeCampLabel:p?.label??`Landing Shelter`,repairedRelayCount:j.repairedRelays.length,currentSectorId:c,currentSectorRepaired:u,hasInsulatedCloak:w(A,`insulated-wrap`)>0,torchCount:w(A,`camp-torch`),beaconCount:w(A,`shelter-beacon`),relayKitCount:w(A,`transit-relay-kit`),harvestedCount:A.harvestedCount,craftedCount:A.craftedCount,salvagedCount:A.salvagedCount,milestones:d,completedMilestones:f,totalMilestones:d.length,recipes:[...D],notice:H,...R?.sheltered?{buildingSheltered:!0,hearthWarmth:R.hearthWarmth}:{},...z&&(z.seasonKind!==`none`||z.seasonQuarter!==null||Math.abs(z.tempDeltaC)>=.5)?{seasonTempDeltaC:z.tempDeltaC,seasonLabel:z.seasonLabel}:{},...B?{craftEnvelopeRegime:B.regime,craftEnvelopeShielded:B.shielded}:{}}},Y=()=>{if(!n)return;k.active=s,at(K,k,s,l),m(A,k.sheltered,D),q.active=s,q.visible=l,q.maxSlots=A.maxSlots,q.usedSlots=A.slots.length,q.weightKg=A.weightKg,q.maxWeightKg=A.maxWeightKg,q.overloaded=A.weightKg>A.maxWeightKg,q.sheltered=k.sheltered,q.slots=A.slots,q.recipes=D,q.harvestedCount=A.harvestedCount,q.craftedCount=A.craftedCount,q.salvagedCount=A.salvagedCount;let e=pe();Q(()=>de?.update(e));let t=(e,t)=>{Q(()=>{typeof CustomEvent==`function`?n.dispatchEvent(new CustomEvent(e,{detail:t})):n.dispatchEvent({type:e,detail:t})})};t(ee,K),t(ne,q),t(oe,e)},me=()=>(at(K,k,s,l),m(A,k.sheltered,D),{survival:{...K,hazards:{...k.hazards}},inventory:{...q,slots:[...q.slots],recipes:[...q.recipes]},progression:pe()}),ge=()=>{let n=M;if(n&&s&&!p){let r=e.readCurrentView?.();if(!r)return Y(),me();let i=r.pos;if(!Ze(i)||!Number.isFinite(n.circumferenceM)||n.circumferenceM<=0)return Y(),me();let a=Number.isFinite(r.timeS)?r.timeS:re??0,c=re===null?0:Math.max(0,a-re);re=a;let l=X(i,n.circumferenceM);Q(()=>{d(n,l,i.u,a,v)});let u=!1;if(P){let e=De(i,P,n.circumferenceM),t=i.u-P.u,r=Math.hypot(e,t);u=Number.isFinite(r)&&r<=Ye}let f=R?.sheltered===!0,p=u||f,m=f?Math.round((R?.hearthWarmth??0)*12):0,h=z?.tempDeltaC??0,g=z?.wetnessScale??1,_=B?.shielded===!0,y=I||_,x=i.h;if(t.getGroundHeightM)try{x=t.getGroundHeightM(n,i)}catch{x=i.h}let S=Number.isFinite(x)?x:i.h,C=i.h<=o+.15,w=C&&S>o-4,ee=0;if(F&&c>.001){let e=De(i,F,n.circumferenceM),t=i.u-F.u,r=Math.hypot(e,t);Number.isFinite(r)&&(ee=r/c)}F={ts0:i.ts0,s:i.s,u:i.u,h:i.h};let T=ee>5.5||C,E=Math.min(1,Math.max(0,(ee-2)/14+(C?.35:0))),D=he(n),ne=Pe(A,D.biomeHeatC),O=Math.max(L,Math.max(0,i.h*.01)),j=f?1-.75*(R?.enclosure??.5):1;J.altitudeM=i.h,J.airDensity=tt(n,i.h),J.sunVisible=v.sunVisible,J.biomeHeatC=D.biomeHeatC+ne+m+h,J.precipCooling=y?0:Math.min(1,ie*g),J.inWater=C,J.inFreshwater=w,J.sheltered=p,J.pressurized=y,J.windMps=y?0:O*j,J.exerting=T,te(k,J,c,b),Q(()=>{G?.sync({airDensity:k.airDensity,pressurized:k.pressurized,sheltered:k.sheltered,warmth:k.warmth,oxygen:k.air,exertion:Math.max(E,k.hazards.hypoxia?.65:0),chilled:k.hazards.chilled,hypoxic:k.hazards.hypoxia,active:s})})}return Y(),me()},ve=(e,t,n)=>{k.hydration=Math.min(100,k.hydration+e),k.nutrition=Math.min(100,k.nutrition+t),k.warmth=Math.min(100,k.warmth+n),k.hazards.dehydrated=k.hydration<=b.warningThreshold,k.hazards.hungry=k.nutrition<=b.warningThreshold,k.hazards.chilled=k.warmth<=b.warningThreshold||k.ambientTempC<b.coldThresholdC,k.alert=y(k,b)},ye=e=>{if(p||!s)return;let t=e.detail;if(!$e(t))return;let n=$(t,`action`);if(typeof n==`string`){if(n===`drink`){let e=A.slots.findIndex(e=>e.itemId===`freshwater-flask`||e.itemId===`filter-canteen`);if(e>=0){let t=T(A,e,!0);t.consumed&&ve(t.hydrationGain,t.nutritionGain,t.warmthGain)}else ve(k.sheltered?35:20,0,0)}else if(n===`eat`){let e=A.slots.findIndex(e=>e.itemId===`trail-ration`||e.itemId===`native-fruit`||e.itemId===`moss-kelp`);if(e>=0){let t=T(A,e,!0);t.consumed&&ve(t.hydrationGain,t.nutritionGain,t.warmthGain)}else k.sheltered&&ve(5,30,0)}else if(n===`rest-warm`){if(k.sheltered){let e=R?.sheltered===!0&&(R.hearthWarmth??0)>=.25,t=e?45:35,n=e?15:10;k.warmth=Math.min(100,k.warmth+t),k.health=Math.min(100,k.health+n),k.hazards.chilled=k.warmth<=b.warningThreshold,k.alert=y(k,b),e&&(H=`Warmed by Modular Hearth Shelter (+45 warmth, +15 health).`),G?.triggerActionCue(`shelter-warmth`)}else O(A,`camp-torch`,1)>=1&&(j.torchesLit+=1,k.warmth=Math.min(100,k.warmth+28),k.hazards.chilled=k.warmth<=b.warningThreshold,k.alert=y(k,b),H=`Lit Resin Ember Torch (+28 warmth away from shelter).`,G?.triggerActionCue(`shelter-warmth`),M&&Ne(N,j,W))}else if(n===`respawn`)k.hydration=b.respawnHydration,k.nutrition=b.respawnNutrition,k.warmth=b.respawnWarmth,k.air=100,k.health=b.respawnHealth,k.needsRespawn=!1,k.respawnCount+=1,k.sheltered=!0,k.hazards.sheltered=!0,k.hazards.dehydrated=!1,k.hazards.hungry=!1,k.hazards.chilled=!1,k.hazards.hypoxia=!1,k.hazards.overheated=!1,k.hazards.fallImpact=!1,k.hazards.incapacitated=!1,k.alert=y(k,b),G?.triggerActionCue(k.pressurized?`visor-seal`:`stamina-recover`);else return;M&&it(N,A,W),Y()}},be=(n,r)=>{if(p||!s||!M)return{ok:!1,action:n,message:`Survival mode is inactive.`};let i=e.readCurrentView?.(),a=i&&Ze(i.pos)?i.pos:F??{ts0:0,s:0,u:0,h:0},c=a.h;if(t.getGroundHeightM)try{c=t.getGroundHeightM(M,a)}catch{c=a.h}let l=Number.isFinite(c)?c:a.h,u;if(n===`forage`||n===`gather`||n===`salvage`)u=Fe(n,M,a,l,o,A,j);else if(n===`light-torch`)O(A,`camp-torch`,1)>=1?(j.torchesLit+=1,k.warmth=Math.min(100,k.warmth+28),k.hazards.chilled=k.warmth<=b.warningThreshold,k.alert=y(k,b),G?.triggerActionCue(`shelter-warmth`),u={ok:!0,action:n,itemId:`camp-torch`,count:1,message:`Lit Resin Ember Torch (+28 warmth).`}):u={ok:!1,action:n,message:`No Resin Ember Torch in pack — craft one from 1 Resin Wood + 2 Reed Fibre.`};else if(n===`deploy-beacon`){let e=Ie(M,a,l,o,A,j,ue(),r);u=e.outcome,e.camp&&(P={...e.camp.pos},k.sheltered=!0,k.hazards.sheltered=!0,G?.triggerActionCue(`shelter-warmth`))}else if(n===`repair-relay`)u=Le(M,a,A,j,ue()),u.ok&&G?.triggerActionCue(`visor-seal`);else return{ok:!1,action:n,message:`Unknown survival field action.`};return H=u.message,it(N,A,W),Ne(N,j,W),Y(),u},Se=e=>{if(p||!s)return;let t=e.detail;if(!$e(t))return;let n=$(t,`action`);if(n!==`forage`&&n!==`gather`&&n!==`salvage`&&n!==`deploy-beacon`&&n!==`repair-relay`&&n!==`light-torch`)return;let r=$(t,`label`);be(n,typeof r==`string`?r:void 0)},Ce=e=>{if(p||!s)return;let t=e.detail;if(!$e(t))return;let n=$(t,`rain`),r=$(t,`precip`),i=$(t,`snow`),a=$(t,`windMps`),o=typeof n==`number`&&Number.isFinite(n)?Math.max(0,Math.min(1,n)):typeof r==`number`&&Number.isFinite(r)?Math.max(0,Math.min(1,r)):null,c=typeof i==`number`&&Number.isFinite(i)?Math.max(0,Math.min(1,i)):0;o!==null&&(ie=Math.max(0,Math.min(1,o*.7+c))),typeof a==`number`&&Number.isFinite(a)&&(L=Math.max(0,Math.min(60,a)))},Oe=e=>{if(p||!s)return;let t=e.detail;if(!$e(t))return;let n=$(t,`action`),r=$(t,`recipeId`),i=$(t,`slotIndex`),a=$(t,`quantity`);if(n===`craft`&&typeof r==`string`&&r){let e=S(A,r,k.sheltered,!0);H=e.crafted?`Crafted ${e.outputCount??1}× ${e.outputItemId??r}.`:e.reason===`requires-shelter`?`Return to a Shelter Beacon camp to craft shelter recipes.`:`Missing ingredients or pack space to craft recipe.`}else if(n===`consume`&&typeof i==`number`){let e=T(A,i,!0);e.consumed&&ve(e.hydrationGain,e.nutritionGain,e.warmthGain)}else if(n===`drop-slot`&&typeof i==`number`)g(A,i,typeof a==`number`?a:1);else if(n===`clear-overflow`){let e=0;for(;A.weightKg>A.maxWeightKg&&A.slots.length>0&&e++<4096&&g(A,A.slots.length-1,1););}else return;M&&it(N,A,W),Y()},ke=()=>{p||Y()},Be=e=>{e.code===`KeyB`&&n&&(et(e,n)||(e.preventDefault(),l=!l,Y()))},Ve=()=>{if(!P||!M||!Number.isFinite(M.circumferenceM)||M.circumferenceM<=0)return!1;let t=e.readCurrentView?.(),n=t&&Ze(t.pos)?t.pos:F;if(!n)return!1;let r=De(n,P,M.circumferenceM),i=n.u-P.u,a=Math.hypot(r,i);return Number.isFinite(a)&&a<=Ye},He=e=>{if(p||!s||!e||V.has(e))return;V.add(e);let t=_e(e.detail);if(!t)return;R=t.active?t:null;let n=Ve()||R?.sheltered===!0;k.sheltered=n,k.hazards.sheltered=n,Y()},Ue=e=>{if(p||!s||!e||V.has(e))return;V.add(e);let t=xe(e.detail);t&&(z=t,Y())},We=e=>{if(p||!s||!e||V.has(e))return;V.add(e);let t=we(e.detail);if(!t)return;B=t;let n=I||t.shielded;n!==k.pressurized&&(k.pressurized=n,Q(()=>{G?.sync({airDensity:k.airDensity,pressurized:n,sheltered:k.sheltered,warmth:k.warmth,oxygen:k.air,exertion:0,chilled:k.hazards.chilled,hypoxic:k.hazards.hypoxia,active:s})})),Y()},Z={passive:!0};n?.addEventListener(E,ke),n?.addEventListener(h,ke),n?.addEventListener(_,ye),n?.addEventListener(f,Oe),n?.addEventListener(U,Se),n?.addEventListener(`arcward:weather`,Ce),n?.addEventListener(`arcward:weather-coupled`,Ce),n?.addEventListener(se,He,Z),n?.addEventListener(ce,Ue,Z),n?.addEventListener(le,We,Z),r&&r!==n&&(r.addEventListener(se,He,Z),r.addEventListener(ce,Ue,Z),r.addEventListener(le,We,Z)),r?.addEventListener(`keydown`,Be);let Ge=e.sim?.on?.(e=>{if(p||!s||!$e(e))return;let t=$(e,`telemetry`);if($(e,`type`)===`craft`&&$e(t)){let e=$(t,`mounted`)===!0&&$(t,`tier`)===`ship`;if(e!==I){I=e;let t=I||B?.shielded===!0;k.pressurized=t,G?.sync({airDensity:k.airDensity,pressurized:t,sheltered:k.sheltered,warmth:k.warmth,oxygen:k.air,exertion:0,chilled:k.hazards.chilled,hypoxic:k.hazards.hypoxia,active:s})}}}),Ke=e.onRingChange?.(e=>{!p&&e&&typeof e==`object`&&(M&&(it(N,A,W),Ne(N,j,W)),fe(e.spec),Q(()=>G?.onRingSwap(e.spec)),Y())}),qe=a>0?globalThis.setInterval(()=>{p||ge()},a):void 0;return ge(),u.event(`survival.boot`,{ringKey:N}),{get visible(){return l},setVisible(e){l=!!e,p||Y()},toggleVisible(){l=!l,p||Y()},performFieldAction:be,sampleNow:ge,getSnapshot:me,stop(){p||(p=!0,s=!1,l=!1,qe!==void 0&&Q(()=>globalThis.clearInterval(qe)),Q(Ge),Q(Ke),Q(()=>G?.stop()),Q(()=>de?.stop()),de=null,Q(()=>n?.removeEventListener(E,ke)),Q(()=>n?.removeEventListener(h,ke)),Q(()=>n?.removeEventListener(_,ye)),Q(()=>n?.removeEventListener(f,Oe)),Q(()=>n?.removeEventListener(U,Se)),Q(()=>n?.removeEventListener(`arcward:weather`,Ce)),Q(()=>n?.removeEventListener(`arcward:weather-coupled`,Ce)),Q(()=>n?.removeEventListener(se,He,Z)),Q(()=>n?.removeEventListener(ce,Ue,Z)),Q(()=>n?.removeEventListener(le,We,Z)),r&&r!==n&&(Q(()=>r.removeEventListener(se,He,Z)),Q(()=>r.removeEventListener(ce,Ue,Z)),Q(()=>r.removeEventListener(le,We,Z))),Q(()=>r?.removeEventListener(`keydown`,Be)),M&&(it(N,A,W),Ne(N,j,W)),Y(),Q(()=>u.event(`survival.stop`,{})))}}}export{ot as attachSurvivalBridge};