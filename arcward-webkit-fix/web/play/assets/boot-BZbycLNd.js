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
const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["assets/src-CBSex7a3.js","assets/rolldown-runtime-DK3Fl9T5.js","assets/frame-yield-Ci6ZZjFz.js","assets/explore-L_dOJDhM.js","assets/worldgen-D-P8Obk8.js"])))=>i.map(i=>d[i]);
import{$t as e,At as t,G as n,Gn as r,It as i,Jn as a,K as o,Kn as s,Nt as c,Qt as l,U as u,W as d,Wn as f,et as p,nt as m,zt as h}from"./frame-yield-Ci6ZZjFz.js";var g=`arcward.fasttravel.v1`,_=131072,v=`arcward:gear-beacon-deployed`,y=`arcward:transit-relay-repaired`,b=Object.freeze([{id:`all`,label:`All`},{id:`habitats`,label:`Habitats`},{id:`oceans-ice`,label:`Oceans & Ice`},{id:`peaks-canyons`,label:`Peaks & Canyons`},{id:`arid-volcanic`,label:`Arid & Volcanic`},{id:`lush-wetlands`,label:`Lush & Wetlands`}]),x=Object.freeze([{id:`ring-v1`,name:`Classic Ringworld`,category:`habitats`},{id:`oneill-habitat-v1`,name:`O'Neill Cylinder`,category:`habitats`},{id:`oneill-banded-v1`,name:`O'Neill 3+3 Banded`,category:`habitats`},{id:`archipelago-v1`,name:`Archipelago Sea`,category:`oceans-ice`},{id:`alpine-fjord-v1`,name:`Alpine Fjords`,category:`oceans-ice`},{id:`coral-atoll-v1`,name:`Coral Atolls`,category:`oceans-ice`},{id:`glacial-icecap-v1`,name:`Glacial Icecap`,category:`oceans-ice`},{id:`glacial-lagoons-v1`,name:`Iceberg Glacial Lagoons`,category:`oceans-ice`},{id:`sea-stacks-v1`,name:`Sea Stacks`,category:`oceans-ice`},{id:`bioluminescent-fjords-v1`,name:`Bioluminescent Fjords`,category:`oceans-ice`},{id:`canyon-rift-v1`,name:`Canyon Rift`,category:`peaks-canyons`},{id:`fist-of-god-v1`,name:`Fist-of-God Spire`,category:`peaks-canyons`},{id:`karst-towers-v1`,name:`Karst Towers`,category:`peaks-canyons`},{id:`mesa-buttes-v1`,name:`Mesa Buttes`,category:`peaks-canyons`},{id:`basalt-columns-v1`,name:`Basalt Columns`,category:`peaks-canyons`},{id:`volcanic-caldera-v1`,name:`Volcanic Calderas`,category:`arid-volcanic`},{id:`desert-dunes-v1`,name:`Desert Dunes`,category:`arid-volcanic`},{id:`salt-flats-v1`,name:`Salar Salt Flats`,category:`arid-volcanic`},{id:`badlands-hoodoos-v1`,name:`Painted Badlands & Hoodoos`,category:`arid-volcanic`},{id:`obsidian-steppes-v1`,name:`Obsidian Steppes`,category:`arid-volcanic`},{id:`terraced-garden-v1`,name:`Terraced Gardens`,category:`lush-wetlands`},{id:`braided-delta-v1`,name:`Braided Delta`,category:`lush-wetlands`},{id:`cloud-forest-v1`,name:`Tepui Cloud Forest`,category:`lush-wetlands`},{id:`limestone-cenotes-v1`,name:`Limestone Cenotes`,category:`lush-wetlands`},{id:`mangrove-deltas-v1`,name:`Mangrove Deltas`,category:`lush-wetlands`},{id:`redwood-calderas-v1`,name:`Redwood Calderas`,category:`lush-wetlands`}]),S=new Map(x.map(e=>[e.id,e]));function C(e){let t=e.replace(/-v\d+$/i,``).split(/[-_\s]+/).filter(Boolean);return t.length===0?`Ringworld`:t.map(e=>e.charAt(0).toUpperCase()+e.slice(1)).join(` `)}function w(e){let t=typeof e==`string`&&e.trim()?e.trim():`ring-v1`,n=t.toLowerCase();return S.get(n)||{id:t,name:C(t),category:`habitats`}}var T=2*Math.PI,E=1/64,D=1.85,O=48,ee=14,k=25e3,A=.85,te=Object.freeze([{id:`walk`,label:`Ground Walk`,aglM:D,mode:`walk`},{id:`low-cruise`,label:`Low Cruise 180 m`,aglM:180,mode:`fly`},{id:`high-soar`,label:`High Soar 750 m`,aglM:750,mode:`fly`},{id:`vista`,label:`Vista 1,800 m`,aglM:1800,mode:`fly`}]);function ne(e){return!e||typeof e!=`object`||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229?!1:e.altKey&&e.shiftKey&&!e.ctrlKey&&!e.metaKey&&e.code===`Digit2`}function j(e){if(e?.ends!==`caps`)return 0;let t=e.bands;if(typeof t==`number`&&Number.isFinite(t)){if(t<2)return 0;let e=Math.floor(t);return e%2==0?Math.min(12,Math.floor(e/2)):Math.min(12,e)}return(typeof e.generator==`string`?e.generator.trim().toLowerCase():``)===`oneill-banded-v1`?3:0}function M(e,t){if(!Number.isFinite(t)||t<=0)return 0;let n=Number.isFinite(e.ts0)?e.ts0:0,r=Number.isFinite(e.s)?e.s:0,i=n*64+r;if(Number.isFinite(i)){let e=s(i,t);return e===0?0:e}let a=t/64;if(!Number.isFinite(a)||a<=0)return 0;let o=s(n,a),c=s(r,t),l=s(o*64+c,t);return l===0?0:l}function re(e,t,n=.04){let r=j(e);if(r<=0||!Number.isFinite(e.circumferenceM)||e.circumferenceM<=0||!Number.isFinite(t))return!1;let i=Number.isFinite(n)?Math.max(0,Math.min(.2,n)):.04,a=s(t,e.circumferenceM)/e.circumferenceM,o=s(a*r,1);return o>=.5-i||o<i}function N(e,t){let n=Number.isFinite(e.circumferenceM)&&e.circumferenceM>0?e.circumferenceM:262144,r=s(Number.isFinite(t)?t:0,n),i=j(e);if(i<=0)return r;let a=r/n*i,o=Math.floor(a),c=a-o;if(c>=.06&&c<=.44)return r;let l=c>.75?(o+1)%i:o;return s((l+.25)/i*n,n)}function P(e,t,n,r){let i=s(Number.isFinite(e)?e:0,r),o=Math.floor(i*E),c=i-o*64;return a({ts0:o,s:c,u:t,h:n},r)}function F(e,t){let n=Math.max(64,(Number.isFinite(e.widthM)?e.widthM:64e3)*.5),r=Math.min(n*.08,1200);return h(Number.isFinite(t)?t:0,-(n-r),n-r)}function I(e,t){try{let n=e(t.ts0,t.s,t.u);return Number.isFinite(n)?n:0}catch{return 0}}function L(e,t){if(Math.abs(e)<1e-4&&Math.abs(t)<1e-4)return 0;let n=c(e,t),r=h(e/n,-1,1),i=Math.acos(r);return t>=0?i:-i}function R(e){let t=Number.isFinite(e)?Math.max(0,e):0;return t>=1e4?`${(t/1e3).toFixed(0)} km`:t>=1e3?`${(t/1e3).toFixed(1)} km`:`${Math.round(t)} m`}function ie(e,n,o){let l=Math.max(64,Number.isFinite(e.circumferenceM)?e.circumferenceM:262144),u=a(n,l),d=f(u),p=F(e,u.u),m=e.ends===`caps`,h=j(e),g=m?Math.min(l*.22,e.widthM*.28,6400):9600,_=[g*.08,g*.18,g*.34,g*.56,g*.82,g],v=null,y=null,b=null;for(let n=0;n<_.length;n++){let a=_[n];for(let s=0;s<12;s++){let f=s/12*T+n*.27,m=t(f)*a,_=i(f)*a,x=d+m;if(h>0&&re(e,x))continue;let S=F(e,p+_),C=P(x,S,0,l),w=I(o,C),E=c(r(u,C,l),S-p);if(w>2.5&&((!v||w>v.h)&&(v={pos:C,h:w,dist:E,ds:m,du:_}),E>=g*.07&&(!y||w<y.h)&&(y={pos:C,h:w,dist:E,ds:m,du:_})),w>=1.5&&w<=24&&(!b||E<b.dist)){for(let[t,n]of[[180,0],[-180,0],[0,180],[0,-180]])if(I(o,P(x+t,F(e,S+n),0,l))<=.25){b={pos:C,h:w,dist:E,waterDs:t,waterDu:n};break}}}}let x=[];b&&x.push({id:`scenic-coastline`,kind:`coastline`,label:`Nearest Coastline`,subtitle:`${Math.round(b.h)} m shore · ${R(b.dist)} away`,pos:{...b.pos,h:b.h+D},look:[L(b.waterDs,b.waterDu),-.04],mode:`walk`,groundH:b.h,distanceM:b.dist}),v&&x.push({id:`scenic-peak`,kind:`peak`,label:`High Alpine Peak`,subtitle:`${Math.round(v.h)} m summit · ${R(v.dist)} away`,pos:{...v.pos,h:v.h+D+.4},look:[L(-v.ds,-v.du),-.1],mode:`walk`,groundH:v.h,distanceM:v.dist}),y&&(!v||Math.abs(v.h-y.h)>8)&&x.push({id:`scenic-valley`,kind:`valley`,label:`Deep Valley Floor`,subtitle:`${Math.round(y.h)} m basin · ${R(y.dist)} away`,pos:{...y.pos,h:y.h+D},look:[L(y.ds,y.du),.06],mode:`walk`,groundH:y.h,distanceM:y.dist});let S=P(N(e,d+(m?Math.min(k,l*.25):Math.min(k,l*.4))),p,0,l),C=I(o,S),w=C<=.5,E=Math.abs(r(u,S,l));if(x.push({id:`scenic-spinward-hop`,kind:`spinward-hop`,label:`Spinward +${R(E)} Hop`,subtitle:w?`Open-water flyover · ${O} m alt`:`Express transit · ${Math.round(C)} m elev`,pos:{...S,h:w?O:C+D},look:[0,w?-.08:.02],mode:w?`fly`:`walk`,groundH:C,distanceM:E}),m){let t=Number.isFinite(e.radiusM)&&e.radiusM>0?e.radiusM:3200,n=Math.max(120,Math.round(t*.88)),i=P(N(e,d),0,n,l),a=c(c(r(u,i,l),-p),n-u.h);x.push({id:`scenic-axial-core`,kind:`axial-core`,label:`Zero-G Axial Core`,subtitle:`${n} m alt (~0.12 g) · axial flyover`,pos:i,look:[Math.PI/2,.04],mode:`fly`,groundH:I(o,i),distanceM:a});let f;f=h>0?((Math.floor(s(d,l)/l*h)+Math.max(1,Math.floor(h/2)))%h+.25)/h*l:s(d+l*.5,l);let m=P(f,p,0,l),g=I(o,m),_=g<=.5,v=Math.abs(r(u,m,l));x.push({id:`scenic-opposite-strip`,kind:`opposite-strip`,label:h>0?`Opposite Land Strip`:`Opposite Cylinder Wall (+180°)`,subtitle:_?`${R(v)} across · water skim`:`${R(v)} across · ${Math.round(g)} m elev`,pos:{...m,h:_?O:g+D},look:[Math.PI/2,.08],mode:_?`fly`:`walk`,groundH:g,distanceM:v})}return x}function ae(e){let t=h(e,0,1);if(t<.5)return 4*t*t*t;let n=-2*t+2;return 1-n*n*n*.5}function z(e,t){return s(t-e+Math.PI,T)-Math.PI}function oe(e,t,n,i,o,s=!1){let l=Math.max(64,Number.isFinite(i.circumferenceM)?i.circumferenceM:262144);if(s||n>=1)return{pos:a(t.pos,l),look:[t.look[0],h(t.look[1],-1.45,1.45)],mode:t.mode};if(n<=0)return{pos:a(e.pos,l),look:[e.look[0],h(e.look[1],-1.45,1.45)],mode:`fly`};let u=ae(n),d=a(e.pos,l),p=a(t.pos,l),m=r(d,p,l),g=p.u-d.u,_=c(m,g),v=f(d)+m*u,y=F(i,d.u+g*u),b=d.h+(p.h-d.h)*u,x=h(_*.12,30,850)*(4*u*(1-u)),S=Math.max(b+x,(Number.isFinite(o)?o:0)+ee);i.ends===`caps`&&Number.isFinite(i.radiusM)&&i.radiusM>0&&(S=Math.min(S,i.radiusM*.92));let C=e.look[0]+z(e.look[0],t.look[0])*u,w=h(e.look[1]+(t.look[1]-e.look[1])*u,-1.45,1.45);return{pos:P(v,y,S,l),look:[C,w],mode:`fly`}}function B(e){let t=``;for(let n=0;n<e.length;n++){let r=e.charCodeAt(n);t+=r<32||r===127?` `:e[n]}return t.replace(/\s+/g,` `).trim().slice(0,48)}var se=new TextEncoder;function ce(e){return e.length>131072?!0:e.length*3<=131072?!1:se.encode(e).byteLength>_}function le(e){return typeof e==`string`&&e.length>0&&e.length<=128&&e!==`__proto__`&&e!==`constructor`&&e!==`prototype`}function V(e){if(!e||typeof e!=`object`||Array.isArray(e))return!1;let t=e;if(!Object.hasOwn(t,`id`)||!Object.hasOwn(t,`name`)||!Object.hasOwn(t,`ringKey`)||!Object.hasOwn(t,`mode`)||!Object.hasOwn(t,`savedAtMs`)||!Object.hasOwn(t,`pos`)||!Object.hasOwn(t,`look`)||typeof t.id!=`string`||t.id.length===0||typeof t.name!=`string`||t.name.length===0||typeof t.ringKey!=`string`||t.ringKey.length===0||t.mode!==`walk`&&t.mode!==`fly`||typeof t.savedAtMs!=`number`||!Number.isFinite(t.savedAtMs))return!1;let n=t.pos;if(!n||typeof n!=`object`||Array.isArray(n)||!Object.hasOwn(n,`ts0`)||!Object.hasOwn(n,`s`)||!Object.hasOwn(n,`u`)||!Object.hasOwn(n,`h`)||typeof n.ts0!=`number`||!Number.isFinite(n.ts0)||typeof n.s!=`number`||!Number.isFinite(n.s)||typeof n.u!=`number`||!Number.isFinite(n.u)||typeof n.h!=`number`||!Number.isFinite(n.h))return!1;let r=t.look;return!(!Array.isArray(r)||r.length!==2||typeof r[0]!=`number`||!Number.isFinite(r[0])||typeof r[1]!=`number`||!Number.isFinite(r[1]))}function ue(e,t){if(!e||!le(t))return[];try{let n=e.getItem(g);if(typeof n!=`string`||n.length===0||ce(n))return[];let r=JSON.parse(n);if(!r||typeof r!=`object`||Array.isArray(r))return[];let i=r;if(!Object.hasOwn(i,t))return[];let a=i[t];return Array.isArray(a)?a.filter(V).slice(0,24):[]}catch{return[]}}function de(e,t,n){if(!e||!le(t))return!1;try{let r=Object.create(null),i=e.getItem(g);if(typeof i==`string`&&i.length>0&&!ce(i)){let e=JSON.parse(i);if(e&&typeof e==`object`&&!Array.isArray(e)){let n=e,i=0;for(let e of Object.keys(n)){if(e===t||!le(e))continue;if(i>=63)break;let a=n[e];Array.isArray(a)&&(r[e]=a.filter(V).slice(0,24),i++)}}}return r[t]=n.slice(0,24),e.setItem(g,JSON.stringify(r)),!0}catch{return!1}}function fe(e,t,n,r,i,o){let s=B(n)||`Spot ${e.length+1}`;return[{id:`bm-${Math.trunc(o).toString(36)}-${e.length}`,name:s,ringKey:t,pos:a(r.pos,Math.max(64,i)),look:[r.look[0],h(r.look[1],-1.45,1.45)],mode:r.mode,savedAtMs:o},...e].slice(0,24)}function pe(e,t){return e.filter(e=>e.id!==t)}function H(e){for(let t of te)if(t.id===e)return t;return te[0]}function me(e,t,n,r,i=!1){let o=Math.max(64,Number.isFinite(n.circumferenceM)?n.circumferenceM:262144),s=Number.isFinite(r)?r:0,c=a(e.pos,o),l=H(t);if(l.id===`walk`)return i&&e.mode===`fly`&&c.h>s+24?{pos:c,look:[e.look[0],h(e.look[1],-1.45,1.45)],mode:`fly`}:s<=.25?{pos:{...c,h:Math.max(c.h,O)},look:[e.look[0],h(e.look[1],-1.45,1.45)],mode:`fly`}:{pos:{...c,h:s+D},look:[e.look[0],h(e.look[1],-1.45,1.45)],mode:`walk`};let u=Math.max(0,s)+l.aglM;return n.ends===`caps`&&Number.isFinite(n.radiusM)&&n.radiusM>0&&(u=Math.min(u,Math.max(36,n.radiusM*A))),{pos:{...c,h:u},look:[e.look[0],h(Math.min(e.look[1],-.06),-1.45,1.45)],mode:`fly`}}function U(e,t,n){let r=Math.max(64,Number.isFinite(t.circumferenceM)?t.circumferenceM:262144),i=a(e.pos,r),o=j(t);if(o<=0)return{pose:{pos:i,look:[e.look[0],h(e.look[1],-1.45,1.45)],mode:e.mode},nudgedFromWindow:!1,stripNumber:0,totalLandStrips:0,groundH:I(n,i)};let c=f(i),l=re(t,c),u=l?N(t,c):c,d=l?P(u,i.u,i.h,r):i,p=I(n,d),m=Math.floor(s(u,r)/r*o)%o;return{pose:{pos:d,look:[e.look[0],h(e.look[1],-1.45,1.45)],mode:e.mode},nudgedFromWindow:l,stripNumber:m+1,totalLandStrips:o,groundH:p}}function he(e,t,n){let i=j(e);if(i<=0)return[];let o=Math.max(64,Number.isFinite(e.circumferenceM)?e.circumferenceM:20480),s=a(t,o),l=F(e,s.u),u=Math.min(i,6),d=[];for(let e=0;e<u;e++){let t=P((e+.25)/i*o,l*.5,0,o),a=I(n,t),u=a<=.25,f=c(r(s,t,o),t.u-s.u);d.push({id:`oneill-land-strip-${e+1}`,kind:`land-strip`,label:`Land Strip ${e+1}/${i}`,subtitle:u?`${R(f)} away · water flyover`:`${Math.round(a)} m elev · ${R(f)} away`,pos:{...t,h:u?O:a+D},look:[Math.PI*.5,-.04],mode:u?`fly`:`walk`,groundH:a,distanceM:f})}return d}function ge(e,t,n){if(e.ends!==`caps`||!Number.isFinite(e.radiusM)||e.radiusM<=0)return null;let i=Math.max(64,Number.isFinite(e.circumferenceM)?e.circumferenceM:20480),o=a(t,i),s=j(e),l=s>0?.25/s*i:f(o),u=F(e,0),d=Math.max(36,Math.floor(e.radiusM*A)),p=P(l,u,0,i),m=I(n,p),h=c(r(o,p,i),p.u-o.u);return{id:`oneill-axis-vista`,kind:`axial-core`,label:`Axis Vista (0.85 R)`,subtitle:`${d} m ceiling-safe axial overlook · ${R(h)} away`,pos:{...p,h:d},look:[Math.PI*.5,-.14],mode:`fly`,groundH:m,distanceM:h}}function _e(e,t,n,i,o){let s=Math.max(64,Number.isFinite(i)?i:262144),l=a(n.pos,s),u=e[0];if(u&&c(c(r(u.pos,l,s),u.pos.u-l.u),u.pos.h-l.h)<5&&u.mode===n.mode)return e;let d=B(t)||`Previous Spot`;return[{id:`hist-${Math.trunc(o).toString(36)}-${e.length}`,label:d,pos:l,look:[n.look[0],h(n.look[1],-1.45,1.45)],mode:n.mode,visitedAtMs:o},...e].slice(0,6)}var ve=180/Math.PI;function W(e){return Number.isFinite(e)?Math.round(e*1e3)/1e3:0}function ye(e,t,n,r,i){let o=e.startsWith(`/w/`),c=t.replace(/[^a-zA-Z0-9_-]/g,``)||`amber-hollow`,u=typeof r==`number`?{name:c,circumferenceM:Math.max(64,Number.isFinite(r)?r:262144),widthM:64e3,ringClass:`bishop`,radiusM:1e6}:r,d=a(n.pos,Math.max(64,u.circumferenceM)),f=m(u,d),p=i?.overrides?{...i.overrides}:u.ringClass&&u.ringClass!==`great`?{ringClass:u.ringClass}:{},g=i?.flags?[...i.flags]:[],_={ring:c,shared:o,sector:f.sector,x:W(f.x),y:W(f.y),overrides:p,flags:g};return n.mode===`fly`&&Number.isFinite(d.h)&&d.h>0&&(_.alt=Math.round(d.h)),Array.isArray(n.look)&&n.look.length>=2&&Number.isFinite(n.look[0])&&Number.isFinite(n.look[1])&&(_.look=[s(n.look[0]*ve,360),h(n.look[1]*ve,-90,90)]),i?.gen&&(_.gen=i.gen),l(_)}var G=Math.PI/180,be=Object.freeze({"ring-v1":[{id:`ring-arch-overlook`,label:`Archway Highland Overlook`,tagline:`Elevated ridge framing the soaring opposite ring arch`,sFrac:.08,uFrac:.24,preferredAglM:180,look:[0,-.06],preferFly:!0},{id:`ring-sunlit-coast`,label:`Sunlit Meridian Coast`,tagline:`Gentle coastal shelf along the central ring sea`,sFrac:.36,uFrac:-.18,preferredAglM:D,look:[.6,-.04]},{id:`ring-rim-vista`,label:`Rim-Wall Horizon Vista`,tagline:`Panoramic cruise approaching the colossal rim wall`,sFrac:.68,uFrac:.62,preferredAglM:520,look:[Math.PI*.5,-.08],preferFly:!0}],"oneill-habitat-v1":[{id:`habitat-parkland`,label:`Cylindrical Valley Parkland`,tagline:`Lush interior river valley curving gently overhead`,sFrac:.12,uFrac:.08,preferredAglM:D,look:[Math.PI*.5,.04]},{id:`habitat-endcap-overlook`,label:`End-Cap Horizon Ridge`,tagline:`Elevated ridge looking toward the axial docking hemisphere`,sFrac:.44,uFrac:.42,preferredAglM:220,look:[Math.PI*.5,-.05],preferFly:!0},{id:`habitat-lowg-axis`,label:`Low-G Axial Promenade`,tagline:`High-altitude glide beneath the central spin axis`,sFrac:.76,uFrac:-.14,preferredAglM:1200,look:[0,-.12],preferFly:!0}],"oneill-banded-v1":[{id:`banded-strip-one`,label:`Strip 1 Agricultural Valley`,tagline:`Habitable land strip flanked by twin solarium windows`,sFrac:.25/3,uFrac:.12,preferredAglM:D,look:[Math.PI*.5,.02]},{id:`banded-strip-two`,label:`Strip 2 Highland Promenade`,tagline:`Elevated land strip framing opposite strips overhead`,sFrac:1.25/3,uFrac:-.22,preferredAglM:260,look:[-Math.PI*.5,-.06],preferFly:!0},{id:`banded-strip-three`,label:`Strip 3 Axial Mirror Vista`,tagline:`High soar above Land Strip 3 toward the 45° solar mirrors`,sFrac:2.25/3,uFrac:.28,preferredAglM:900,look:[Math.PI*.5,-.1],preferFly:!0}],"archipelago-v1":[{id:`arch-volcanic-isle`,label:`Emerald Volcanic Isle`,tagline:`Sheltered turquoise bay beneath an island summit`,sFrac:.11,uFrac:.14,preferredAglM:140,look:[.3,-.08],preferFly:!0},{id:`arch-shoal-crossing`,label:`Coral Shelf Crossing`,tagline:`Low skim above glowing shallow reef lagoons`,sFrac:.42,uFrac:-.26,preferredAglM:90,look:[1.1,-.07],preferFly:!0},{id:`arch-chain-vista`,label:`Island Chain Panorama`,tagline:`High vista surveying a sweeping archipelago arc`,sFrac:.74,uFrac:.32,preferredAglM:640,look:[0,-.12],preferFly:!0}],"canyon-rift-v1":[{id:`canyon-chasm-floor`,label:`Rift River Floor`,tagline:`Deep sandstone gorge winding between towering strata`,sFrac:.14,uFrac:.04,preferredAglM:90,look:[0,-.04],preferFly:!0},{id:`canyon-rim-overlook`,label:`Stratified Rim Overlook`,tagline:`High plateau brink peering down into the central chasm`,sFrac:.46,uFrac:.38,preferredAglM:220,look:[-Math.PI*.5,-.14],preferFly:!0},{id:`canyon-tributary-bend`,label:`Red-Wall Tributary Bend`,tagline:`Dramatic cliff intersection carved by ancient floods`,sFrac:.79,uFrac:-.28,preferredAglM:340,look:[.4,-.1],preferFly:!0}],"alpine-fjord-v1":[{id:`fjord-sea-inlet`,label:`Glacial Sea-Inlet`,tagline:`Deep U-shaped fjord mirroring towering snow peaks`,sFrac:.1,uFrac:.06,preferredAglM:120,look:[.2,-.06],preferFly:!0},{id:`fjord-hanging-tarn`,label:`Hanging Cirque Tarn`,tagline:`Alpine basin perched high above the fjord waters`,sFrac:.43,uFrac:.44,preferredAglM:260,look:[-1.2,-.1],preferFly:!0},{id:`fjord-summit-pass`,label:`Snowline Summit Pass`,tagline:`High soaring corridor across glaciated ridges`,sFrac:.77,uFrac:-.36,preferredAglM:680,look:[0,-.12],preferFly:!0}],"terraced-garden-v1":[{id:`garden-stepped-valley`,label:`Stepped Terrace Valley`,tagline:`Contoured emerald agricultural terraces and canals`,sFrac:.12,uFrac:.12,preferredAglM:140,look:[.4,-.08],preferFly:!0},{id:`garden-canal-promenade`,label:`Grand Irrigation Canal`,tagline:`Geometric reflective waterways cutting across the ring`,sFrac:.45,uFrac:-.16,preferredAglM:D,look:[0,-.03]},{id:`garden-amphitheatre`,label:`Upper Terrace Amphitheatre`,tagline:`High panorama over concentric cultivated hillsides`,sFrac:.78,uFrac:.48,preferredAglM:420,look:[-Math.PI*.5,-.1],preferFly:!0}],"volcanic-caldera-v1":[{id:`caldera-crater-lake`,label:`Turquoise Crater Lake`,tagline:`Sunlit sunken caldera lagoon ringed by dark basalt cliffs`,sFrac:.13,uFrac:.06,preferredAglM:160,look:[.5,-.1],preferFly:!0},{id:`caldera-basalt-rim`,label:`Basalt Rim Crest`,tagline:`High volcanic ridge overlooking twin caldera basins`,sFrac:.47,uFrac:.34,preferredAglM:320,look:[-1.1,-.12],preferFly:!0},{id:`caldera-geothermal-plain`,label:`Obsidian Outflow Plain`,tagline:`Sweeping lava aprons sloping toward coastal coves`,sFrac:.81,uFrac:-.32,preferredAglM:480,look:[0,-.09],preferFly:!0}],"coral-atoll-v1":[{id:`atoll-turquoise-lagoon`,label:`Turquoise Ring Lagoon`,tagline:`Crystal-shallow lagoon framed by white-sand cays`,sFrac:.09,uFrac:.08,preferredAglM:95,look:[.3,-.09],preferFly:!0},{id:`atoll-barrier-reef`,label:`Sunlit Barrier Reef`,tagline:`Bright coral crescent bordering the deep cobalt drop-off`,sFrac:.41,uFrac:-.24,preferredAglM:140,look:[1.3,-.1],preferFly:!0},{id:`atoll-cobalt-arc`,label:`Atoll Chain Panorama`,tagline:`High aerial view across nested turquoise reef rings`,sFrac:.75,uFrac:.28,preferredAglM:620,look:[0,-.14],preferFly:!0}],"desert-dunes-v1":[{id:`dunes-star-erg`,label:`Golden Erg Crestline`,tagline:`Wind-sculpted asymmetric barchan dunes stretching to the horizon`,sFrac:.11,uFrac:.14,preferredAglM:110,look:[.2,-.07],preferFly:!0},{id:`dunes-emerald-oasis`,label:`Sunken Emerald Oasis`,tagline:`Sheltered spring pool nestled among wind-carved sand basins`,sFrac:.44,uFrac:-.08,preferredAglM:D,look:[0,-.02]},{id:`dunes-yardang-ridge`,label:`Yardang Sandstone Ridge`,tagline:`Elevated desert mesa catching golden-hour sand streamers`,sFrac:.76,uFrac:.44,preferredAglM:380,look:[-1,-.1],preferFly:!0}],"glacial-icecap-v1":[{id:`icecap-nunatak-ridge`,label:`Granite Nunatak Overlook`,tagline:`Dark granite peaks piercing the luminous polar ice dome`,sFrac:.12,uFrac:.26,preferredAglM:240,look:[.3,-.08],preferFly:!0},{id:`icecap-outlet-bay`,label:`Meltwater Outlet Fjord`,tagline:`Glacier tongue meeting icy coastal bay waters`,sFrac:.46,uFrac:-.34,preferredAglM:140,look:[1.1,-.09],preferFly:!0},{id:`icecap-polar-dome`,label:`High Polar Ice Dome`,tagline:`Expansive glacial plateau ideal for diamond dust & halo arcs`,sFrac:.8,uFrac:.1,preferredAglM:580,look:[0,-.1],preferFly:!0}],"fist-of-god-v1":[{id:`fog-spire-approach`,label:`Impact Spire Approach`,tagline:`Dramatic low cruise approaching the towering central mountain`,sFrac:.08,uFrac:.16,preferredAglM:260,look:[0,-.05],preferFly:!0},{id:`fog-ejecta-apron`,label:`Radial Ejecta Ridge`,tagline:`Sweeping highland apron radiating from the impact peak`,sFrac:.42,uFrac:-.28,preferredAglM:420,look:[.8,-.09],preferFly:!0},{id:`fog-summit-soar`,label:`High Stratospheric Vista`,tagline:`Soaring overview framing the colossal Fist-of-God silhouette`,sFrac:.75,uFrac:.24,preferredAglM:1100,look:[-.6,-.14],preferFly:!0}],"karst-towers-v1":[{id:`karst-spire-corridor`,label:`Guilin Spire Corridor`,tagline:`Emerald limestone towers mirrored in winding valley rivers`,sFrac:.11,uFrac:.08,preferredAglM:150,look:[.25,-.06],preferFly:!0},{id:`karst-sinkhole-basin`,label:`Jade Sinkhole Basin`,tagline:`Sheltered cenote pool framed by sheer karst silhouettes`,sFrac:.45,uFrac:-.22,preferredAglM:180,look:[1,-.08],preferFly:!0},{id:`karst-mist-panorama`,label:`Tower Forest Panorama`,tagline:`High glide over misty limestone clusters and river bends`,sFrac:.78,uFrac:.34,preferredAglM:540,look:[-.5,-.12],preferFly:!0}],"braided-delta-v1":[{id:`delta-alluvial-channels`,label:`Sunlit Braided Channels`,tagline:`Interweaving shallow river threads and bright sand shoals`,sFrac:.1,uFrac:.04,preferredAglM:120,look:[.15,-.09],preferFly:!0},{id:`delta-oxbow-lagoon`,label:`Oxbow Crescent Lagoon`,tagline:`Calm alluvial island flanked by curved emerald oxbows`,sFrac:.43,uFrac:-.26,preferredAglM:140,look:[.9,-.08],preferFly:!0},{id:`delta-estuary-vista`,label:`Wide Delta Panorama`,tagline:`High soar showcasing the entire braided watershed network`,sFrac:.77,uFrac:.32,preferredAglM:560,look:[0,-.14],preferFly:!0}],"mesa-buttes-v1":[{id:`mesa-monument-valley`,label:`Monument Butte Valley`,tagline:`Iconic stratified red-rock mesas rising over crimson sands`,sFrac:.12,uFrac:.1,preferredAglM:170,look:[.2,-.06],preferFly:!0},{id:`mesa-arroyo-oasis`,label:`Red-Sand Arroyo Oasis`,tagline:`Winding dry wash hiding an emerald desert spring pool`,sFrac:.46,uFrac:-.18,preferredAglM:D,look:[.5,-.03]},{id:`mesa-caprock-soar`,label:`Caprock Tableland Vista`,tagline:`High cruise surveying flat-topped sandstone monoliths`,sFrac:.79,uFrac:.36,preferredAglM:580,look:[-.7,-.11],preferFly:!0}],"basalt-columns-v1":[{id:`basalt-causeway-headland`,label:`Causeway Basalt Headland`,tagline:`Stepped dark columnar cliffs above crashing emerald surf`,sFrac:.11,uFrac:.18,preferredAglM:140,look:[.35,-.08],preferFly:!0},{id:`basalt-sea-stacks`,label:`Offshore Sea-Stack Channel`,tagline:`Dramatic basalt spires jutting from sheltered coastal coves`,sFrac:.44,uFrac:-.24,preferredAglM:160,look:[1.1,-.09],preferFly:!0},{id:`basalt-coastal-vista`,label:`Columnar Coast Panorama`,tagline:`High flight along terraced headlands and ocean coves`,sFrac:.77,uFrac:.38,preferredAglM:520,look:[-.8,-.11],preferFly:!0}],"salt-flats-v1":[{id:`salar-mirror-pan`,label:`Uyuni Mirror Brine Pan`,tagline:`Glass-calm shallow turquoise salt pan reflecting the ring arch`,sFrac:.12,uFrac:.04,preferredAglM:90,look:[0,-.05],preferFly:!0},{id:`salar-crystalline-plain`,label:`Crystalline Salt Expanse`,tagline:`Vast luminous white mineral plain stretching to the horizon`,sFrac:.45,uFrac:-.16,preferredAglM:D,look:[.4,-.02]},{id:`salar-cordillera-rim`,label:`Highland Cordillera Overlook`,tagline:`Snow-dusted border ridge framing the glowing salt basin below`,sFrac:.78,uFrac:.64,preferredAglM:460,look:[-Math.PI*.5,-.12],preferFly:!0}],"cloud-forest-v1":[{id:`tepui-emerald-summit`,label:`Roraima Emerald Tabletop`,tagline:`Towering flat-topped tepui plateau floating above valley mist`,sFrac:.13,uFrac:.16,preferredAglM:220,look:[.25,-.07],preferFly:!0},{id:`tepui-plunge-basin`,label:`Jungle Waterfall Basin`,tagline:`Misty rainforest river winding past sheer sandstone walls`,sFrac:.46,uFrac:-.14,preferredAglM:120,look:[.8,-.06],preferFly:!0},{id:`tepui-cloud-canopy`,label:`Cloud-Forest Panorama`,tagline:`High soaring corridor across emerald plateaus and gorges`,sFrac:.79,uFrac:.34,preferredAglM:640,look:[-.6,-.12],preferFly:!0}],"badlands-hoodoos-v1":[{id:`badlands-hoodoo-amphitheater`,label:`Painted Hoodoo Amphitheater`,tagline:`Fluted terracotta spires and layered sandstone strata`,sFrac:.12,uFrac:.14,preferredAglM:160,look:[.3,-.07],preferFly:!0},{id:`badlands-ochre-arroyo`,label:`Ochre Arroyo Gorge`,tagline:`Winding red-rock canyon floor beneath towering caprock fins`,sFrac:.45,uFrac:-.2,preferredAglM:D,look:[.65,-.03]},{id:`badlands-stratified-crown`,label:`Stratified Mesa Crown`,tagline:`High glide over painted badland ridges and dry washes`,sFrac:.78,uFrac:.34,preferredAglM:540,look:[-.55,-.12],preferFly:!0}],"glacial-lagoons-v1":[{id:`glacial-iceberg-bay`,label:`Jökulsárlón Iceberg Bay`,tagline:`Turquoise proglacial lagoon studded with drifting blue ice`,sFrac:.11,uFrac:.08,preferredAglM:130,look:[.25,-.08],preferFly:!0},{id:`glacial-terminal-wall`,label:`Terminal Glacier Wall`,tagline:`Sheer crevassed ice front calving into cold meltwater bays`,sFrac:.44,uFrac:-.24,preferredAglM:220,look:[.95,-.09],preferFly:!0},{id:`glacial-moraine-vista`,label:`Moraine Lagoon Panorama`,tagline:`High overlook tracing glacial outwash plains to the sea`,sFrac:.77,uFrac:.36,preferredAglM:560,look:[-.65,-.12],preferFly:!0}],"sea-stacks-v1":[{id:`sea-stacks-chalk-pillars`,label:`Chalk Sea-Stack Pillars`,tagline:`Soaring coastal chalk spires rising from foaming surf shelves`,sFrac:.14,uFrac:.1,preferredAglM:140,look:[.22,-.07],preferFly:!0},{id:`sea-stacks-tidal-arch`,label:`Tidal Sea-Arch Cove`,tagline:`Wave-carved limestone headland archway above turquoise shoals`,sFrac:.48,uFrac:-.18,preferredAglM:95,look:[.78,-.05],preferFly:!0},{id:`sea-stacks-headland-promenade`,label:`Headland Cliff Promenade`,tagline:`High grassy bluff sweeping across offshore stack chains`,sFrac:.81,uFrac:.28,preferredAglM:420,look:[-.52,-.11],preferFly:!0}],"limestone-cenotes-v1":[{id:`cenotes-emerald-sinkhole`,label:`Emerald Cenote Sinkhole`,tagline:`Sunlit limestone collapse shaft opening into a sapphire pool`,sFrac:.16,uFrac:.12,preferredAglM:150,look:[.35,-.09],preferFly:!0},{id:`cenotes-karst-canopy-rim`,label:`Karst Canopy Rim`,tagline:`Lush jungle plateau riddled with turquoise water-filled dolines`,sFrac:.51,uFrac:-.22,preferredAglM:D,look:[.6,-.04]},{id:`cenotes-basin-vista`,label:`Subterranean Aquifer Overlook`,tagline:`Panoramic ridge view linking emerald cenote rings to the coast`,sFrac:.83,uFrac:.3,preferredAglM:480,look:[-.58,-.12],preferFly:!0}],"mangrove-deltas-v1":[{id:`mangrove-estuary-maze`,label:`Mangrove Estuary Maze`,tagline:`Interlacing tidal creeks threading verdant root-arch islands`,sFrac:.13,uFrac:.08,preferredAglM:120,look:[.28,-.07],preferFly:!0},{id:`mangrove-stilted-shoal`,label:`Tidal Shoal Sandbar`,tagline:`Warm brackish lagoon bordered by dense coastal mangrove flats`,sFrac:.47,uFrac:-.16,preferredAglM:160,look:[.72,-.06],preferFly:!0},{id:`mangrove-delta-panorama`,label:`Alluvial Delta Panorama`,tagline:`High-altitude view of emerald channels fanning into the sea`,sFrac:.79,uFrac:.32,preferredAglM:460,look:[-.6,-.12],preferFly:!0}],"obsidian-steppes-v1":[{id:`obsidian-glass-scarp`,label:`Obsidian Glass Escarpment`,tagline:`Gleaming volcanic glass ridges splitting dark basalt steppes`,sFrac:.15,uFrac:.14,preferredAglM:190,look:[.32,-.07],preferFly:!0},{id:`obsidian-fissure-rift`,label:`Fissure Rift Corridor`,tagline:`Tectonic volcanic trench carving across highland lava benches`,sFrac:.49,uFrac:-.24,preferredAglM:D,look:[.68,-.03]},{id:`obsidian-highland-sweep`,label:`Highland Steppe Sweep`,tagline:`Soaring panoramic arc over obsidian mesas and ash plains`,sFrac:.82,uFrac:.34,preferredAglM:580,look:[-.55,-.12],preferFly:!0}],"bioluminescent-fjords-v1":[{id:`biolum-glow-inlet`,label:`Luminous Fjord Inlet`,tagline:`Twilight tide-pool glow threading sheer glacial basalt walls`,sFrac:.14,uFrac:.16,preferredAglM:120,look:[.35,-.08],preferFly:!0},{id:`biolum-hanging-bench`,label:`Hanging Glacial Bench`,tagline:`Mossy granite terrace overlooking illuminated tidal sounds`,sFrac:.48,uFrac:-.26,preferredAglM:D,look:[-.4,-.04]},{id:`biolum-aurora-sound`,label:`Phosphor Sound Overlook`,tagline:`High sweep tracing luminous braided sea arms beneath the arch`,sFrac:.81,uFrac:.32,preferredAglM:540,look:[.15,-.12],preferFly:!0}],"redwood-calderas-v1":[{id:`redwood-canopy-rim`,label:`Giant Canopy Rim`,tagline:`Mist-draped volcanic crater rim rising above ancient redwoods`,sFrac:.16,uFrac:.18,preferredAglM:210,look:[.28,-.07],preferFly:!0},{id:`redwood-fern-floor`,label:`Fern Basin Sanctuary`,tagline:`Cathedral grove floor shaded by towering timber columns`,sFrac:.51,uFrac:-.22,preferredAglM:D,look:[.62,.04]},{id:`redwood-thermal-lake`,label:`Caldera Mist Lake Vista`,tagline:`High thermal-spring panorama inside the sunken timber basin`,sFrac:.84,uFrac:.3,preferredAglM:620,look:[-.48,-.11],preferFly:!0}]});function K(e,t,n,i,o=!1){let l=Math.max(64,Number.isFinite(t.circumferenceM)?t.circumferenceM:262144),u=Math.max(64,(Number.isFinite(t.widthM)?t.widthM:64e3)*.5),d=a(n,l),f=e.trim().toLowerCase(),p=(Object.hasOwn(be,f)?be[f]:void 0)??be[`ring-v1`]??[],m=j(t),g=t.ends===`caps`&&Number.isFinite(t.radiusM)&&t.radiusM>0,_=g?Math.max(36,Math.floor(t.radiusM*A)):1/0,v=w(e);return p.map(e=>{let n=s(e.sFrac*l,l),a=P(m>0?N(t,n):n,F(t,e.uFrac*u),0,l),f=I(i,a),p=f<=.25,y=e.preferFly||p?`fly`:`walk`,b=y===`fly`?Math.max(p?O:24,Math.max(0,f)+e.preferredAglM):f+D;g&&b>_&&(b=_);let x=c(r(d,a,l),a.u-d.u);return{id:`curated-${e.id}`,kind:`curated`,label:e.label,subtitle:o?`${v.name} · ${e.tagline} · ${R(x)} away`:`${e.tagline} · ${R(x)} away`,pos:{...a,h:b},look:[e.look[0],h(e.look[1],-1.45,1.45)],mode:y,groundH:f,distanceM:x}})}function q(e,t,n){return K(typeof e.generator==`string`&&e.generator.trim()?e.generator.trim():`ring-v1`,e,t,n,!1)}function xe(e,t){let n=t.trim().toLowerCase().split(/\s+/).filter(Boolean);return n.length===0?e:e.filter(e=>{let t=`${e.label} ${e.subtitle} ${e.kind} ${e.mode}`.toLowerCase();return n.every(e=>t.includes(e))})}function Se(e,t,n,r,i){let a=i.trim();if(r===`all`&&!a)return q(e,t,n);let o=a.toLowerCase().split(/\s+/).filter(Boolean),s=x.filter(e=>r===`all`||e.category===r),c=[];for(let r of s){let i=K(r.id,e,t,n,!0),a=b.find(e=>e.id===r.category)?.label??``;for(let e of i){if(o.length===0){c.push(e);continue}let t=`${e.label} ${e.subtitle} ${r.id} ${r.name} ${a}`.toLowerCase();o.every(e=>t.includes(e))&&c.push(e)}}return c}function J(e){let t=e.trim().toLowerCase();if(!t)return NaN;let n=t.match(/^([+-]?(?:\d+\.?\d*|\.\d+))\s*km$/);if(n?.[1])return Number(n[1])*1e3;let r=t.match(/^([+-]?(?:\d+\.?\d*|\.\d+))\s*m?$/);return r?.[1]?Number(r[1]):NaN}function Ce(t,n,r){let i=typeof t==`string`?t.trim():``;if(!i)return{ok:!1,error:`Paste coordinates (e.g. s=12000, u=450, alt=300) or a deep link.`};let a=Math.max(64,Number.isFinite(n.circumferenceM)?n.circumferenceM:262144),o=NaN,s=0,c=null,l=0,u=-.06,d=null,m=`coords`,g=`Imported Coordinates`,_=``,v=``;if(/^https?:\/\//i.test(i))try{let e=new URL(i);_=e.pathname,v=e.search}catch{return{ok:!1,error:`Could not parse pasted URL. Check syntax and try again.`}}else if(i.startsWith(`/r/`)||i.startsWith(`/w/`)){let e=i.indexOf(`?`);_=e>=0?i.slice(0,e):i,v=e>=0?i.slice(e):``}else(i.startsWith(`?`)||i.includes(`=`)&&i.includes(`&`))&&(v=i.startsWith(`?`)?i:`?${i}`);if(_.startsWith(`/r/`)||_.startsWith(`/w/`))try{let t=e(`${_}${v}`);if(t&&!(`error`in t)&&(t.sector!==void 0||t.x!==void 0||t.y!==void 0)){let e=p(n,t);e&&(o=f(e.pos),s=e.pos.u,c=typeof e.altM==`number`&&Number.isFinite(e.altM)?e.altM:null,l=e.look[0],u=e.look[1],m=`address`,g=t.sector?`Link ${t.sector}`:`Imported Link`)}}catch{}if(!Number.isFinite(o)&&v){let e=new URLSearchParams(v.startsWith(`?`)?v.slice(1):v),t=e.get(`s`),n=e.get(`ts0`),r=e.get(`u`),i=e.get(`alt`)??e.get(`h`),f=e.get(`yaw`),p=e.get(`pitch`),_=e.get(`mode`)?.toLowerCase();if(t!==null||n!==null){let e=t===null?0:J(t),v=n===null?0:Number(n);if(!Number.isFinite(e)||!Number.isFinite(v))return{ok:!1,error:`Invalid s or ts0 coordinate in pasted link.`};if(o=n===null?e:M({ts0:v,s:e},a),r!==null){let e=J(r);if(!Number.isFinite(e))return{ok:!1,error:`Invalid u coordinate in pasted link.`};s=e}if(i!==null){let e=J(i);if(!Number.isFinite(e)||e<0)return{ok:!1,error:`Invalid alt/h altitude in pasted link.`};c=e}f!==null&&Number.isFinite(Number(f))&&(l=Number(f)*G),p!==null&&Number.isFinite(Number(p))&&(u=h(Number(p)*G,-1.45,1.45)),(_===`walk`||_===`fly`)&&(d=_),m=`query`,g=`Imported Link`}}if(!Number.isFinite(o)){let e=[...i.matchAll(/\b(ts0|s|u|alt|h|yaw|pitch)\s*[:=]\s*([+-]?(?:\d+\.?\d*|\.\d+)\s*(?:km|m)?)/gi)];if(e.length>0){let t=new Map;for(let n of e)n[1]&&n[2]&&t.set(n[1].toLowerCase(),n[2]);let n=t.get(`s`),r=t.get(`ts0`);if(n!==void 0||r!==void 0){let e=n===void 0?0:J(n),i=r===void 0?0:Number(r);if(Number.isFinite(e)&&Number.isFinite(i)){o=r===void 0?e:M({ts0:i,s:e},a);let n=t.get(`u`);if(n!==void 0){let e=J(n);if(!Number.isFinite(e))return{ok:!1,error:`Invalid u value in pasted coordinates.`};s=e}let d=t.get(`alt`)??t.get(`h`);if(d!==void 0){let e=J(d);if(!Number.isFinite(e)||e<0)return{ok:!1,error:`Invalid alt/h value in pasted coordinates.`};c=e}let f=t.get(`yaw`);f!==void 0&&Number.isFinite(Number(f))&&(l=Number(f)*G);let p=t.get(`pitch`);p!==void 0&&Number.isFinite(Number(p))&&(u=h(Number(p)*G,-1.45,1.45)),m=`coords`,g=`Imported Coords`}}}}if(!Number.isFinite(o)){let e=i.split(/[,\s]+/).filter(Boolean);if(e.length>=2&&e.length<=3){let t=J(e[0]),n=J(e[1]),r=e[2]===void 0?null:J(e[2]);Number.isFinite(t)&&Number.isFinite(n)&&(r===null||Number.isFinite(r)&&r>=0)&&(o=t,s=n,c=r,m=`coords`,g=`Imported Coords`)}}if(!Number.isFinite(o))return{ok:!1,error:`Unrecognized format. Try "?s=12000&u=450&alt=300", "s=12000, u=-400", or a /r/ share link.`};let y=F(n,s),b=U({pos:P(o,y,c??0,a),look:[l,u],mode:d??`walk`},n,r),x=b.groundH,S=x<=.25,C=d??(S?`fly`:`walk`),w;c===null?w=S?O:x+D:(w=m===`address`?Math.max(x+D,Math.max(0,x)+c):Math.max(x+D,c),(c>12||w>x+12||S)&&(C=`fly`));let T=!1;if(n.ends===`caps`&&Number.isFinite(n.radiusM)&&n.radiusM>0){let e=Math.max(36,Math.floor(n.radiusM*A));w>e&&(w=e,T=!0)}return{ok:!0,result:{pose:{pos:{...b.pose.pos,h:w},look:b.pose.look,mode:C},label:g,source:m,nudgedFromWindow:b.nudgedFromWindow,stripNumber:b.stripNumber,totalLandStrips:b.totalLandStrips,clampedCeiling:T,groundH:x}}}function we(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=e;return!Object.hasOwn(t,`ts0`)||!Object.hasOwn(t,`s`)||!Object.hasOwn(t,`u`)||!Object.hasOwn(t,`h`)||typeof t.ts0!=`number`||typeof t.s!=`number`||typeof t.u!=`number`||typeof t.h!=`number`||!Number.isFinite(t.ts0)||!Number.isFinite(t.s)||!Number.isFinite(t.u)||!Number.isFinite(t.h)?null:{ts0:t.ts0,s:t.s,u:t.u,h:t.h}}function Te(e,t,n,i){let o=Math.max(64,Number.isFinite(t.circumferenceM)?t.circumferenceM:262144),s=a(n,o),l=U({pos:a({ts0:e.ts0,s:e.s,u:F(t,e.u),h:e.h},o),look:[0,-.05],mode:`walk`},t,i),u=l.groundH,d=u<=.25,f=Math.max(d?O:u+D,l.pose.pos.h);if(t.ends===`caps`&&Number.isFinite(t.radiusM)&&t.radiusM>0){let e=Math.max(36,Math.floor(t.radiusM*A));f>e&&(f=e)}let p=d||f>u+12?`fly`:`walk`,m={...l.pose.pos,h:f};return{pos:m,mode:p,groundH:u,distanceM:c(r(s,m,o),m.u-s.u),nudgedFromWindow:l.nudgedFromWindow,stripNumber:l.stripNumber,totalLandStrips:l.totalLandStrips}}function Ee(e,t,n,r){if(!e||typeof e!=`object`||Array.isArray(e))return null;let i=e,a=(Object.hasOwn(i,`pos`)?we(i.pos):null)??(Object.hasOwn(i,`worldPos`)?we(i.worldPos):null);if(!a)return null;let o=Object.hasOwn(i,`label`)&&typeof i.label==`string`?B(i.label).slice(0,40):``,s=o.length>0?o:`Shelter Beacon`,c=/^jump to /i.test(s)?s:`Jump to ${s}`,l=Te(a,t,n,r);return{id:`live-shelter-beacon`,kind:`shelter-beacon`,label:c,subtitle:`M5 Shelter Respawn Beacon${l.totalLandStrips>0?l.nudgedFromWindow?` · Land Strip ${l.stripNumber}/${l.totalLandStrips} (window-safe)`:` · Land Strip ${l.stripNumber}/${l.totalLandStrips}`:``} · ${R(l.distanceM)} away`,pos:l.pos,look:[0,-.05],mode:l.mode,groundH:l.groundH,distanceM:l.distanceM}}function De(e,t,n,r){if(!e||typeof e!=`object`||Array.isArray(e))return null;let i=e,a=Object.hasOwn(i,`stage`)?i.stage:void 0;if(a===`damaged`)return null;let o=(Object.hasOwn(i,`worldPos`)?we(i.worldPos):null)??(Object.hasOwn(i,`pos`)?we(i.pos):null);if(!o)return null;let s=Object.hasOwn(i,`stationId`)&&typeof i.stationId==`string`?B(i.stationId).slice(0,32):``,c=a===`salvaged`?`Salvaged Relay`:`Online Relay`,l=s?`Jump to ${c} · ${s}`:`Jump to ${c}`,u=Te(o,t,n,r),d=u.totalLandStrips>0?u.nudgedFromWindow?` · Land Strip ${u.stripNumber}/${u.totalLandStrips} (window-safe)`:` · Land Strip ${u.stripNumber}/${u.totalLandStrips}`:``;return{id:s?`live-relay-${s}`:`live-online-relay`,kind:`transit-relay`,label:l,subtitle:`M4/M5 Transit Hub (${a===`salvaged`?`Salvaged`:`Online`})${d} · ${R(u.distanceM)} away`,pos:u.pos,look:[0,-.05],mode:u.mode,groundH:u.groundH,distanceM:u.distanceM}}var Y=`aw-fast-travel-styles`,X=new WeakMap,Oe=`
.aw-ft-host {
  position: fixed;
  left: 14px;
  top: 50%;
  transform: translateY(-50%);
  z-index: 26;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  color: #f0f6fc;
}
html.aw-clean .aw-ft-host,
body.aw-clean .aw-ft-host,
.aw-clean .aw-ft-host,
body:has(.aw-ui.aw-clean) .aw-ft-host,
html.aw-clean dialog.aw-ft-dialog,
body.aw-clean dialog.aw-ft-dialog,
.aw-clean dialog.aw-ft-dialog,
body:has(.aw-ui.aw-clean) dialog.aw-ft-dialog {
  display: none;
}
.aw-ft-pill {
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-height: 36px;
  padding: 6px 12px;
  border-radius: 10px;
  border: 1px solid rgba(125, 211, 252, 0.45);
  background: rgba(11, 18, 32, 0.92);
  color: #f0f6fc;
  font: 600 13px/1.2 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  cursor: pointer;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.42);
  transition: background-color 120ms ease, border-color 120ms ease;
}
.aw-ft-pill:hover,
.aw-ft-btn:hover,
.aw-ft-chip:hover,
.aw-ft-crumb:hover {
  background: rgba(24, 42, 74, 0.96);
  border-color: rgba(125, 211, 252, 0.82);
}
.aw-ft-pill:focus-visible,
.aw-ft-btn:focus-visible,
.aw-ft-chip:focus-visible,
.aw-ft-crumb:focus-visible,
.aw-ft-input:focus-visible {
  outline: 2px solid #7ee7ff;
  outline-offset: 2px;
}
.aw-ft-kbd {
  font: 600 11px/1 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  color: #bae6fd;
  background: rgba(56, 189, 248, 0.16);
  border: 1px solid rgba(125, 211, 252, 0.35);
  border-radius: 5px;
  padding: 2px 5px;
}
.aw-ft-dialog {
  box-sizing: border-box;
  overscroll-behavior: contain;
  width: min(560px, calc(100vw - 28px));
  max-width: calc(100vw - 20px);
  max-height: min(620px, calc(100dvh - 110px));
  margin: auto;
  padding: 0;
  border-radius: 14px;
  border: 1px solid rgba(125, 211, 252, 0.48);
  background: rgba(10, 16, 28, 0.96);
  color: #f0f6fc;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.65);
  overflow-y: auto;
}
:where(body:has(.aw-oneill-pill:not([hidden]))) .aw-ft-dialog,
:where(body:has(.aw-first-light:not([hidden]))) .aw-ft-dialog,
:where(body:has(.aw-live-presence:not([hidden]))) .aw-ft-dialog,
:where(body:has(.aw-mcpc-trigger:not([hidden]))) .aw-ft-dialog {
  max-height: min(540px, calc(100dvh - 240px));
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden]))) .aw-ft-dialog,
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-live-presence:not([hidden]))) .aw-ft-dialog,
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-mcpc-trigger:not([hidden]))) .aw-ft-dialog,
:where(body:has(.aw-first-light:not([hidden])):has(.aw-live-presence:not([hidden]))) .aw-ft-dialog,
:where(body:has(.aw-first-light:not([hidden])):has(.aw-mcpc-trigger:not([hidden]))) .aw-ft-dialog,
:where(body:has(.aw-live-presence:not([hidden])):has(.aw-mcpc-trigger:not([hidden]))) .aw-ft-dialog,
:where(body:has(.aw-p-audio-captions:not([hidden]):not(:empty))) .aw-ft-dialog,
:where(body:has(.aw-toast.aw-show)) .aw-ft-dialog {
  max-height: min(500px, calc(100dvh - 340px));
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) .aw-ft-dialog {
  max-height: min(470px, calc(100dvh - 380px));
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) .aw-ft-dialog {
  max-height: min(430px, calc(100dvh - 430px));
}
.aw-ft-surface {
  box-sizing: border-box;
  padding: 16px;
}
.aw-ft-dialog::backdrop {
  background: rgba(4, 8, 16, 0.64);
  backdrop-filter: blur(4px);
}
.aw-ft-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 12px;
}
.aw-ft-title {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  color: #f8fafc;
}
.aw-ft-sub {
  margin: 2px 0 0;
  font-size: 12px;
  color: #cbd5e1;
}
.aw-ft-section-title {
  margin: 12px 0 8px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #93c5fd;
}
.aw-ft-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
  gap: 8px;
}
.aw-ft-card {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid rgba(148, 197, 255, 0.24);
  background: rgba(16, 26, 44, 0.88);
}
.aw-ft-card-label {
  font-size: 13px;
  font-weight: 700;
  color: #f8fafc;
  overflow-wrap: anywhere;
}
.aw-ft-card-meta {
  font-size: 12px;
  color: #cbd5e1;
  overflow-wrap: anywhere;
}
.aw-ft-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.aw-ft-btn {
  appearance: none;
  border: 1px solid rgba(125, 211, 252, 0.36);
  background: rgba(20, 34, 58, 0.92);
  color: #f0f6fc;
  border-radius: 8px;
  min-height: 30px;
  padding: 4px 10px;
  font: 600 12px/1.2 system-ui, -apple-system, sans-serif;
  cursor: pointer;
  transition: background-color 120ms ease, border-color 120ms ease;
}
.aw-ft-btn-primary {
  background: rgba(14, 116, 144, 0.72);
  border-color: rgba(125, 211, 252, 0.72);
  color: #ffffff;
}
.aw-ft-btn-danger {
  border-color: rgba(248, 113, 113, 0.55);
  color: #fecaca;
}
.aw-ft-btn[aria-pressed="true"] {
  background: rgba(14, 116, 144, 0.84);
  border-color: #7ee7ff;
  color: #ffffff;
}
.aw-ft-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.aw-ft-section[hidden] {
  display: none;
}
.aw-ft-profiles {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.aw-ft-form {
  display: flex;
  gap: 8px;
  margin-bottom: 8px;
}
.aw-ft-input {
  box-sizing: border-box;
  flex: 1;
  min-width: 0;
  min-height: 32px;
  padding: 5px 10px;
  border-radius: 8px;
  border: 1px solid rgba(148, 197, 255, 0.36);
  background: rgba(8, 14, 24, 0.92);
  color: #f8fafc;
  font: 13px/1.2 system-ui, -apple-system, sans-serif;
}
.aw-ft-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.aw-ft-bm {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 9px;
  border: 1px solid rgba(148, 197, 255, 0.22);
  background: rgba(15, 24, 40, 0.85);
}
.aw-ft-status {
  margin: 12px 0 0;
  min-height: 18px;
  font-size: 12px;
  color: #bae6fd;
  overflow-wrap: anywhere;
}
.aw-ft-progress {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 8px;
  padding: 8px 10px;
  border-radius: 9px;
  border: 1px solid rgba(125, 211, 252, 0.62);
  background: rgba(8, 22, 38, 0.94);
  color: #f0f9ff;
  font-size: 12px;
}
.aw-ft-progress[hidden] {
  display: none;
}
.aw-ft-breadcrumb {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 10px;
  padding: 7px 10px;
  border-radius: 9px;
  border: 1px solid rgba(125, 211, 252, 0.28);
  background: rgba(15, 24, 42, 0.88);
}
.aw-ft-breadcrumb[hidden] {
  display: none;
}
.aw-ft-crumb-label {
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: #93c5fd;
}
.aw-ft-crumb {
  appearance: none;
  border: 1px solid rgba(125, 211, 252, 0.42);
  background: rgba(20, 34, 58, 0.92);
  color: #f0f6fc;
  border-radius: 999px;
  min-height: 26px;
  padding: 3px 10px;
  font: 600 11px/1.2 system-ui, -apple-system, sans-serif;
  cursor: pointer;
  transition: background-color 120ms ease, border-color 120ms ease;
}
.aw-ft-filter-bar {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 10px 0 6px;
}
.aw-ft-search-row {
  display: flex;
  align-items: center;
  gap: 6px;
}
.aw-ft-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
.aw-ft-chip {
  appearance: none;
  border: 1px solid rgba(125, 211, 252, 0.34);
  background: rgba(18, 30, 52, 0.92);
  color: #e2e8f0;
  border-radius: 999px;
  min-height: 28px;
  padding: 4px 10px;
  font: 600 12px/1.2 system-ui, -apple-system, sans-serif;
  cursor: pointer;
  transition: background-color 120ms ease, border-color 120ms ease;
}
.aw-ft-chip[aria-pressed="true"] {
  background: #075985;
  border-color: #7ee7ff;
  color: #f8fafc;
}
.aw-ft-filter-count {
  font-size: 12px;
  color: #cbd5e1;
}
@media (max-width: 600px) {
  .aw-ft-host {
    left: 8px;
    max-width: calc(100vw - 16px);
  }
  .aw-ft-pill {
    min-height: 36px;
    padding: 6px 10px;
    font-size: 12px;
  }
  .aw-ft-dialog {
    width: calc(100vw - 20px);
    max-width: calc(100vw - 20px);
  }
  .aw-ft-surface {
    padding: 12px;
  }
  .aw-ft-grid {
    grid-template-columns: 1fr;
  }
  .aw-ft-form {
    flex-wrap: wrap;
  }
  .aw-ft-btn,
  .aw-ft-chip,
  .aw-ft-crumb {
    min-height: 36px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .aw-ft-pill,
  .aw-ft-btn,
  .aw-ft-chip,
  .aw-ft-crumb {
    transition: none;
  }
}
@media (forced-colors: active) {
  .aw-ft-dialog,
  .aw-ft-card,
  .aw-ft-bm,
  .aw-ft-progress,
  .aw-ft-breadcrumb,
  .aw-ft-kbd {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border-color: CanvasText;
  }
  .aw-ft-input,
  .aw-ft-input:focus-visible {
    forced-color-adjust: auto;
    background: Field;
    color: FieldText;
    border-color: FieldText;
  }
  .aw-ft-pill,
  .aw-ft-pill:hover,
  .aw-ft-pill:focus-visible,
  .aw-ft-btn,
  .aw-ft-btn:hover,
  .aw-ft-btn:focus-visible,
  .aw-ft-btn-danger,
  .aw-ft-btn-danger:hover,
  .aw-ft-btn-danger:focus-visible,
  .aw-ft-chip,
  .aw-ft-chip:hover,
  .aw-ft-chip:focus-visible,
  .aw-ft-crumb,
  .aw-ft-crumb:hover,
  .aw-ft-crumb:focus-visible {
    background: ButtonFace;
    color: ButtonText;
    border-color: ButtonText;
  }
  .aw-ft-btn:disabled,
  .aw-ft-chip:disabled {
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-ft-title,
  .aw-ft-sub,
  .aw-ft-section-title,
  .aw-ft-crumb-label,
  .aw-ft-filter-count,
  .aw-ft-card-label,
  .aw-ft-card-meta,
  .aw-ft-status {
    color: CanvasText;
  }
  .aw-ft-btn-primary,
  .aw-ft-btn-primary:hover,
  .aw-ft-btn-primary:focus-visible,
  .aw-ft-btn[aria-pressed="true"],
  .aw-ft-btn[aria-pressed="true"]:hover,
  .aw-ft-btn[aria-pressed="true"]:focus-visible,
  .aw-ft-chip[aria-pressed="true"],
  .aw-ft-chip[aria-pressed="true"]:hover,
  .aw-ft-chip[aria-pressed="true"]:focus-visible {
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
  .aw-ft-pill:focus-visible,
  .aw-ft-btn:focus-visible,
  .aw-ft-chip:focus-visible,
  .aw-ft-crumb:focus-visible,
  .aw-ft-input:focus-visible {
    outline: 2px solid Highlight;
  }
}
`;function ke(e){let t=X.get(e)??0;if(X.set(e,t+1),e.getElementById(Y))return;let n=e.createElement(`style`);n.id=Y,n.textContent=Oe,e.head?.appendChild(n)}function Ae(e){let t=X.get(e)??0;t<=0||(t===1?(X.delete(e),typeof e.getElementById==`function`&&e.getElementById(Y)?.remove()):X.set(e,t-1))}function je(e){return e?`${e.name||`ring`}:${String(e.seed??0n)}:${e.ends??`rim`}:${e.generator??`ring-v1`}`:`default`}function Me(e,t){try{if(typeof e.querySelectorAll==`function`){let n=e.querySelectorAll(`dialog[open]`);for(let e=0;e<n.length;e++)if(n[e]!==t)return!0;return!1}let n=e.querySelector?.(`dialog[open]`);return n!=null&&n!==t}catch{}return!1}function Ne(e,t){try{if(typeof e.querySelectorAll==`function`){let n=e.querySelectorAll(`[aria-modal="true"]:not([hidden])`);for(let e=0;e<n.length;e++)if(n[e]!==t)return!0;return!1}let n=e.querySelector?.(`[aria-modal="true"]:not([hidden])`);return n!=null&&n!==t}catch{}return!1}function Pe(e,t={}){let r=t.doc??globalThis.document,i=t.win??globalThis.window,a=t.storage===void 0?(()=>{try{return i?.localStorage??null}catch{return null}})():t.storage,s=t.nowMs??(()=>performance.now()),c=Math.max(0,t.swoopDurationMs??1200),l=!1,f=!1,p=!1,m=null,h=`walk`,g=`all`,_=``,x=[],S=[],C=[],T=null,E=null,D=new Map,O=[],ee=`Starting Spot`,k=ue(a,je(e?.spec)),A={pos:{ts0:0,s:0,u:0,h:12},look:[0,0],mode:`walk`},j=``,M=t.sampleHeightM??null,re=()=>{if(t.reducedMotion!==void 0)return t.reducedMotion;try{return!!i?.matchMedia?.(`(prefers-reduced-motion: reduce)`).matches}catch{return!1}},N=()=>{try{let t=e.readCurrentView?.();t?.pos&&(A={pos:{...t.pos},look:[t.look[0],t.look[1]],mode:t.mode===`fly`?`fly`:`walk`})}catch{}return A},P=async e=>{if(t.sampleHeightM)return t.sampleHeightM;let n=`${je(e)}:${e.circumferenceM}:${e.widthM}:${e.bands??1}`;if(M&&j===n)return M;try{let t=await o(()=>import(`./src-CBSex7a3.js`).then(e=>e.t),__vite__mapDeps([0,1,2,3,4])),r=t.ringContext(e),i=(e,n,i)=>t.heightAt(r,e,n,i);return j=n,M=i,i}catch{return()=>0}},F=null,I=null,L=null,ae=null,z=null,B=null,se=null,ce=null,le=null,V=null,ve=null,W=null,G=null,be=null,K=null,J=null,we=null,Te=null,Y=null,X=null,Oe=null,Pe=null,Fe=null,Ie=null,Le=new Map,Re=new Map,Z=e=>{Pe&&(Pe.textContent=e)},ze=()=>{m!==null&&i&&typeof i.cancelAnimationFrame==`function`&&i.cancelAnimationFrame(m),m=null,p&&(p=!1,Fe&&(Fe.hidden=!0),Z(`Warp cancelled.`))},Be=(t,n)=>{l||(n&&e.sim?.send({v:1,type:`setMode`,mode:t.mode}),e.sim?.send({v:1,type:`teleport`,pos:t.pos,look:[t.look[0],t.look[1]]}),A=t)},Ve=(n,r)=>{let a=e?.spec,o=a?.circumferenceM??262144,s=ye(i?.location?.pathname??`/r/amber-hollow`,a?.name??e?.address?.ring??`amber-hollow`,n,a??o,{overrides:e?.address?.overrides,flags:e?.address?.flags,gen:e?.address?.gen}),c=t.copyText??(async e=>{await globalThis.navigator?.clipboard?.writeText(e)});Promise.resolve(c(s)).then(()=>Z(`Copied link for "${r}": ${s}`),()=>Z(`Share path for "${r}": ${s}`))},He=()=>{l||Ve(N(),`current coordinates`)},Ue=()=>{for(let[e,t]of Le)t.setAttribute(`aria-pressed`,e===h?`true`:`false`)},We=e=>{if(l)return;h=e,Ue();let t=H(e);Z(`Arrival altitude set to ${t.label}.`)},Ge=()=>{for(let[e,t]of Re)t.setAttribute(`aria-pressed`,e===g?`true`:`false`)},Ke=(e,t)=>{if(!ce)return;let n=e+t,r=b.find(e=>e.id===g)?.label??`All`,i=_.trim();g===`all`&&!i?ce.textContent=`${n} destinations ready (${e} curated · ${t} nearby)`:ce.textContent=i?`${n} matches in ${r} for "${i}"`:`${n} destinations in ${r}`},qe=()=>{let t=e?.spec;if(t){let e=N().pos,n=M??(()=>0);S=g===`all`&&!_.trim()?q(t,e,n):Se(t,e,n,g,_)}Xe(),at()},Je=e=>{l||(g=e,Ge(),qe())},Ye=e=>{l||(_=e,B&&B.value!==e&&(B.value=e),se&&(se.disabled=e.trim().length===0),qe())},Xe=()=>{if(!G||!K||!r)return;for(;K.firstChild;)K.removeChild(K.firstChild);let t=g!==`all`||_.trim().length>0;if(S.length===0&&!t)G.hidden=!0;else{if(G.hidden=!1,be){let n=e?.spec?.generator??`ring-v1`,r=w(n),i=b.find(e=>e.id===g)?.label??`All`;be.textContent=t?`Curated Explorer · ${i}`:`Curated Destinations · ${r.name} (${n})`}if(S.length===0){let e=r.createElement(`p`);e.className=`aw-ft-sub`,e.textContent=`No curated destinations match this filter.`,K.appendChild(e)}else for(let e of S){let t=r.createElement(`div`);t.className=`aw-ft-card`,t.dataset.kind=e.kind,t.dataset.curatedId=e.id;let n=r.createElement(`div`),i=r.createElement(`div`);i.className=`aw-ft-card-label`,i.textContent=e.label;let a=r.createElement(`div`);a.className=`aw-ft-card-meta`,a.textContent=e.subtitle,n.append(i,a);let o=r.createElement(`div`);o.className=`aw-ft-row`;let s=r.createElement(`button`);s.type=`button`,s.className=`aw-ft-btn aw-ft-btn-primary`,s.textContent=e.mode===`fly`?`Warp (Fly)`:`Warp`,s.addEventListener(`click`,()=>{Q({pos:e.pos,look:e.look,mode:e.mode},e.label,{applyProfile:h!==`walk`})}),o.appendChild(s),t.append(n,o),K.appendChild(t)}}},Ze=()=>{let e=[];E&&e.push(E);for(let t of D.values())e.push(t);return e},Qe=()=>{if(!ve||!W||!r)return;for(;W.firstChild;)W.removeChild(W.firstChild);let e=Ze();if(e.length===0)ve.hidden=!0;else{ve.hidden=!1;for(let t of e){let e=r.createElement(`div`);e.className=`aw-ft-card`,e.dataset.kind=t.kind,e.dataset.liveId=t.id;let n=r.createElement(`div`),i=r.createElement(`div`);i.className=`aw-ft-card-label`,i.textContent=t.label;let a=r.createElement(`div`);a.className=`aw-ft-card-meta`,a.textContent=t.subtitle,n.append(i,a);let o=r.createElement(`div`);o.className=`aw-ft-row`;let s=r.createElement(`button`);s.type=`button`,s.className=`aw-ft-btn aw-ft-btn-primary`,s.dataset.action=t.kind===`shelter-beacon`?`warp-shelter-beacon`:`warp-online-relay`,s.textContent=t.mode===`fly`?`Warp (Fly)`:`Warp`,s.addEventListener(`click`,()=>{Q({pos:t.pos,look:t.look,mode:t.mode},t.label,{applyProfile:h!==`walk`})}),o.appendChild(s),e.append(n,o),W.appendChild(e)}}},$e=()=>{if(le&&V&&r){for(;V.firstChild;)V.removeChild(V.firstChild);if(C.length===0&&!T)le.hidden=!0;else{le.hidden=!1;for(let e of C){let t=r.createElement(`div`);t.className=`aw-ft-card`,t.dataset.kind=e.kind;let n=r.createElement(`div`),i=r.createElement(`div`);i.className=`aw-ft-card-label`,i.textContent=e.label;let a=r.createElement(`div`);a.className=`aw-ft-card-meta`,a.textContent=e.subtitle,n.append(i,a);let o=r.createElement(`div`);o.className=`aw-ft-row`;let s=r.createElement(`button`);s.type=`button`,s.className=`aw-ft-btn aw-ft-btn-primary`,s.textContent=`Warp`,s.addEventListener(`click`,()=>{Q({pos:e.pos,look:e.look,mode:e.mode},e.label,{applyProfile:!0})}),o.appendChild(s),t.append(n,o),V.appendChild(t)}if(T){let e=T,t=r.createElement(`div`);t.className=`aw-ft-card`,t.dataset.kind=e.kind,t.dataset.oneillAxisVista=`true`;let n=r.createElement(`div`),i=r.createElement(`div`);i.className=`aw-ft-card-label`,i.textContent=e.label;let a=r.createElement(`div`);a.className=`aw-ft-card-meta`,a.textContent=e.subtitle,n.append(i,a);let o=r.createElement(`div`);o.className=`aw-ft-row`;let s=r.createElement(`button`);s.type=`button`,s.className=`aw-ft-btn aw-ft-btn-primary`,s.dataset.action=`warp-axis-vista`,s.textContent=`Warp (Fly)`,s.addEventListener(`click`,()=>{Q({pos:e.pos,look:e.look,mode:e.mode},e.label,{applyProfile:!1})}),o.appendChild(s),t.append(n,o),V.appendChild(t)}}}},et=()=>{if(!z||!r)return;for(;z.firstChild;)z.removeChild(z.firstChild);let e=O.slice(0,5);if(e.length===0){z.hidden=!0;return}z.hidden=!1;let t=r.createElement(`span`);t.className=`aw-ft-crumb-label`,t.textContent=`Recent Jumps:`,z.appendChild(t);for(let t of e){let e=r.createElement(`button`);e.type=`button`,e.className=`aw-ft-crumb`,e.dataset.ftJumpBack=t.id,e.setAttribute(`aria-label`,`Jump back to ${t.label}`),e.textContent=`↩ ${t.label}`,e.addEventListener(`click`,()=>{it(t.id)}),z.appendChild(e)}},tt=()=>{if(ae&&(ae.disabled=O.length===0),et(),Te&&Y&&r){for(;Y.firstChild;)Y.removeChild(Y.firstChild);if(O.length===0)Te.hidden=!0;else{Te.hidden=!1;for(let e of O){let t=r.createElement(`div`);t.className=`aw-ft-bm`,t.dataset.historyId=e.id;let n=r.createElement(`div`),i=r.createElement(`div`);i.className=`aw-ft-card-label`,i.textContent=e.label;let a=r.createElement(`div`);a.className=`aw-ft-card-meta`,a.textContent=`${Math.round(e.pos.h)} m alt · ${e.mode}`,n.append(i,a);let o=r.createElement(`div`);o.className=`aw-ft-row`;let s=r.createElement(`button`);s.type=`button`,s.className=`aw-ft-btn aw-ft-btn-primary`,s.textContent=`Return`,s.addEventListener(`click`,()=>{Q({pos:e.pos,look:e.look,mode:e.mode},e.label,{applyProfile:!1,recordHistory:!0})});let c=r.createElement(`button`);c.type=`button`,c.className=`aw-ft-btn`,c.textContent=`Copy Link`,c.addEventListener(`click`,()=>{Ve(e,e.label)}),o.append(s,c),t.append(n,o),Y.appendChild(t)}}}},Q=(t,n=`destination`,r={})=>{if(l||!e?.spec)return;ze();let a=e.spec,o=N(),u=M??(()=>0);r.recordHistory!==!1&&(O=_e(O,ee,o,a.circumferenceM,s()),tt());let d=U(t,a,u),f=(r.applyProfile===void 0?h!==`walk`:r.applyProfile)?me(d.pose,h,a,d.groundH,!0):d.pose,g=d.nudgedFromWindow?` (nudged from glass Window Strip onto Land Strip ${d.stripNumber}/${d.totalLandStrips})`:``;if(ee=n,re()||c<=0||!i?.requestAnimationFrame){Be(f,!0),Z(`Arrived at ${n} (${f.mode}, ${Math.round(f.pos.h)} m)${g}.`),$(!1);return}p=!0;let _=s();e.sim?.send({v:1,type:`setMode`,mode:`fly`}),Fe&&Ie&&(Ie.textContent=`Warping to ${n}...`,Fe.hidden=!1),Z(`Swooping to ${n}${g}...`),$(!1);let v=()=>{if(l||!p)return;let e=Math.max(0,s()-_),t=Math.min(1,e/c),r=oe(o,f,t,a,0,!1).pos,d=u(r.ts0,r.s,r.u),h=oe(o,f,t,a,d,!1);t>=1?(p=!1,m=null,Fe&&(Fe.hidden=!0),Be(f,!0),Z(`Arrived at ${n} (${f.mode}, ${Math.round(f.pos.h)} m)${g}.`)):(Be(h,!1),m=i.requestAnimationFrame(v))};m=i.requestAnimationFrame(v)},nt=t=>{if(l||!e?.spec)return null;let n=M??(()=>0),r=Ce(t,e.spec,n);if(!r.ok)return Z(r.error),null;let{result:i}=r;we&&(we.value=``),Q(i.pose,i.label,{applyProfile:!1,recordHistory:!0});let a=[];return i.nudgedFromWindow&&a.push(`nudged from glass Window Strip onto Land Strip ${i.stripNumber}/${i.totalLandStrips}`),i.clampedCeiling&&a.push(`clamped to 0.85 R cylinder ceiling`),a.length>0&&Z(`Imported ${i.label} (${i.pose.mode}, ${Math.round(i.pose.pos.h)} m — ${a.join(`; `)}).`),i},rt=()=>{if(l||O.length===0)return!1;let[e,...t]=O;return e?(O=t,tt(),Q({pos:e.pos,look:e.look,mode:e.mode},e.label,{applyProfile:!1,recordHistory:!1}),!0):!1},it=e=>{if(l||!e)return!1;let t=O.findIndex(t=>t.id===e);if(t<0)return!1;let n=O[t];return n?(O=[...O.slice(0,t),...O.slice(t+1)],tt(),Q({pos:n.pos,look:n.look,mode:n.mode},n.label,{applyProfile:!1,recordHistory:!0}),!0):!1},at=()=>{if(!J||!r)return;for(;J.firstChild;)J.removeChild(J.firstChild);let e=xe(x,_);if(Ke(S.length,e.length),e.length===0){let e=r.createElement(`p`);e.className=`aw-ft-sub`,e.textContent=x.length===0?`Scanning nearby terrain...`:`No nearby waypoints match your search.`,J.appendChild(e)}else for(let t of e){let e=r.createElement(`div`);e.className=`aw-ft-card`,e.dataset.kind=t.kind;let n=r.createElement(`div`),i=r.createElement(`div`);i.className=`aw-ft-card-label`,i.textContent=t.label;let a=r.createElement(`div`);a.className=`aw-ft-card-meta`,a.textContent=t.subtitle,n.append(i,a);let o=r.createElement(`div`);o.className=`aw-ft-row`;let s=r.createElement(`button`);s.type=`button`,s.className=`aw-ft-btn aw-ft-btn-primary`,s.textContent=t.mode===`fly`?`Warp (Fly)`:`Warp`,s.addEventListener(`click`,()=>{Q({pos:t.pos,look:t.look,mode:t.mode},t.label,{applyProfile:t.kind!==`axial-core`})}),o.appendChild(s),e.append(n,o),J.appendChild(e)}},ot=()=>{if(!X||!r)return;for(;X.firstChild;)X.removeChild(X.firstChild);if(k.length===0){let e=r.createElement(`p`);e.className=`aw-ft-sub`,e.textContent=`No saved spots on this world yet.`,X.appendChild(e);return}let n=e?.spec,a=n?.circumferenceM??262144,o=i?.location?.pathname??`/r/amber-hollow`,s=n?.name??e?.address?.ring??`amber-hollow`;for(let i of k){let c=r.createElement(`div`);c.className=`aw-ft-bm`;let l=r.createElement(`div`),u=r.createElement(`div`);u.className=`aw-ft-card-label`,u.textContent=i.name;let d=r.createElement(`div`);d.className=`aw-ft-card-meta`,d.textContent=`${Math.round(i.pos.h)} m alt · ${i.mode}`,l.append(u,d);let f=r.createElement(`div`);f.className=`aw-ft-row`;let p=r.createElement(`button`);p.type=`button`,p.className=`aw-ft-btn aw-ft-btn-primary`,p.textContent=`Warp`,p.addEventListener(`click`,()=>{Q({pos:i.pos,look:i.look,mode:i.mode},i.name)});let m=r.createElement(`button`);m.type=`button`,m.className=`aw-ft-btn`,m.textContent=`Copy Link`,m.addEventListener(`click`,()=>{let r=ye(o,s,i,n??a,{overrides:e?.address?.overrides,flags:e?.address?.flags,gen:e?.address?.gen}),c=t.copyText??(async e=>{await globalThis.navigator?.clipboard?.writeText(e)});Promise.resolve(c(r)).then(()=>Z(`Copied link for "${i.name}": ${r}`),()=>Z(`Share path for "${i.name}": ${r}`))});let h=r.createElement(`button`);h.type=`button`,h.className=`aw-ft-btn aw-ft-btn-danger`,h.textContent=`Delete`,h.setAttribute(`aria-label`,`Delete bookmark ${i.name}`),h.addEventListener(`click`,()=>{lt(i.id)}),f.append(p,m,h),c.append(l,f),X.appendChild(c)}},st=async()=>{if(l||!e?.spec)return[];let t=e.spec,n=N().pos,r=await P(t);return l?[]:(x=ie(t,n,r),S=g===`all`&&!_.trim()?q(t,n,r):Se(t,n,r,g,_),C=he(t,n,r),T=ge(t,n,r),$e(),Xe(),at(),Z(`Found ${x.length} scenic waypoints & ${S.length} curated stops (${R(x[0]?.distanceM??0)} nearest).`),x)},ct=t=>{if(l||!e?.spec)return null;let n=je(e.spec),r=N();k=fe(k,n,t??Oe?.value??``,r,e.spec.circumferenceM,s()),de(a,n,k),Oe&&(Oe.value=``),ot();let i=k[0]??null;return i&&Z(`Saved bookmark "${i.name}".`),i},lt=t=>{if(l||!e?.spec)return;let n=je(e.spec);k=pe(k,t),de(a,n,k),ot(),Z(`Bookmark deleted.`)},ut=()=>{if(I&&!u(r))try{I.focus?.()}catch{}},dt=!1,$=e=>{if(l)return;let t=!!(L?.open||L?.hasAttribute?.(`open`));if(f!==e||L&&t!==e){if(f=e,I?.setAttribute(`aria-expanded`,e?`true`:`false`),L){if(e){if(typeof L.showModal==`function`)try{L.open||L.showModal()}catch{L.setAttribute(`open`,``)}else L.setAttribute(`open`,``);st()}else dt=!1,typeof L.close==`function`&&L.open?L.close():L.removeAttribute(`open`),dt||ut()}else e&&st()}},ft=r?{get activeElement(){return r.activeElement},get documentElement(){return r.documentElement},querySelector(e){return e===`dialog[open]`?Me(r,L)?{}:null:e===`[aria-modal="true"]:not([hidden])`?Ne(r,L)?{}:null:typeof r.querySelector==`function`?r.querySelector(e):null}}:void 0,pt=e=>{if(L&&e.target===L){if(typeof L.getBoundingClientRect==`function`)try{let t=L.getBoundingClientRect();if(t&&t.width>0&&t.height>0&&e.clientX>=t.left&&e.clientX<=t.right&&e.clientY>=t.top&&e.clientY<=t.bottom)return}catch{}$(!1)}},mt=e=>{e.preventDefault(),$(!1)},ht=()=>{l||(dt=!0,f=!1,I?.setAttribute(`aria-expanded`,`false`),ut())},gt=e=>{if(l)return;let t=f||!!(L?.open||L?.hasAttribute?.(`open`));if(t&&(e.code===`Escape`||e.key===`Escape`)){if(!n(e,ft))return;e.preventDefault(),e.stopPropagation(),$(!1)}else d(e,r)||u(r)||r&&(Me(r,L)||Ne(r,L))||ne(e)&&(e.preventDefault(),e.stopPropagation(),$(!t))};if(r?.body&&typeof r.createElement==`function`){ke(r);let e=r.createElement(`div`);e.className=`aw-ft-host`,e.dataset.flag=`fast-travel`;let t=r.createElement(`button`);t.type=`button`,t.className=`aw-ft-pill`,t.setAttribute(`aria-haspopup`,`dialog`),t.setAttribute(`aria-expanded`,`false`),t.setAttribute(`aria-label`,`Scenic Waypoint Warp (Alt+Shift+2)`);let n=r.createElement(`span`);n.textContent=`Warp`;let i=r.createElement(`span`);i.className=`aw-ft-kbd`,i.textContent=`Alt+Shift+2`,t.append(n,i),t.addEventListener(`click`,()=>$(!f));let a=r.createElement(`div`);a.className=`aw-ft-progress`,a.hidden=!0;let o=r.createElement(`span`);o.textContent=`Warping...`;let s=r.createElement(`button`);s.type=`button`,s.className=`aw-ft-btn aw-ft-btn-danger`,s.textContent=`Cancel`,s.addEventListener(`click`,()=>ze()),a.append(o,s),e.append(t,a);let c=r.createElement(`dialog`);c.className=`aw-ft-dialog`,c.setAttribute(`aria-label`,`Scenic Waypoint Warp & Express Transit`);let l=r.createElement(`div`);l.className=`aw-ft-head`;let u=r.createElement(`div`),d=r.createElement(`h2`);d.className=`aw-ft-title`,d.textContent=`Scenic Waypoint Warp`;let p=r.createElement(`p`);p.className=`aw-ft-sub`,p.textContent=`Nearby terrain landmarks, express hops & personal bookmarks (Alt+Shift+2)`,u.append(d,p);let m=r.createElement(`div`);m.className=`aw-ft-row`;let _=r.createElement(`button`);_.type=`button`,_.className=`aw-ft-btn`,_.dataset.action=`warp-back`,_.textContent=`Back`,_.disabled=!0,_.addEventListener(`click`,()=>{rt()});let v=r.createElement(`button`);v.type=`button`,v.className=`aw-ft-btn`,v.dataset.action=`copy-coords`,v.textContent=`Copy Coords`,v.addEventListener(`click`,()=>{He()});let y=r.createElement(`button`);y.type=`button`,y.className=`aw-ft-btn`,y.textContent=`Rescan`,y.addEventListener(`click`,()=>{st()});let x=r.createElement(`button`);x.type=`button`,x.className=`aw-ft-btn`,x.textContent=`Close`,x.addEventListener(`click`,()=>$(!1)),m.append(_,v,y,x),l.append(u,m);let S=r.createElement(`div`);S.className=`aw-ft-breadcrumb`,S.dataset.ftBreadcrumb=`true`,S.setAttribute(`aria-label`,`Recent fast-travel jumps`),S.hidden=!0;let C=r.createElement(`div`);C.className=`aw-ft-filter-bar`,C.dataset.ftFilterBar=`true`;let w=r.createElement(`div`);w.className=`aw-ft-search-row`;let T=r.createElement(`input`);T.type=`search`,T.className=`aw-ft-input`,T.setAttribute(`role`,`searchbox`),T.dataset.ftSearch=`true`,T.placeholder=`Filter destinations or biomes (e.g. hoodoo, lagoon, peak)`,T.setAttribute(`aria-label`,`Search fast-travel destinations`),T.addEventListener(`input`,()=>{Ye(T.value)});let E=r.createElement(`button`);E.type=`button`,E.className=`aw-ft-btn`,E.dataset.action=`clear-search`,E.textContent=`Clear`,E.disabled=!0,E.addEventListener(`click`,()=>{Ye(``),T.focus?.()}),w.append(T,E);let D=r.createElement(`div`);D.className=`aw-ft-chips`,D.setAttribute(`role`,`group`),D.setAttribute(`aria-label`,`Filter destinations by biome category`);for(let e of b){let t=r.createElement(`button`);t.type=`button`,t.className=`aw-ft-chip`,t.dataset.ftCategory=e.id,t.setAttribute(`aria-pressed`,e.id===g?`true`:`false`),t.textContent=e.label,t.addEventListener(`click`,()=>Je(e.id)),Re.set(e.id,t),D.appendChild(t)}let O=r.createElement(`span`);O.className=`aw-ft-filter-count`,O.dataset.ftFilterCount=`true`,O.setAttribute(`aria-live`,`polite`),C.append(w,D,O);let ee=r.createElement(`h3`);ee.className=`aw-ft-section-title`,ee.textContent=`Arrival Altitude`;let k=r.createElement(`div`);k.className=`aw-ft-profiles`,k.setAttribute(`role`,`group`),k.setAttribute(`aria-label`,`Arrival altitude profile`);for(let e of te){let t=r.createElement(`button`);t.type=`button`,t.className=`aw-ft-btn`,t.dataset.arrivalProfile=e.id,t.setAttribute(`aria-pressed`,e.id===h?`true`:`false`),t.textContent=e.label,t.addEventListener(`click`,()=>We(e.id)),Le.set(e.id,t),k.appendChild(t)}let A=r.createElement(`div`);A.className=`aw-ft-section`,A.dataset.ftSection=`live-beacons`,A.hidden=!0;let ne=r.createElement(`h3`);ne.className=`aw-ft-section-title`,ne.textContent=`Live Beacons & Online Relays`;let j=r.createElement(`div`);j.className=`aw-ft-grid`,A.append(ne,j);let M=r.createElement(`div`);M.className=`aw-ft-section`,M.dataset.ftSection=`oneill-strips`,M.hidden=!0;let re=r.createElement(`h3`);re.className=`aw-ft-section-title`,re.textContent=`O’Neill Land Strip Shortcuts`;let N=r.createElement(`div`);N.className=`aw-ft-grid`,M.append(re,N);let P=r.createElement(`div`);P.className=`aw-ft-section`,P.dataset.ftSection=`curated`,P.hidden=!0;let R=r.createElement(`h3`);R.className=`aw-ft-section-title`,R.textContent=`Curated Generator Destinations`;let ie=r.createElement(`div`);ie.className=`aw-ft-grid`,P.append(R,ie);let oe=r.createElement(`h3`);oe.className=`aw-ft-section-title`,oe.textContent=`Nearby Scenic Destinations`;let ue=r.createElement(`div`);ue.className=`aw-ft-grid`;let de=r.createElement(`div`);de.className=`aw-ft-section`,de.dataset.ftSection=`import`;let fe=r.createElement(`h3`);fe.className=`aw-ft-section-title`,fe.textContent=`Paste & Go Coordinates / Deep Link`;let pe=r.createElement(`form`);pe.className=`aw-ft-form`;let H=r.createElement(`input`);H.type=`text`,H.className=`aw-ft-input`,H.dataset.ftImportInput=`true`,H.placeholder=`Paste ?s=12000&u=450&alt=300, s=..., u=..., or /r/... link`,H.setAttribute(`aria-label`,`Paste coordinates or deep link`);let me=r.createElement(`button`);me.type=`submit`,me.className=`aw-ft-btn aw-ft-btn-primary`,me.dataset.action=`import-warp`,me.textContent=`Go`,pe.append(H,me),pe.addEventListener(`submit`,e=>{e.preventDefault(),nt(H.value)}),de.append(fe,pe);let U=r.createElement(`div`);U.className=`aw-ft-section`,U.dataset.ftSection=`history`,U.hidden=!0;let he=r.createElement(`h3`);he.className=`aw-ft-section-title`,he.textContent=`Recent Warp History`;let ge=r.createElement(`div`);ge.className=`aw-ft-list`,U.append(he,ge);let _e=r.createElement(`h3`);_e.className=`aw-ft-section-title`,_e.textContent=`Saved Bookmarks`;let ye=r.createElement(`form`);ye.className=`aw-ft-form`;let q=r.createElement(`input`);q.type=`text`,q.className=`aw-ft-input`,q.maxLength=48,q.placeholder=`Name current spot (e.g. Fjord Overlook)`,q.setAttribute(`aria-label`,`Bookmark name`);let xe=r.createElement(`button`);xe.type=`submit`,xe.className=`aw-ft-btn aw-ft-btn-primary`,xe.textContent=`Save Spot`,ye.append(q,xe),ye.addEventListener(`submit`,e=>{e.preventDefault(),ct(q.value)});let Se=r.createElement(`div`);Se.className=`aw-ft-list`;let Ce=r.createElement(`p`);Ce.className=`aw-ft-status`,Ce.setAttribute(`role`,`status`),Ce.setAttribute(`aria-live`,`polite`);let Ee=r.createElement(`div`);Ee.className=`aw-ft-surface`,Ee.append(l,S,ee,k,C,A,M,P,oe,ue,de,U,_e,ye,Se,Ce),c.appendChild(Ee),c.addEventListener(`click`,pt),c.addEventListener(`cancel`,mt),c.addEventListener(`close`,ht),r.body.append(e,c),F=e,I=t,L=c,ae=_,z=S,B=T,se=E,ce=O,le=M,V=N,ve=A,W=j,G=P,be=R,K=ie,J=ue,we=H,Te=U,Y=ge,X=Se,Oe=q,Pe=Ce,Fe=a,Ie=o,Qe(),$e(),Xe(),at(),tt(),ot()}let _t=new WeakSet,vt=t=>{if(l||_t.has(t))return;_t.add(t);let n=e?.spec;if(!n)return;let r=Ee(t.detail,n,N().pos,M??(()=>0));r&&(E=r,Qe(),Z(`${r.label} ready in Fast Travel.`))},yt=t=>{if(l||_t.has(t))return;_t.add(t);let n=e?.spec;if(!n)return;let r=De(t.detail,n,N().pos,M??(()=>0));r&&(D.set(r.id,r),Qe(),Z(`${r.label} ready in Fast Travel.`))};i?.addEventListener?.(`keydown`,gt,!0),r?.addEventListener?.(v,vt,{passive:!0}),i?.addEventListener?.(v,vt,{passive:!0}),r?.addEventListener?.(y,yt,{passive:!0}),i?.addEventListener?.(y,yt,{passive:!0});let bt=e.sim?.on?.(`view`,e=>{!l&&e&&typeof e==`object`&&e.pos&&Array.isArray(e.look)&&(A={pos:{...e.pos},look:[e.look[0],e.look[1]],mode:e.mode===`fly`?`fly`:`walk`})}),xt=e.onRingChange?.(()=>{l||(ze(),j=``,t.sampleHeightM||(M=null),k=ue(a,je(e?.spec)),x=[],S=[],C=[],T=null,E=null,D.clear(),O=[],ee=`Starting Spot`,Qe(),$e(),Xe(),at(),tt(),ot(),f&&st())});return{get open(){return f},get swooping(){return p},get arrivalProfile(){return h},get category(){return g},get searchQuery(){return _},get destinations(){return x},get curatedDestinations(){return S},get stripShortcuts(){return C},get axisVistaShortcut(){return T},get liveDestinations(){return Ze()},get history(){return O},get bookmarks(){return k},setOpen:$,setArrivalProfile:We,setCategory:Je,setSearchQuery:Ye,refreshDestinations:st,warpTo:Q,importAndWarp:nt,warpBack:rt,jumpBackTo:it,cancelWarp:ze,copyCurrentCoords:He,saveCurrentBookmark:ct,deleteBookmark:lt,stop(){if(!l){l=!0,ze(),i?.removeEventListener?.(`keydown`,gt,!0),r?.removeEventListener?.(v,vt),i?.removeEventListener?.(v,vt),r?.removeEventListener?.(y,yt),i?.removeEventListener?.(y,yt);try{bt?.()}catch{}try{xt?.()}catch{}L&&=(L.removeEventListener(`click`,pt),L.removeEventListener(`cancel`,mt),L.removeEventListener(`close`,ht),typeof L.close==`function`&&L.open&&L.close(),L.remove(),null),F?.remove(),F=null,I=null,ae=null,z=null,B=null,se=null,ce=null,le=null,V=null,ve=null,W=null,G=null,be=null,K=null,J=null,we=null,Te=null,Y=null,X=null,Oe=null,Pe=null,Fe=null,Ie=null,Le.clear(),Re.clear(),S=[],C=[],T=null,E=null,D.clear(),O=[],r&&Ae(r)}}}}export{Pe as attachFastTravel};