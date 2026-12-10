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
import{H as e,Kn as t,Q as n,Qt as r,W as i,Wn as a,it as o,rt as s,un as c}from"./frame-yield-Ci6ZZjFz.js";import{t as l}from"./capture-DuK-XBDx.js";import{t as u}from"./worker-capture-CqUWbpEu.js";import{E as d}from"./src-CBSex7a3.js";var f=`Alt+Shift+9`,p=`arcward:photo-studio`;function m(e,t=96){if(typeof e!=`string`)return``;let n=``;for(let t=0;t<e.length;t++){let r=e.charCodeAt(t);n+=r>=0&&r<=31||r>=127&&r<=159?` `:e[t]}let r=n.replace(/\s+/g,` `).trim();return r.length>t?r.slice(0,t).trimEnd():r}function h(e){if(typeof e!=`string`)return`https://arcward.app`;let t=e.trim();if(!t||t===`null`)return`https://arcward.app`;try{let e=new URL(t);return e.protocol!==`http:`&&e.protocol!==`https:`||e.origin===`null`?`https://arcward.app`:e.origin}catch{return`https://arcward.app`}}function g(e,n){if(!e||!Number.isFinite(n)||n<=0)return 0;let r=n/64,i=Number.isFinite(e.ts0)&&Number.isFinite(r)&&r>0?t(e.ts0,r)*64:0,a=Number.isFinite(i)?t(i,n):0,o=a+(Number.isFinite(e.s)?t(e.s,n):0),s=t(Number.isFinite(o)?o:a,n);return s===0?0:s}var _=[{id:`off`,label:`Off`},{id:`thirds`,label:`Rule of Thirds`},{id:`golden-spiral`,label:`Golden Spiral`},{id:`horizon-crosshair`,label:`Horizon Crosshair`}],v=[{id:`full`,label:`Full`,ratio:null,slug:`full`},{id:`16:9`,label:`16:9`,ratio:16/9,slug:`16x9`},{id:`21:9`,label:`21:9 Cinema`,ratio:21/9,slug:`21x9`},{id:`4:3`,label:`4:3 Classic`,ratio:4/3,slug:`4x3`},{id:`1:1`,label:`1:1 Square`,ratio:1,slug:`1x1`}],y=[{id:`golden-dawn`,label:`Dawn`,summary:`Low warm sunrise across valleys, valley mist and rimwalls`,dayFraction:.255},{id:`high-noon`,label:`High Noon`,summary:`Crisp zenith sun revealing coastal bathymetry and O’Neill sunbeams`,dayFraction:.5},{id:`amber-dusk`,label:`Golden Hour`,summary:`Long golden-hour shadows, sun-shafts and warm horizon haze`,dayFraction:.745},{id:`twilight`,label:`Twilight`,summary:`Deep blue-hour Belt of Venus, noctilucent clouds and shoreline lights`,dayFraction:.785},{id:`archlight-night`,label:`Archlight`,summary:`Starfield canopy illuminated by the overhead arch and bioluminescent shores`,dayFraction:.02}],b=[{x1:333.33,y1:0,x2:333.33,y2:1e3},{x1:666.67,y1:0,x2:666.67,y2:1e3},{x1:0,y1:333.33,x2:1e3,y2:333.33},{x1:0,y1:666.67,x2:1e3,y2:666.67}],x=`0 0 1618 1000`,S=[{x1:1e3,y1:0,x2:1e3,y2:1e3},{x1:1e3,y1:618,x2:1618,y2:618},{x1:1236,y1:618,x2:1236,y2:1e3},{x1:1e3,y1:764,x2:1236,y2:764},{x1:1146,y1:618,x2:1146,y2:764}],C=`M 0 1000 A 1000 1000 0 0 1 1000 0 A 618 618 0 0 1 1618 618 A 382 382 0 0 1 1236 1000 A 236 236 0 0 1 1000 764 A 146 146 0 0 1 1146 618 A 90 90 0 0 1 1236 708`,w=[{x1:60,y1:500,x2:416,y2:500},{x1:584,y1:500,x2:940,y2:500},{x1:500,y1:80,x2:500,y2:416},{x1:500,y1:584,x2:500,y2:920},{x1:250,y1:482,x2:250,y2:518},{x1:750,y1:482,x2:750,y2:518},{x1:478,y1:500,x2:522,y2:500},{x1:500,y1:478,x2:500,y2:522}];function T(e){if(typeof e!=`string`)return!1;let t=e.trim();return t===`/w`||t.startsWith(`/w/`)}function E(e,t,n){let r=Number.isFinite(e)&&e>0?e:1280,i=Number.isFinite(t)&&t>0?t:720,a=v.find(e=>e.id===n)?.ratio??null;if(a===null)return{sx:0,sy:0,sw:r,sh:i,barTopPx:0,barBottomPx:0,barLeftPx:0,barRightPx:0,ratio:r/i};let o=r/i;if(Math.abs(o-a)<1e-4)return{sx:0,sy:0,sw:r,sh:i,barTopPx:0,barBottomPx:0,barLeftPx:0,barRightPx:0,ratio:a};if(o>a){let e=Math.max(1,Math.round(i*a)),t=Math.max(0,r-e),n=Math.floor(t/2);return{sx:n,sy:0,sw:e,sh:i,barTopPx:0,barBottomPx:0,barLeftPx:n,barRightPx:t-n,ratio:a}}let s=Math.max(1,Math.round(r/a)),c=Math.max(0,i-s),l=Math.floor(c/2);return{sx:0,sy:l,sw:r,sh:s,barTopPx:l,barBottomPx:c-l,barLeftPx:0,barRightPx:0,ratio:a}}var D={"ring-v1":`Ring Continents`,"archipelago-v1":`Archipelago`,"canyon-rift-v1":`Canyon Rift`,"alpine-fjord-v1":`Alpine Fjord`,"terraced-garden-v1":`Terraced Garden`,"volcanic-caldera-v1":`Volcanic Caldera`,"coral-atoll-v1":`Coral Atoll`,"desert-dunes-v1":`Desert Dunes`,"glacial-icecap-v1":`Glacial Icecap`,"fist-of-god-v1":`Fist of God`,"karst-towers-v1":`Karst Towers`,"braided-delta-v1":`Braided Delta`,"mesa-buttes-v1":`Mesa Buttes`,"basalt-columns-v1":`Basalt Columns`,"salt-flats-v1":`Mirror Salt Flats`,"cloud-forest-v1":`Cloud Forest`,"badlands-hoodoos-v1":`Painted Badlands & Hoodoos`,"glacial-lagoons-v1":`Iceberg Glacial Lagoons`,"oneill-habitat-v1":`O'Neill Habitat`,"oneill-banded-v1":`O'Neill Banded 3+3`,"oneill-valley-v1":`O'Neill Valley`,"rama-sea-v1":`Rama Sea`},O=[`N`,`NE`,`E`,`SE`,`S`,`SW`,`W`,`NW`];function k(e){let n=Math.round(t((typeof e==`number`&&Number.isFinite(e)?e:0)*180/Math.PI,360))%360,r=O[Math.round(n/45)%8]??`N`;return{bearingDeg:n,bearingLabel:`${String(n).padStart(3,`0`)}° ${r}`}}function A(e){if(e?.ends!==`caps`)return 0;let t=e.bands;if(typeof t==`number`&&Number.isFinite(t)){let e=Math.floor(t);return e<2?0:Math.min(12,e%2==0?e/2:e)}return(typeof e.generator==`string`?e.generator.trim().toLowerCase():``)===`oneill-banded-v1`?3:0}function j(e){if(e?.ends!==`caps`)return`Ringworld`;let t=(e.generator??``).trim().toLowerCase(),n=Number.isFinite(e.radiusM)?e.radiusM:0,r=Number.isFinite(e.circumferenceM)?e.circumferenceM:0;return A(e)===0&&(t===`rama-sea-v1`||n>=6e3||r>=38e3)?`Rama`:`Island Three`}function M(e,t){if(e?.ends!==`caps`)return null;let n=A(e);if(n===0)return`Continuous Land`;let r=n*2,i=Number.isFinite(e.circumferenceM)&&e.circumferenceM>0?e.circumferenceM:1,a=g(t,i),o=Number.isFinite(a)&&a>=0&&a<i?a/i:0,s=Math.floor(o*r)%r,c=Math.floor(s/2)+1;return s%2==0?`Land Strip ${c}/${n}`:`Window Strip ${c}/${n}`}function N(e){let t=m(e,64).toLowerCase();if(!t)return`Ring Continents`;if(Object.hasOwn(D,t)){let e=D[t];if(typeof e==`string`)return e}try{let e=d().find(e=>e.id.toLowerCase()===t);if(e?.label&&e.label.trim().length>0)return e.label.trim()}catch{}return t.replace(/-v\d+$/,``).split(/[-_\s]+/).filter(Boolean).map(e=>e===`oneill`?`O'Neill`:e.charAt(0).toUpperCase()+e.slice(1)).join(` `)}function P(e,t){if(e?.ends!==`caps`)return null;let n=Number.isFinite(e.radiusM)&&e.radiusM>0?e.radiusM:0;return n<=0?null:`${((Number.isFinite(e.gravityG)&&e.gravityG>0?e.gravityG:1)*Math.max(0,1-(Number.isFinite(t)?Math.max(0,t):0)/n)).toFixed(2)} g`}function F(e){let t=((typeof e==`number`&&Number.isFinite(e)?e:.5)%1+1)%1,n=Math.floor(t*24*60+.5)%1440;return`${String(Math.floor(n/60)).padStart(2,`0`)}:${String(n%60).padStart(2,`0`)} LT`}function I(e){let t=m(e,96);return t?t.split(/[-_\s]+/).filter(Boolean).map(e=>e.charAt(0).toUpperCase()+e.slice(1)).join(` `):`Arcward Ring`}function L(e){return e.toLowerCase().replace(/[^a-z0-9]+/g,`-`).replace(/^-+|-+$/g,``)||`arcward`}function R(e){if(!e)return`Open Ringworld`;if(e.ends===`caps`){let t=A(e);return t>0?`O'Neill Cylinder · ${t}+${t} Windows`:`O'Neill Cylinder · Continuous`}return`Open Ringworld`}function z(e){if(typeof e!=`number`||!Number.isFinite(e))return`0 m AGL`;let t=Math.round(e);return Math.abs(t)>=1e3?`${(t/1e3).toFixed(2)} km AGL`:`${t} m AGL`}function ee(e,t,n,r=[]){let i=m(e?.address?.ring??e?.spec?.name,64)||`arcward`,o=I(e?.address?.ring??e?.spec?.name),c=R(e?.spec),l=j(e?.spec),u=m(e?.spec?.generator??e?.address?.gen,64)||`ring-v1`,d=N(u),f=0,p=0,h=0,_=0,y,b=n;try{let t=e?.readLiveView?.(),r=e?.readCurrentView?.(),i=t?.pos??r?.pos,o=t?.look??r?.look;if(Array.isArray(o)&&typeof o[0]==`number`&&Number.isFinite(o[0])&&(_=o[0]),i){y=i,typeof i.h==`number`&&Number.isFinite(i.h)&&(f=i.h),typeof i.u==`number`&&Number.isFinite(i.u)&&(h=i.u);let t=a({ts0:Number.isFinite(i.ts0)?i.ts0:0,s:Number.isFinite(i.s)?i.s:0,u:h,h:f});Number.isFinite(t)?p=t:e?.spec&&Number.isFinite(e.spec.circumferenceM)&&e.spec.circumferenceM>0&&(p=g(i,e.spec.circumferenceM))}if(e?.spec&&i&&typeof r?.timeS==`number`&&Number.isFinite(r.timeS)&&(n===void 0||r.timeS!==0)){let t=s(e.spec,i,r.timeS);Number.isFinite(t)&&(b=t)}}catch{}let x=M(e?.spec,y),S=x===null?null:x.startsWith(`Window`)?`window`:x===`Continuous Land`?`continuous`:`land`,C=r.map(e=>m(e,64)).filter((e,t,n)=>e.length>0&&n.indexOf(e)===t),w=z(f),{bearingDeg:T,bearingLabel:E}=k(_),D=P(e?.spec,f),O=F(b),ee=D?`${w} · ${D}`:w,B=`${x&&A(e?.spec)>0?`${c} · ${x}`:c} · ${d} · ${ee} · ${O}${C.length>0?` · ${C.join(` · `)}`:``}`,V=v.find(e=>e.id===t)?.slug??`full`,te=`arcward-${L(o)}-${V}.png`;return{worldName:o,ringKey:i,habitatPreset:c,habitatClass:l,generatorId:u,generatorLabel:d,stripLabel:x,stripKind:S,contextBadges:C,altitudeLabel:w,bearingDeg:T,bearingLabel:E,gravityLabel:D,localTimeLabel:O,posS:p,posU:h,captionLine:B,filename:te}}function B(e){let{stamp:t,aspect:n,lighting:r,deepLinkUrl:i}=e,a=v.find(e=>e.id===n)?.label??n,o=r?y.find(e=>e.id===r)?.label??r:`Live Solar`,s=t.stripLabel?` · ${t.stripLabel}`:``,c=t.gravityLabel?` · ${t.gravityLabel}`:``,l=[`Arcward Shot Card — ${t.worldName} (${t.ringKey})`,`World: ${t.generatorId} (${t.generatorLabel}) · ${t.habitatClass}${s}`,`Pose: s=${Math.round(t.posS)} m, u=${Math.round(t.posU)} m · ${t.altitudeLabel}${c} · Hdg ${t.bearingLabel} · ${t.localTimeLabel}`,`Frame: ${a} · Lighting: ${o}`];return t.contextBadges.length>0&&l.push(`Context: ${t.contextBadges.join(` · `)}`),l.push(`Link: ${i}`),l.join(`
`)}function V(e){let t=E(e.sourceWidth,e.sourceHeight,e.aspect),n=e.doc.createElement(`canvas`);n.width=Math.max(1,Math.round(t.sw)),n.height=Math.max(1,Math.round(t.sh));let r=n.getContext(`2d`);if(!r)return n;if(r.drawImage(e.source,t.sx,t.sy,t.sw,t.sh,0,0,n.width,n.height),e.stampEnabled){let t=Math.max(.75,Math.min(2.2,Math.min(n.width,n.height)/720)),i=Math.round(20*t),a=Math.round(14*t),o=Math.round(10*t),s=Math.round(18*t),c=Math.round(12*t),l=Math.round(4*t),u=e.stamp.worldName,d=e.stamp.captionLine||`${e.stamp.habitatPreset} · ${e.stamp.altitudeLabel}`,f=e.stamp.bearingLabel?`${d} · Hdg ${e.stamp.bearingLabel}`:d;r.save(),r.font=`600 ${s}px system-ui, -apple-system, sans-serif`;let p=r.measureText(u).width;r.font=`500 ${c}px system-ui, -apple-system, sans-serif`;let m=r.measureText(f).width,h=Math.min(n.width-i*2,Math.ceil(Math.max(p,m)+a*2)),g=Math.ceil(s+c+l+o*2),_=i,v=Math.max(i,n.height-i-g);r.fillStyle=`rgba(10, 16, 24, 0.86)`,r.fillRect(_,v,h,g),r.strokeStyle=`rgba(180, 224, 255, 0.45)`,r.lineWidth=Math.max(1,Math.round(t)),r.strokeRect(_+.5,v+.5,Math.max(1,h-1),Math.max(1,g-1)),r.textBaseline=`top`,r.fillStyle=`#edf6ff`,r.font=`600 ${s}px system-ui, -apple-system, sans-serif`,r.fillText(u,_+a,v+o),r.fillStyle=`#c4dcf2`,r.font=`500 ${c}px system-ui, -apple-system, sans-serif`,r.fillText(f,_+a,v+o+s+l),r.restore()}return n}function te(t,n){if(!t||!n||t.defaultPrevented||t.repeat||t.isComposing||t.keyCode===229||!t.altKey||!t.shiftKey||t.ctrlKey||t.metaKey||t.code!==`Digit9`)return!0;let r=typeof t.composedPath==`function`?t.composedPath()[0]??t.target:t.target;if(i(r)||i(n.activeElement)||e(n))return!0;try{if(n.documentElement?.classList?.contains(`aw-clean`))return!0}catch{}try{if(n.body?.classList?.contains(`aw-clean`))return!0}catch{}if(typeof n.querySelector==`function`)try{if(n.querySelector(`[aria-modal="true"]:not([hidden])`)!=null||n.querySelector(`.aw-ui.aw-clean`)!=null)return!0}catch{}return!1}var H=[`arcward:building-enclosure`,`arcward:fauna-call`,`arcward:craft-flight-envelope`],U=3e4;function W(e){return!e||typeof e!=`object`||Array.isArray(e)?null:e}function G(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function K(e,t){let n=G(e,t);return typeof n==`boolean`?n:null}function q(e,t){let n=G(e,t);return typeof n==`number`&&Number.isFinite(n)?n:null}function ne(e,t=64){if(typeof e!=`string`)return null;let n=``;for(let t=0;t<e.length;t++){let r=e.charCodeAt(t);n+=r>=0&&r<=31||r>=127&&r<=159?` `:e[t]}let r=n.replace(/\s+/g,` `).trim();return r.length===0?null:r.length>t?r.slice(0,t).trimEnd():r}function J(e,t,n=64){return ne(G(e,t),n)}function Y(e){return e.replace(/[-_]+/g,` `).replace(/\s+/g,` `).trim().split(` `).filter(Boolean).map(e=>e.charAt(0).toUpperCase()+e.slice(1)).join(` `)}function re(e,t,n){let r=W(t);if(!r)return null;let i=Number.isFinite(n)?n:0;if(e===`arcward:building-enclosure`){let e=K(r,`enclosed`),t=q(r,`enclosureFactor`)??q(r,`enclosure`)??(e===null?null:+!!e),n=(q(r,`hearthWarmth`)??0)>=.25||K(r,`hearthActive`)===!0;return t===null&&!n&&e===null?null:!(e===!0||(t??0)>=.4)&&!n?{action:`clear`,kind:`shelter`}:{action:`set`,tag:{kind:`shelter`,badge:n?`Hearth Shelter`:`Sheltered`,receivedAtMs:i,expiresAtMs:null}}}if(e===`arcward:fauna-call`){let e=J(r,`speciesName`)??J(r,`species`)??J(r,`speciesId`)??J(r,`label`),t=J(r,`callKind`)??J(r,`vocalisation`);return!e&&!t?null:{action:`set`,tag:{kind:`fauna`,badge:`Fauna: ${e?Y(e):`Wildlife`}`,receivedAtMs:i,expiresAtMs:i+U}}}if(e===`arcward:craft-flight-envelope`){let e=(J(r,`regime`)??``).toLowerCase(),t=q(r,`rcsAuthority`)??0,n=K(r,`orbitalHandoffReady`)===!0,a=K(r,`overOptionBWindow`)===!0,o=K(r,`ceilingExceeded`)===!0,s=null;if(n||e===`orbital-handoff`||e===`orbital`)s=`Orbital Handoff`;else if(o)s=`Axis Ceiling`;else if(a)s=`Over Glass Bay`;else if(e===`exosphere-rcs`||e===`rcs`||t>=.5)s=`RCS Exosphere`;else if(e===`oneill-axial-lowg`)s=`Axial Low-G`;else if(e===`stratosphere-blend`||e===`aero-rcs-blend`||e===`blend`)s=`Aero/RCS Blend`;else if(e===`surface-aero`||e===`aero`||e===`aero-lift`||e===`normal`)return{action:`clear`,kind:`flight`};else return null;return{action:`set`,tag:{kind:`flight`,badge:s,receivedAtMs:i,expiresAtMs:null}}}return null}function ie(e,t){let n=Number.isFinite(t)?t:0;return e.filter(e=>e.expiresAtMs===null||n<e.expiresAtMs)}var X={shelter:0,fauna:1,flight:2};function ae(e,t,n){let r=t.action===`set`?t.tag.kind:t.kind,i=ie(e,n).filter(e=>e.kind!==r);return t.action===`set`&&i.push(t.tag),i.sort((e,t)=>(Object.hasOwn(X,e.kind)?X[e.kind]:99)-(Object.hasOwn(X,t.kind)?X[t.kind]:99)),i}function oe(e,t){let n=A(e);if(n<=0)return null;let r=M(e,t);if(!r)return null;let i=r.startsWith(`Window`)?`window`:`land`,a=`${n}L+${n}W`;return{kind:i,label:i===`window`?`Glass Bay (${a})`:`Land Strip (${a})`,stripLabel:r}}function se(e){return e.map(e=>e.badge)}var ce=`aw-photo-studio-style`,le=`aw-photo-studio-toolbar`,ue=`http://www.w3.org/2000/svg`,de=2600,fe=new WeakMap,pe=`
.aw-ps-stage {
  position: fixed;
  inset: 0;
  z-index: 38;
  pointer-events: none;
  overflow: hidden;
}
.aw-ps-stage[hidden] {
  display: none;
}
.aw-ps-bar {
  position: absolute;
  background: rgba(6, 10, 16, 0.78);
  pointer-events: none;
}
.aw-ps-bar--top {
  top: 0;
  left: 0;
  right: 0;
  height: 0;
}
.aw-ps-bar--bottom {
  bottom: 0;
  left: 0;
  right: 0;
  height: 0;
}
.aw-ps-bar--left {
  top: 0;
  bottom: 0;
  left: 0;
  width: 0;
}
.aw-ps-bar--right {
  top: 0;
  bottom: 0;
  right: 0;
  width: 0;
}
.aw-ps-guide-frame {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}
.aw-ps-guide-svg {
  display: block;
  width: 100%;
  height: 100%;
  pointer-events: none;
}
.aw-ps-guide-svg[hidden] {
  display: none;
}
.aw-ps-dock {
  box-sizing: border-box;
  position: fixed;
  bottom: 14px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 42;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  font: 500 12px/1.35 system-ui, -apple-system, sans-serif;
  color: #edf6ff;
  pointer-events: auto;
}
.aw-ps-trigger {
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: 999px;
  border: 1px solid rgba(180, 224, 255, 0.42);
  background: rgba(10, 16, 24, 0.9);
  color: #edf6ff;
  font: inherit;
  font-weight: 600;
  cursor: pointer;
  backdrop-filter: blur(8px);
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.34);
}
.aw-ps-trigger:hover,
.aw-ps-trigger:focus-visible {
  background: rgba(24, 38, 56, 0.96);
  outline: 2px solid #8cd2ff;
  outline-offset: 2px;
}
.aw-ps-panel {
  box-sizing: border-box;
  width: min(520px, calc(100vw - 24px));
  max-height: min(62dvh, calc(100dvh - 160px));
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 12px;
  border-radius: 14px;
  border: 1px solid rgba(180, 224, 255, 0.34);
  background: rgba(10, 16, 24, 0.94);
  backdrop-filter: blur(12px);
  box-shadow: 0 14px 32px rgba(0, 0, 0, 0.5);
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.aw-ps-panel[hidden] {
  display: none;
}
.aw-ps-stamp-preview {
  padding: 5px 9px;
  border-radius: 8px;
  border: 1px solid rgba(180, 224, 255, 0.24);
  background: #121d2b;
  color: #d8e6f5;
  font-size: 11px;
  line-height: 1.35;
  overflow-wrap: anywhere;
}
.aw-ps-context-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
.aw-ps-context-bar[hidden] {
  display: none;
}
.aw-ps-context-tag {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid rgba(148, 210, 255, 0.36);
  background: #142233;
  color: #e6f4ff;
  font-size: 10.5px;
  font-weight: 600;
  line-height: 1.3;
}
.aw-ps-context-tag[hidden] {
  display: none;
}
.aw-ps-context-tag[data-ps-strip-badge="land"] {
  border-color: rgba(63, 212, 144, 0.55);
  background: #0d2b22;
  color: #c8f9e4;
}
.aw-ps-context-tag[data-ps-strip-badge="window"] {
  border-color: rgba(92, 225, 255, 0.55);
  background: #0b2638;
  color: #d4f4ff;
}
.aw-ps-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.aw-ps-title {
  margin: 0;
  font-size: 13px;
  font-weight: 700;
  color: #edf6ff;
}
.aw-ps-close {
  appearance: none;
  padding: 3px 9px;
  border-radius: 8px;
  border: 1px solid rgba(180, 224, 255, 0.32);
  background: rgba(24, 36, 52, 0.84);
  color: #edf6ff;
  font: inherit;
  cursor: pointer;
}
.aw-ps-close:hover,
.aw-ps-close:focus-visible {
  background: rgba(40, 62, 88, 0.95);
  outline: 2px solid #8cd2ff;
  outline-offset: 1px;
}
.aw-ps-group {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.aw-ps-label {
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #9fd0ff;
}
.aw-ps-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.aw-ps-btn {
  appearance: none;
  padding: 5px 10px;
  border-radius: 8px;
  border: 1px solid rgba(180, 224, 255, 0.28);
  background: rgba(24, 36, 52, 0.8);
  color: #edf6ff;
  font: inherit;
  cursor: pointer;
}
.aw-ps-btn:hover:not(:disabled),
.aw-ps-btn:focus-visible {
  background: rgba(38, 60, 86, 0.96);
  border-color: #8cd2ff;
  outline: 2px solid #8cd2ff;
  outline-offset: 1px;
}
.aw-ps-btn[aria-pressed="true"] {
  border-color: #7be0c3;
  background: #7be0c3;
  color: #071620;
  font-weight: 700;
}
.aw-ps-btn:disabled {
  opacity: 0.52;
  cursor: not-allowed;
}
.aw-ps-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-top: 2px;
}
.aw-ps-switch {
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  border-radius: 8px;
  border: 1px solid rgba(180, 224, 255, 0.28);
  background: rgba(24, 36, 52, 0.84);
  color: #edf6ff;
  font: inherit;
  cursor: pointer;
}
.aw-ps-switch:hover,
.aw-ps-switch:focus-visible {
  border-color: #8cd2ff;
  outline: 2px solid #8cd2ff;
  outline-offset: 1px;
}
.aw-ps-badge {
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 700;
  background: #1c2a3a;
  color: #d8e6f5;
}
.aw-ps-switch[aria-checked="true"] .aw-ps-badge {
  background: #7be0c3;
  color: #071620;
}
.aw-ps-primary {
  appearance: none;
  padding: 7px 14px;
  border-radius: 9px;
  border: 1px solid #7be0c3;
  background: #7be0c3;
  color: #071620;
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}
.aw-ps-primary:hover,
.aw-ps-primary:focus-visible {
  background: #9ef0d8;
  outline: 2px solid #edf6ff;
  outline-offset: 2px;
}
.aw-ps-secondary {
  appearance: none;
  padding: 7px 12px;
  border-radius: 9px;
  border: 1px solid #38bdf8;
  background: #075985;
  color: #f8fafc;
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}
.aw-ps-secondary:hover,
.aw-ps-secondary:focus-visible {
  background: #0369a1;
  outline: 2px solid #8cd2ff;
  outline-offset: 2px;
}
.aw-ps-note,
.aw-ps-status {
  font-size: 11px;
  color: #c4dcf2;
  overflow-wrap: anywhere;
}
@media (max-width: 600px) {
  .aw-ps-panel {
    width: calc(100dvw - 16px);
    max-width: calc(100dvw - 16px);
    padding: 10px;
  }
  .aw-ps-trigger,
  .aw-ps-btn,
  .aw-ps-close,
  .aw-ps-switch,
  .aw-ps-primary,
  .aw-ps-secondary {
    min-height: 36px;
  }
}
:where(body:has(.aw-p-audio-captions:not([hidden]):not(:empty))) .aw-ps-dock {
  bottom: 64px;
}
:where(body:has(.aw-toast.aw-show)) .aw-ps-dock {
  bottom: 68px;
}
:where(body:has(.aw-p-audio-captions:not([hidden]):not(:empty)):has(.aw-toast.aw-show)) .aw-ps-dock {
  bottom: 112px;
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) .aw-ps-dock {
  bottom: 116px;
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden]))) .aw-ps-dock {
  bottom: 152px;
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) .aw-ps-dock {
  bottom: 162px;
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) .aw-ps-dock {
  bottom: 198px;
}
:where(body:has(.aw-oneill-pill:not([hidden]), .aw-first-light:not([hidden]))) .aw-ps-panel {
  max-height: min(58dvh, calc(100dvh - 220px));
}
:where(body:has(.aw-p-audio-captions:not([hidden]):not(:empty), .aw-toast.aw-show)) .aw-ps-panel {
  max-height: min(56dvh, calc(100dvh - 260px));
}
:where(body:has(.aw-oneill-pill:not([hidden]), .aw-first-light:not([hidden])):has(.aw-p-audio-captions:not([hidden]):not(:empty), .aw-toast.aw-show)) .aw-ps-panel {
  max-height: min(50dvh, calc(100dvh - 360px));
}
html.aw-clean .aw-ps-dock,
body.aw-clean .aw-ps-dock,
body:has(.aw-ui.aw-clean) .aw-ps-dock,
.aw-clean .aw-ps-dock,
html.aw-clean .aw-ps-stage,
body.aw-clean .aw-ps-stage,
body:has(.aw-ui.aw-clean) .aw-ps-stage,
.aw-clean .aw-ps-stage {
  display: none;
}
@media (forced-colors: active) {
  .aw-ps-panel,
  .aw-ps-stamp-preview,
  .aw-ps-badge,
  .aw-ps-context-tag,
  .aw-ps-context-tag[data-ps-strip-badge="land"],
  .aw-ps-context-tag[data-ps-strip-badge="window"] {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border: 1px solid CanvasText;
  }
  .aw-ps-title,
  .aw-ps-label,
  .aw-ps-note,
  .aw-ps-status {
    color: inherit;
  }
  .aw-ps-trigger,
  .aw-ps-trigger:hover:not(:disabled),
  .aw-ps-btn,
  .aw-ps-btn:hover:not(:disabled),
  .aw-ps-switch,
  .aw-ps-switch:hover:not(:disabled),
  .aw-ps-secondary,
  .aw-ps-secondary:hover:not(:disabled),
  .aw-ps-close,
  .aw-ps-close:hover:not(:disabled) {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border: 1px solid ButtonText;
  }
  .aw-ps-trigger:hover:not(:disabled),
  .aw-ps-btn:hover:not(:disabled),
  .aw-ps-switch:hover:not(:disabled),
  .aw-ps-secondary:hover:not(:disabled),
  .aw-ps-close:hover:not(:disabled) {
    border-color: Highlight;
  }
  .aw-ps-trigger:disabled,
  .aw-ps-trigger:disabled:hover,
  .aw-ps-btn:disabled,
  .aw-ps-btn:disabled:hover,
  .aw-ps-switch:disabled,
  .aw-ps-switch:disabled:hover,
  .aw-ps-primary:disabled,
  .aw-ps-primary:disabled:hover,
  .aw-ps-secondary:disabled,
  .aw-ps-secondary:disabled:hover,
  .aw-ps-close:disabled,
  .aw-ps-close:disabled:hover {
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-ps-btn[aria-pressed="true"],
  .aw-ps-btn[aria-pressed="true"]:hover:not(:disabled),
  .aw-ps-btn[aria-pressed="true"]:focus-visible,
  .aw-ps-switch[aria-checked="true"] .aw-ps-badge,
  .aw-ps-primary,
  .aw-ps-primary:hover:not(:disabled),
  .aw-ps-primary:focus-visible {
    forced-color-adjust: auto;
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
  .aw-ps-trigger:focus-visible,
  .aw-ps-btn:focus-visible,
  .aw-ps-switch:focus-visible,
  .aw-ps-primary:focus-visible,
  .aw-ps-secondary:focus-visible,
  .aw-ps-close:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .aw-ps-trigger,
  .aw-ps-btn,
  .aw-ps-switch,
  .aw-ps-primary,
  .aw-ps-secondary,
  .aw-ps-close {
    transition: none;
  }
}
`;function Z(e){if(typeof e==`function`)try{e()}catch{}}function me(e){if(!e||typeof e!=`object`)return!1;let t=e;if(typeof t.getAttribute!=`function`)return!1;try{let e=t.getAttribute(`role`);return e===`textbox`||e===`searchbox`||e===`combobox`}catch{return!1}}function he(e){try{return i(e)||me(e)}catch{return!1}}function ge(e,t){if(he(e.target))return!0;if(typeof e.composedPath==`function`)try{let t=e.composedPath();for(let e=0;e<t.length;e++)if(he(t[e]))return!0}catch{}if(t)try{if(he(t.activeElement))return!0}catch{}return!1}function _e(t){if(!t)return!1;if(e(t))return!0;if(typeof t.querySelector!=`function`)return!1;try{return t.querySelector(`dialog[open], [aria-modal="true"]:not([hidden])`)!=null}catch{return!1}}function ve(e){if(!e)return!1;try{if(e.documentElement?.classList?.contains(`aw-clean`))return!0}catch{}try{if(e.body?.classList?.contains(`aw-clean`))return!0}catch{}if(typeof e.querySelector==`function`)try{if(e.querySelector(`.aw-ui.aw-clean`)!=null)return!0}catch{}return!1}function ye(e,t){return!(!e||!t||e.code!==`Escape`||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||e.altKey||e.shiftKey||e.ctrlKey||e.metaKey||ge(e,t)||_e(t)||ve(t))}function be(e){if(!e?.head||typeof e.createElement!=`function`)return()=>{};let t=!1;try{let n=fe.get(e)??0;if(fe.set(e,n+1),t=!0,!(typeof e.getElementById==`function`&&e.getElementById(ce))){let t=e.createElement(`style`);t.id=ce,t.textContent=pe,e.head.appendChild(t)}}catch{}return()=>{if(t){t=!1;try{let t=Math.max(0,(fe.get(e)??1)-1);t===0?(fe.delete(e),(typeof e.getElementById==`function`?e.getElementById(ce):null)?.remove?.()):fe.set(e,t)}catch{}}}}function Q(e,t,n){let r=typeof e.createElementNS==`function`?e.createElementNS(ue,t):e.createElement(t);for(let[e,t]of Object.entries(n))r.setAttribute(e,String(t));return r}function $(e,t){t?(e.removeAttribute(`hidden`),e.removeAttribute(`display`)):(e.setAttribute(`hidden`,``),e.setAttribute(`display`,`none`))}function xe(e){let t=Q(e,`svg`,{class:`aw-ps-guide-svg`,viewBox:`0 0 1000 1000`,preserveAspectRatio:`none`,"aria-hidden":`true`,"data-guide-svg":`thirds`});for(let n of b)t.appendChild(Q(e,`line`,{x1:n.x1,y1:n.y1,x2:n.x2,y2:n.y2,stroke:`rgba(237, 246, 255, 0.58)`,"stroke-width":2,"vector-effect":`non-scaling-stroke`}));return $(t,!1),t}function Se(e){let t=Q(e,`svg`,{class:`aw-ps-guide-svg`,viewBox:x,preserveAspectRatio:`none`,"aria-hidden":`true`,"data-guide-svg":`golden-spiral`});for(let n of S)t.appendChild(Q(e,`line`,{x1:n.x1,y1:n.y1,x2:n.x2,y2:n.y2,stroke:`rgba(237, 246, 255, 0.34)`,"stroke-width":1.5,"vector-effect":`non-scaling-stroke`}));return t.appendChild(Q(e,`path`,{d:C,fill:`none`,stroke:`rgba(123, 224, 195, 0.85)`,"stroke-width":2.5,"vector-effect":`non-scaling-stroke`})),$(t,!1),t}function Ce(e){let t=Q(e,`svg`,{class:`aw-ps-guide-svg`,viewBox:`0 0 1000 1000`,preserveAspectRatio:`xMidYMid meet`,"aria-hidden":`true`,"data-guide-svg":`horizon-crosshair`});for(let n of w)t.appendChild(Q(e,`line`,{x1:n.x1,y1:n.y1,x2:n.x2,y2:n.y2,stroke:`rgba(237, 246, 255, 0.62)`,"stroke-width":1.8,"vector-effect":`non-scaling-stroke`}));return t.appendChild(Q(e,`circle`,{cx:500,cy:500,r:72,fill:`none`,stroke:`rgba(123, 224, 195, 0.82)`,"stroke-width":2,"vector-effect":`non-scaling-stroke`})),$(t,!1),t}function we(e,t,n){typeof t.toBlob==`function`&&typeof URL?.createObjectURL==`function`&&t.toBlob(t=>{if(!t)return;let r=URL.createObjectURL(t);try{let t=e.createElement(`a`);t.href=r,t.download=n,t.click()}finally{setTimeout(()=>Z(()=>URL.revokeObjectURL(r)),1500)}},`image/png`)}function Te(e,t,n){if(!e?.body||typeof e.createElement!=`function`)return null;try{let r=be(e),i=[],a=e.createElement(`div`);a.className=`aw-ps-stage`,a.dataset.overlay=`photo-studio`,a.hidden=!0;let o=e.createElement(`div`);o.className=`aw-ps-bar aw-ps-bar--top`;let s=e.createElement(`div`);s.className=`aw-ps-bar aw-ps-bar--bottom`;let c=e.createElement(`div`);c.className=`aw-ps-bar aw-ps-bar--left`;let l=e.createElement(`div`);l.className=`aw-ps-bar aw-ps-bar--right`;let u=e.createElement(`div`);u.className=`aw-ps-guide-frame`;let d=xe(e),p=Se(e),m=Ce(e);u.appendChild(d),u.appendChild(p),u.appendChild(m),a.appendChild(o),a.appendChild(s),a.appendChild(c),a.appendChild(l),a.appendChild(u);let h=e.createElement(`div`);h.className=`aw-ps-dock`,h.dataset.panel=`photo-studio`;let g=e.createElement(`div`);g.id=le,g.className=`aw-ps-panel`,g.setAttribute(`role`,`region`),g.setAttribute(`aria-label`,`Photo Studio`),g.hidden=!0;let b=e.createElement(`div`);b.className=`aw-ps-head`;let x=e.createElement(`h3`);x.className=`aw-ps-title`,x.textContent=`Photo Studio & Postcard Capture`;let S=e.createElement(`button`);S.type=`button`,S.className=`aw-ps-close`,S.setAttribute(`aria-label`,`Close Photo Studio`),S.textContent=`Close`,S.addEventListener(`click`,n.onClose),i.push(()=>S.removeEventListener(`click`,n.onClose)),b.appendChild(x),b.appendChild(S),g.appendChild(b);let C=e.createElement(`div`);C.className=`aw-ps-stamp-preview`,C.dataset.psStampPreview=`true`,C.textContent=`Open Ringworld · Ring Continents · 0 m AGL · Hdg 000° N`,g.appendChild(C);let w=e.createElement(`div`);w.className=`aw-ps-context-bar`,w.dataset.psContextBar=`true`,w.hidden=!0;let T=e.createElement(`span`);T.className=`aw-ps-context-tag`,T.hidden=!0;let E=e.createElement(`span`);E.className=`aw-ps-context-tag`,E.dataset.psContextChip=`shelter`,E.hidden=!0;let D=e.createElement(`span`);D.className=`aw-ps-context-tag`,D.dataset.psContextChip=`fauna`,D.hidden=!0;let O=e.createElement(`span`);O.className=`aw-ps-context-tag`,O.dataset.psContextChip=`flight`,O.hidden=!0,w.appendChild(T),w.appendChild(E),w.appendChild(D),w.appendChild(O),g.appendChild(w);let k=e.createElement(`div`);k.className=`aw-ps-group`;let A=e.createElement(`span`);A.className=`aw-ps-label`,A.textContent=`Composition Guide (excluded from PNG)`;let j=e.createElement(`div`);j.className=`aw-ps-row`,j.setAttribute(`role`,`group`),j.setAttribute(`aria-label`,`Composition guide`);let M=new Map;for(let t of _){let r=e.createElement(`button`);r.type=`button`,r.className=`aw-ps-btn`,r.dataset.guide=t.id,r.setAttribute(`aria-pressed`,t.id===`off`?`true`:`false`),r.textContent=t.label;let a=()=>n.onGuide(t.id);r.addEventListener(`click`,a),i.push(()=>r.removeEventListener(`click`,a)),M.set(t.id,r),j.appendChild(r)}k.appendChild(A),k.appendChild(j),g.appendChild(k);let N=e.createElement(`div`);N.className=`aw-ps-group`;let P=e.createElement(`span`);P.className=`aw-ps-label`,P.textContent=`Aspect & Letterbox Frame`;let F=e.createElement(`div`);F.className=`aw-ps-row`,F.setAttribute(`role`,`group`),F.setAttribute(`aria-label`,`Aspect and letterbox frame`);let I=new Map;for(let t of v){let r=e.createElement(`button`);r.type=`button`,r.className=`aw-ps-btn`,r.dataset.aspect=t.id,r.setAttribute(`aria-pressed`,t.id===`full`?`true`:`false`),r.textContent=t.label;let a=()=>n.onAspect(t.id);r.addEventListener(`click`,a),i.push(()=>r.removeEventListener(`click`,a)),I.set(t.id,r),F.appendChild(r)}N.appendChild(P),N.appendChild(F),g.appendChild(N);let L=e.createElement(`div`);L.className=`aw-ps-group`;let R=e.createElement(`span`);R.className=`aw-ps-label`,R.textContent=`Quick Lighting (Solo /r/ Only)`;let z=e.createElement(`div`);z.className=`aw-ps-row`,z.setAttribute(`role`,`group`),z.setAttribute(`aria-label`,`Quick lighting presets`);let ee=new Map;for(let r of y){let a=e.createElement(`button`);a.type=`button`,a.className=`aw-ps-btn`,a.dataset.lighting=r.id,a.setAttribute(`aria-pressed`,`false`),a.title=r.summary,a.disabled=t,a.textContent=r.label;let o=()=>n.onLighting(r.id);a.addEventListener(`click`,o),i.push(()=>a.removeEventListener(`click`,o)),ee.set(r.id,a),z.appendChild(a)}if(L.appendChild(R),L.appendChild(z),t){let t=e.createElement(`div`);t.className=`aw-ps-note`,t.dataset.note=`shared-lighting-locked`,t.textContent=`Shared /w/ world — solo lighting presets locked.`,L.appendChild(t)}g.appendChild(L);let B=e.createElement(`div`);B.className=`aw-ps-actions`;let V=e.createElement(`button`);V.type=`button`,V.className=`aw-ps-switch`,V.dataset.action=`toggle-stamp`,V.setAttribute(`role`,`switch`),V.setAttribute(`aria-checked`,`false`);let te=e.createElement(`span`);te.textContent=`Stamp world info on PNG`;let H=e.createElement(`span`);H.className=`aw-ps-badge`,H.textContent=`OFF`,V.appendChild(te),V.appendChild(H),V.addEventListener(`click`,n.onToggleStamp),i.push(()=>V.removeEventListener(`click`,n.onToggleStamp));let U=e.createElement(`button`);U.type=`button`,U.className=`aw-ps-secondary`,U.dataset.action=`copy-shot-card`,U.textContent=`Copy Shot Metadata & Link`,U.addEventListener(`click`,n.onCopyShotCard),i.push(()=>U.removeEventListener(`click`,n.onCopyShotCard));let W=e.createElement(`button`);W.type=`button`,W.className=`aw-ps-primary`,W.dataset.action=`capture-png`,W.textContent=`Save Postcard PNG`,W.addEventListener(`click`,n.onCapture),i.push(()=>W.removeEventListener(`click`,n.onCapture)),B.appendChild(V),B.appendChild(U),B.appendChild(W),g.appendChild(B);let G=e.createElement(`div`);G.className=`aw-ps-status`,G.setAttribute(`role`,`status`),G.setAttribute(`aria-live`,`polite`),G.textContent=`Ready · Press ${f} to toggle studio.`,g.appendChild(G);let K=e.createElement(`button`);K.type=`button`,K.className=`aw-ps-trigger`,K.setAttribute(`aria-expanded`,`false`),K.setAttribute(`aria-controls`,le),K.setAttribute(`aria-keyshortcuts`,f),K.textContent=`Photo Studio · ${f}`,K.addEventListener(`click`,n.onToggleOpen),i.push(()=>K.removeEventListener(`click`,n.onToggleOpen));let q=e=>{let t=e,n=t.code===`KeyH`&&!t.altKey&&!t.shiftKey&&!t.ctrlKey&&!t.metaKey;t.code===`Escape`||n||t.altKey&&t.shiftKey&&!t.ctrlKey&&!t.metaKey&&t.code===`Digit9`||e.stopPropagation()};return h.addEventListener(`keydown`,q),i.push(()=>h.removeEventListener(`keydown`,q)),h.appendChild(g),h.appendChild(K),e.body.appendChild(a),e.body.appendChild(h),{stage:a,barTop:o,barBottom:s,barLeft:c,barRight:l,guideFrame:u,thirdsSvg:d,spiralSvg:p,crosshairSvg:m,dock:h,trigger:K,panel:g,stampPreviewEl:C,contextBarEl:w,stripBadgeEl:T,shelterChipEl:E,faunaChipEl:D,flightChipEl:O,copyShotBtn:U,statusEl:G,stampBtn:V,stampBadge:H,guideBtns:M,aspectBtns:I,lightingBtns:ee,remove(){for(let e of i)Z(e);Z(()=>a.remove()),Z(()=>h.remove()),Z(r)}}}catch{return null}}function Ee(e,t={}){let i=t&&typeof t==`object`?t:{},a=i.doc??(typeof document<`u`?document:void 0),s=i.win??(typeof window<`u`?window:void 0),d=T(s?.location?.pathname),m=!1,g=!1,b=null,x=typeof i.nowMs==`function`?i.nowMs:()=>Date.now(),S=[],C=new WeakSet,w={open:!1,guide:`off`,aspect:`full`,lighting:null,stampEnabled:!1,sharedWorld:d,status:`Ready · Press ${f} to toggle studio.`},D=!i.captureFrame&&e?.render&&typeof e.render.on==`function`&&typeof e.render.send==`function`?u(e.render):null,O=null,k=()=>{if(a&&typeof a.dispatchEvent==`function`)try{typeof CustomEvent==`function`?a.dispatchEvent(new CustomEvent(p,{detail:w})):a.dispatchEvent({type:p,detail:w})}catch{}},A=()=>{if(!O)return;let e=!m&&!g&&w.open&&(w.guide!==`off`||w.aspect!==`full`);if(O.stage.hidden=!e,!e)return;let t=E(typeof s?.innerWidth==`number`&&s.innerWidth>0?s.innerWidth:1280,typeof s?.innerHeight==`number`&&s.innerHeight>0?s.innerHeight:720,w.aspect);O.barTop.style&&(O.barTop.style.height=`${t.barTopPx}px`),O.barBottom.style&&(O.barBottom.style.height=`${t.barBottomPx}px`),O.barLeft.style&&(O.barLeft.style.width=`${t.barLeftPx}px`),O.barRight.style&&(O.barRight.style.width=`${t.barRightPx}px`),O.guideFrame.style&&(O.guideFrame.style.top=`${t.sy}px`,O.guideFrame.style.left=`${t.sx}px`,O.guideFrame.style.width=`${t.sw}px`,O.guideFrame.style.height=`${t.sh}px`),$(O.thirdsSvg,w.guide===`thirds`),$(O.spiralSvg,w.guide===`golden-spiral`),$(O.crosshairSvg,w.guide===`horizon-crosshair`)},j=()=>(S=ie(S,x()),se(S)),M=()=>{let t=w.lighting?y.find(e=>e.id===w.lighting):void 0;return ee(e,w.aspect,t?.dayFraction,j())},N=()=>{if(!O)return;S=ie(S,x());let t;try{t=e?.readLiveView?.()?.pos??e?.readCurrentView?.()?.pos}catch{t=void 0}let n=oe(e?.spec,t);n?(O.stripBadgeEl.setAttribute(`data-ps-strip-badge`,n.kind),O.stripBadgeEl.textContent=n.label,O.stripBadgeEl.hidden=!1):(O.stripBadgeEl.removeAttribute(`data-ps-strip-badge`),O.stripBadgeEl.textContent=``,O.stripBadgeEl.hidden=!0);let r=new Map(S.map(e=>[e.kind,e.badge])),i=(e,t)=>{t?(e.textContent=t,e.hidden=!1):(e.textContent=``,e.hidden=!0)};i(O.shelterChipEl,r.get(`shelter`)),i(O.faunaChipEl,r.get(`fauna`)),i(O.flightChipEl,r.get(`flight`)),O.contextBarEl.hidden=!n&&S.length===0},P=()=>{if(O){O.panel.hidden=!w.open,O.trigger.setAttribute(`aria-expanded`,w.open?`true`:`false`),N();let e=M();O.stampPreviewEl.textContent=`${e.captionLine} · Hdg ${e.bearingLabel}`;for(let[e,t]of O.guideBtns)t.setAttribute(`aria-pressed`,e===w.guide?`true`:`false`);for(let[e,t]of O.aspectBtns)t.setAttribute(`aria-pressed`,e===w.aspect?`true`:`false`);for(let[e,t]of O.lightingBtns)t.setAttribute(`aria-pressed`,e===w.lighting?`true`:`false`);O.stampBtn.setAttribute(`aria-checked`,w.stampEnabled?`true`:`false`),O.stampBadge.textContent=w.stampEnabled?`ON`:`OFF`,O.statusEl.textContent=w.status,A()}k()},F=e=>{m||(w={...w,...e},P())},I=e=>{m||F({open:!!e})},L=e=>{if(m)return;let t=_.find(t=>t.id===e)?.label??e;F({guide:e,status:`Composition guide: ${t}.`})},R=e=>{if(m)return;let t=v.find(t=>t.id===e)?.label??e;F({aspect:e,status:`Frame aspect: ${t}.`})},z=t=>{if(m)return!1;if(d)return F({status:`Shared /w/ world — solo lighting presets locked.`}),!1;let n=y.find(e=>e.id===t);if(!n)return!1;if(e?.spec&&e?.sim&&typeof e.sim.send==`function`)try{let t=(e.readLiveView?.()??e.readCurrentView?.())?.pos??{ts0:0,s:0,u:0,h:2},r=o(e.spec,t,n.dayFraction);Number.isFinite(r)&&e.sim.send({v:1,type:`setTime`,timeS:r})}catch{}return F({lighting:n.id,status:`Lighting set to ${n.label}.`}),Z(()=>c.event(`photo-studio.lighting`,{preset:n.id})),!0},U=e=>{if(m)return;let t=!!e;F({stampEnabled:t,status:t?`Clean Postcard Stamp enabled.`:`Clean Postcard Stamp hidden.`})},W=async()=>{if(m||g||!a)return null;g=!0,F({status:`Capturing clean postcard PNG…`});let e=null;try{if(typeof i.captureFrame==`function`)e=await i.captureFrame();else if(D)e=await D.provider({scale:1});else{let t=typeof a.querySelector==`function`?a.querySelector(`canvas`):null;t&&(e=await l(t))}if(!e||m)return F({status:`No active canvas frame available to capture.`}),null;let t=M(),n=V({doc:a,source:e.source,sourceWidth:e.width,sourceHeight:e.height,aspect:w.aspect,stampEnabled:w.stampEnabled,stamp:t}),r={canvas:n,filename:t.filename,stamp:t,width:n.width,height:n.height};return typeof i.onExport==`function`?i.onExport(r):we(a,n,r.filename),F({status:`Saved ${r.filename} (${r.width}×${r.height}${w.stampEnabled?` · stamped`:``}).`}),Z(()=>c.event(`photo-studio.export`,{aspect:w.aspect,stamped:w.stampEnabled,width:r.width,height:r.height})),r}catch{return F({status:`Postcard capture unavailable on this surface.`}),null}finally{Z(()=>e?.release()),g=!1,A()}},G=()=>{let t=h(s?.location?.origin);if(e?.spec&&e?.address)try{let i=e.readLiveView?.(),a=e.readCurrentView?.(),o=i?.pos??a?.pos??{ts0:0,s:0,u:0,h:0},s=i?.look??a?.look,c=Array.isArray(s)&&s.length>=2?[s[0],s[1]]:[0,0],l=typeof a?.timeS==`number`&&Number.isFinite(a.timeS)?a.timeS:0,u=n(e.spec,e.address,{pos:o,look:c,timeS:l});return`${t}${r(u)}`}catch{}let i=typeof s?.location?.pathname==`string`?s.location.pathname:`/`;return`${t}${i.startsWith(`/`)&&!i.startsWith(`//`)?i:`/`}${typeof s?.location?.search==`string`?s.location.search:``}`},K=async e=>{if(typeof i.copyText==`function`)await i.copyText(e);else if(typeof navigator?.clipboard?.writeText==`function`)await navigator.clipboard.writeText(e);else if(a?.body&&typeof a.createElement==`function`&&typeof a.execCommand==`function`){let t=a.createElement(`textarea`);t.value=e,t.setAttribute(`readonly`,``),t.style.position=`fixed`,t.style.opacity=`0`,a.body.appendChild(t);try{if(t.select(),!a.execCommand(`copy`))throw Error(`execCommand copy failed`)}finally{t.remove()}}else throw Error(`clipboard unavailable`)},q=()=>B({stamp:M(),aspect:w.aspect,lighting:w.lighting,deepLinkUrl:G()}),ne=async()=>{if(m)return null;let e=q();try{if(await K(e),m)return null;if(F({status:`Copied shot metadata & shareable link to clipboard.`}),O){if(O.copyShotBtn.textContent=`Copied Shot Card!`,b!==null){let e=b;b=null,Z(()=>clearTimeout(e))}typeof setTimeout==`function`&&(b=setTimeout(()=>{b=null,!m&&O&&(O.copyShotBtn.textContent=`Copy Shot Metadata & Link`)},de))}return Z(()=>c.event(`photo-studio.copy_shot_card`,{aspect:w.aspect,lighting:w.lighting??`live`})),e}catch{return m||F({status:`Could not copy shot metadata to clipboard.`}),null}},J=()=>{ve(a)||Z(()=>O?.trigger.focus?.())};a&&(O=Te(a,d,{onToggleOpen:()=>I(!w.open),onClose:()=>{I(!1),J()},onGuide:e=>L(e),onAspect:e=>R(e),onLighting:e=>{z(e)},onToggleStamp:()=>U(!w.stampEnabled),onCopyShotCard:()=>{ne()},onCapture:()=>{W()}}));let Y=e=>{if(m||!e||C.has(e))return;C.add(e);let t=x(),n=e.detail,r=re(e.type,n,t);if(r&&(S=ae(S,r,t),O)){N();let e=M();O.stampPreviewEl.textContent=`${e.captionLine} · Hdg ${e.bearingLabel}`}};for(let e of H)a?.addEventListener?.(e,Y),s?.addEventListener?.(e,Y);let X=typeof e?.onRingChange==`function`?e.onRingChange(()=>{m||(S=[],P())}):void 0,ce=()=>{m||A()};s?.addEventListener(`resize`,ce);let le=e=>{!m&&a&&(w.open&&ye(e,a)?(e.preventDefault(),I(!1),J()):te(e,a)||(e.preventDefault(),I(!w.open)))};return s?.addEventListener(`keydown`,le,!0),Z(()=>c.event(`photo-studio.attach`,{sharedWorld:d})),P(),{get state(){return w},setOpen:I,setGuide:L,setAspect:R,setLighting:z,setStampEnabled:U,getContextBadges:j,getPostcardStamp:M,getShotCardText:q,capturePostcard:W,copyShotCard:ne,stop(){if(!m){if(m=!0,S=[],w={...w,open:!1,guide:`off`,aspect:`full`},b!==null){let e=b;b=null,Z(()=>clearTimeout(e))}for(let e of H)Z(()=>a?.removeEventListener?.(e,Y)),Z(()=>s?.removeEventListener?.(e,Y));Z(X),Z(()=>s?.removeEventListener(`keydown`,le,!0)),Z(()=>s?.removeEventListener(`resize`,ce)),Z(()=>D?.dispose()),Z(()=>O?.remove()),O=null,k()}}}}export{Ee as attachPhotoStudio};