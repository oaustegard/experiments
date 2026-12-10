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
import{U as e}from"./frame-yield-Ci6ZZjFz.js";var t=`arcward.soundmixer.v1`,n=`arcward:sound-mixer`,r=`arcward:a11y-settings`,i=`arcward:a11y-settings-change`,a=`arcward:audio-director-status`,o=`__arcwardAudioDirector`,s=Object.freeze([{id:`master`,label:`Master`,categories:[]},{id:`music`,label:`Ambient Music`,categories:[`ambience`,`echoStones`,`stings`]},{id:`habitat`,label:`Habitat & Birds`,categories:[`soundscape`,`fauna`]},{id:`movement`,label:`Footsteps & Craft`,categories:[`footsteps`,`craft`]},{id:`weather`,label:`Storms & Wind`,categories:[`weather`]}]),c=Object.freeze([{id:`balanced`,label:`Explorer Balanced`,shortLabel:`Balanced`,description:`Reference mix across music, habitat, traversal, and weather`,gains:Object.freeze({master:.85,music:.75,habitat:.85,movement:.85,weather:.8})},{id:`nature`,label:`Nature Focus`,shortLabel:`Nature`,description:`Rich habitat, birds, water, and living weather with softer music`,gains:Object.freeze({master:.9,music:.45,habitat:1,movement:.55,weather:.95})},{id:`calm`,label:`Calm Ambient`,shortLabel:`Calm`,description:`Gentle reduced-volume ambience and music for quiet exploration`,gains:Object.freeze({master:.5,music:.72,habitat:.62,movement:.3,weather:.4})},{id:`flight`,label:`Cinematic Flight`,shortLabel:`Flight`,description:`Sweeping airflow, horizon music, and wide atmospheric presence`,gains:Object.freeze({master:.9,music:.78,habitat:.75,movement:.62,weather:.92})},{id:`volcanic`,label:`Volcanic Caldera`,shortLabel:`Volcanic`,description:`Deep geothermal sub-tremor, fumarole steam hiss, and dynamic weather`,gains:Object.freeze({master:.92,music:.42,habitat:1,movement:.65,weather:.88})},{id:`glacial`,label:`Glacial Sanctuary`,shortLabel:`Glacial`,description:`Crystalline spindrift wind, resonant ice-shelf creaks, and serene music`,gains:Object.freeze({master:.82,music:.7,habitat:.92,movement:.45,weather:.78})},{id:`shelter`,label:`Shelter Hearth`,shortLabel:`Shelter`,description:`Warm M5 timber hearth embers with softly muffled exterior storm and quiet footsteps`,gains:Object.freeze({master:.86,music:.58,habitat:.96,movement:.52,weather:.48})},{id:`orbital`,label:`Orbital Cabin`,shortLabel:`Orbital`,description:`Serene M6 celestial Builders Gate choir and pressurized cabin hush`,gains:Object.freeze({master:.84,music:.94,habitat:.68,movement:.35,weather:.25})},{id:`silent`,label:`Silent`,shortLabel:`Silent`,description:`Mutes all acoustic buses cleanly with one click`,muted:!0,gains:Object.freeze({master:0,music:0,habitat:0,movement:0,weather:0})}]),l=Object.freeze({master:.85,music:.75,habitat:.85,movement:.85,weather:.8,mono:!1,muted:!1,preset:`balanced`});function u(e,t){if(typeof e!=`number`||!Number.isFinite(e))return t;let n=Math.max(0,Math.min(1,Math.round(e*100)/100));return n===0?0:n}function d(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function f(e,t){if(!e||!Object.hasOwn(e,t))return null;let n=e[t];return n&&typeof n==`object`&&!Array.isArray(n)?n:null}function p(e,t){if(!e||typeof e!=`object`||Array.isArray(e)||!Number.isFinite(t)||t<=0)return 0;let n=typeof e.ts0==`number`&&Number.isFinite(e.ts0)?e.ts0:0,r=typeof e.s==`number`&&Number.isFinite(e.s)?e.s:0,i=n*64+r;if(Number.isFinite(i)){let e=(i%t+t)%t;return!Number.isFinite(e)||e===0?0:e}let a=t/64,o=Number.isFinite(a)&&a>0?(n%a+a)%a:0,s=(r%t+t)%t,c=((o*64+s)%t+t)%t;return!Number.isFinite(c)||c===0?0:c}function m(e){for(let t of c){let n=t.gains;if(Math.abs(e.master-n.master)<=.011&&Math.abs(e.music-n.music)<=.011&&Math.abs(e.habitat-n.habitat)<=.011&&Math.abs(e.movement-n.movement)<=.011&&Math.abs(e.weather-n.weather)<=.011)return t.id}return`custom`}function h(e){for(let t of c)if(t.id===e)return t;return null}function g(e,t){let n=h(t);return n?{master:n.gains.master,music:n.gains.music,habitat:n.gains.habitat,movement:n.gains.movement,weather:n.gains.weather,mono:e.mono,muted:n.muted===!0,preset:n.id}:_(e)}function _(e){if(!e||typeof e!=`object`||Array.isArray(e))return{...l};let t=e,n=u(d(t,`master`),l.master),r=u(d(t,`music`),l.music),i=u(d(t,`habitat`),l.habitat),a=u(d(t,`movement`),l.movement),o=u(d(t,`weather`),l.weather),s=d(t,`mono`),c=d(t,`muted`);return{master:n,music:r,habitat:i,movement:a,weather:o,mono:typeof s==`boolean`?s:l.mono,muted:typeof c==`boolean`?c:l.muted,preset:m({master:n,music:r,habitat:i,movement:a,weather:o})}}function v(e,t){let n=e&&typeof e==`object`&&!Array.isArray(e)?e:null,r=f(n,`habitat`),i=f(n,`traversal`),a=f(n,`storm`),o=f(n,`shelter`),s=f(n,`buildersGate`),c=f(n,`maglev`),l=f(n,`soaringWind`),u=f(n,`excavation`),p=f(n,`caveDrip`),m=f(n,`auroraChoir`),h=f(n,`tidalEstuary`),g=f(n,`redwoodCanopy`),_=f(n,`obsidianSteppe`),v=f(n,`coralLagoon`),y=f(n,`salarSaltflats`),ee=r?.active===!0,b=typeof r?.rt60S==`number`&&Number.isFinite(r.rt60S)?r.rt60S:null,x=ee?r?.isEnclosedCylinder===!0&&b!==null?`FDN ${b.toFixed(1)}s`:`Active`:`Standby`,S=i?.active===!0,te=typeof i?.mode==`string`?i.mode:``,ne=S?te||`Active`:`Standby`,re=a?.active===!0,ie=typeof a?.precipitation==`string`?a.precipitation:``,ae=typeof a?.intensity==`number`&&Number.isFinite(a.intensity)?a.intensity:0,C=re?ae>.01?`${ie||`rain`} ${Math.round(ae*100)}%`:`Calm`:`Standby`,w=typeof o?.enclosure==`number`&&Number.isFinite(o.enclosure)?Math.max(0,Math.min(1,o.enclosure)):0,T=o?.active===!0&&w>.02,E=o?.hearthLit===!0,oe=o?.pressurized===!0,se=T?E?`Hearth ${Math.round(w*100)}%`:oe?`Dome ${Math.round(w*100)}%`:`Enclosed ${Math.round(w*100)}%`:`Standby`,ce=s?.gateProximity??s?.proximity,D=typeof ce==`number`&&Number.isFinite(ce)?Math.max(0,Math.min(1,ce)):0,O=typeof s?.orbitalHush==`number`&&Number.isFinite(s.orbitalHush)?Math.max(0,Math.min(1,s.orbitalHush)):0,k=s?.active===!0&&(D>.05||O>.05),A=typeof s?.phase==`string`&&s.phase?s.phase:``,le=k?A&&A!==`idle`?`Gate ${A}`:O>.15?`Orbital Hush`:`Gate ${Math.round(D*100)}%`:`Standby`,j=typeof c?.speedMps==`number`&&Number.isFinite(c.speedMps)?Math.max(0,c.speedMps):0,ue=c?.active===!0&&j>.25,M=ue?`${Math.round(j)} m/s`:`Standby`,N=l?.airspeedMps??l?.speedMps,de=typeof N==`number`&&Number.isFinite(N)?Math.max(0,N):0,P=l?.inThermal===!0||typeof l?.thermalLift==`number`&&Number.isFinite(l.thermalLift)&&l.thermalLift>=.45,fe=l?.inCloud===!0||typeof l?.cloudMoisture==`number`&&Number.isFinite(l.cloudMoisture)&&l.cloudMoisture>=.5,F=l?.vacuumSilent===!0,I=l?.active===!0&&!F&&(P||fe||de>20),L=I?P?`Thermal`:fe?`Cloud`:`${Math.round(de)} m/s`:`Standby`,R=typeof u?.digIntensity==`number`&&Number.isFinite(u.digIntensity)?Math.max(0,Math.min(1,u.digIntensity)):0,z=u?.active===!0&&R>.01,B=typeof u?.stratum==`string`?u.stratum:`soil`,V=z?`${B===`builderAlloy`||B===`builder-alloy`?`Alloy`:B===`basalt`?`Basalt`:B===`calcite`?`Calcite`:`Soil`} ${Math.round(R*100)}%`:`Standby`,H=typeof p?.enclosure==`number`&&Number.isFinite(p.enclosure)?Math.max(0,Math.min(1,p.enclosure)):0,U=p?.vacuumSilent===!0,W=p?.inOptionBWindow===!0,G=p?.active===!0&&!U&&!W&&H>.05,K=typeof p?.theme==`string`?p.theme:`karst-cenote`,q=typeof p?.undercroft==`number`&&Number.isFinite(p.undercroft)&&p.undercroft>=.6,J=G?`${K===`metal-vault`||q?`Undercroft`:K===`ice-grotto`?`Ice Grotto`:K===`ember-tube`?`Ember Tube`:K===`root-hall`?`Root Hall`:`Karst`} ${Math.round(H*100)}%`:`Standby`,Y=m?.vacuumSilent===!0,X=typeof m?.choirLevel==`number`&&Number.isFinite(m.choirLevel)?Math.max(0,m.choirLevel):0,pe=typeof m?.auroraIntensity==`number`&&Number.isFinite(m.auroraIntensity)?Math.max(0,Math.min(1,m.auroraIntensity)):0,me=typeof m?.eclipseDepth==`number`&&Number.isFinite(m.eclipseDepth)?Math.max(0,Math.min(1,m.eclipseDepth)):0,he=m?.active===!0&&!Y&&(X>.005||pe>.05||me>.05),Z=typeof m?.mode==`string`?m.mode:`polar-curtain`,ge=Z===`eclipse-corona`?`Eclipse Corona`:Z===`relay-harmonic`?`Relay Harmonic`:Z===`fjord-phosphor`?`Fjord Phosphor`:`Polar Curtain`,_e=m?.inOptionBWindow===!0?` · Skylight`:``,ve=he?`${ge}${_e}`:`Standby`,Q=typeof h?.wetlandPresence==`number`&&Number.isFinite(h.wetlandPresence)?Math.max(0,Math.min(1,h.wetlandPresence)):0,ye=h?.vacuumSilent===!0||h?.optionBSilent===!0||h?.inOptionBWindow===!0,be=h?.active===!0&&!ye&&Q>.05,xe=typeof h?.mode==`string`?h.mode:`mangrove-delta`,Se=be?`${xe===`tidal-flats`?`Tidal Flats`:xe===`salt-marsh`?`Salt Marsh`:xe===`cenote-basin`?`Cenote Basin`:`Mangrove`} ${Math.round(Q*100)}%`:`Standby`,Ce=typeof g?.canopyDensity==`number`&&Number.isFinite(g.canopyDensity)?Math.max(0,Math.min(1,g.canopyDensity)):0,we=g?.vacuumSilent===!0||g?.optionBSilent===!0||g?.inOptionBWindow===!0,Te=g?.active===!0&&!we&&Ce>.05,Ee=typeof g?.mode==`string`?g.mode:`redwood-grove`,$=Te?`${Ee===`cloud-canopy`?`Cloud Canopy`:Ee===`mist-ravine`?`Mist Ravine`:Ee===`timber-ridge`?`Timber Ridge`:`Redwood Grove`} ${Math.round(Ce*100)}%`:`Standby`,De=typeof _?.steppePresence==`number`&&Number.isFinite(_.steppePresence)?Math.max(0,Math.min(1,_.steppePresence)):0,Oe=_?.vacuumSilent===!0||_?.optionBSilent===!0||_?.inOptionBWindow===!0,ke=_?.active===!0&&!Oe&&De>.05,Ae=typeof _?.mode==`string`?_.mode:`basalt-harp`,je=ke?`${Ae===`obsidian-plain`?`Obsidian Plain`:Ae===`sea-stack`?`Sea Stack`:Ae===`mesa-rim`?`Mesa Rim`:`Basalt Harp`} ${Math.round(De*100)}%`:`Standby`,Me=typeof v?.lagoonPresence==`number`&&Number.isFinite(v.lagoonPresence)?Math.max(0,Math.min(1,v.lagoonPresence)):0,Ne=v?.vacuumSilent===!0||v?.optionBSilent===!0||v?.inOptionBWindow===!0,Pe=v?.active===!0&&!Ne&&Me>.05,Fe=typeof v?.mode==`string`?v.mode:`atoll-reef`,Ie=Pe?`${Fe===`kelp-cove`?`Kelp Cove`:Fe===`tide-pool`?`Tide Pool`:Fe===`biolum-shoal`?`Biolum Shoal`:`Atoll Reef`} ${Math.round(Me*100)}%`:`Standby`,Le=typeof y?.salarPresence==`number`&&Number.isFinite(y.salarPresence)?Math.max(0,Math.min(1,y.salarPresence)):0,Re=y?.vacuumSilent===!0||y?.optionBSilent===!0||y?.inOptionBWindow===!0,ze=y?.active===!0&&!Re&&Le>.05,Be=typeof y?.mode==`string`?y.mode:`mirror-basin`,Ve=ze?`${Be===`polygon-crust`?`Polygon Crust`:Be===`brine-terrace`?`Brine Terrace`:Be===`halite-spire`?`Halite Spire`:`Mirror Basin`} ${Math.round(Le*100)}%`:`Standby`,He=n?d(n,`muted`):void 0,Ue=typeof He==`boolean`&&He||t;return[{id:`habitat`,label:`Habitat Reverb`,active:ee,detail:x},{id:`traversal`,label:`Traversal`,active:S,detail:ne},{id:`storm`,label:`Storm Front`,active:re,detail:C},{id:`shelter`,label:`Shelter Hearth`,active:T,detail:se},{id:`builders-gate`,label:`Builders Gate`,active:k,detail:le},{id:`transit`,label:`Maglev Transit`,active:ue,detail:M},{id:`soaring`,label:`Soaring Wind`,active:I,detail:L},{id:`excavation`,label:`Excavation`,active:z,detail:V},{id:`cave-drip`,label:`Cavern Acoustics`,active:G,detail:J},{id:`aurora-choir`,label:`Aurora Choir`,active:he,detail:ve},{id:`tidal-estuary`,label:`Tidal Estuary`,active:be,detail:Se},{id:`redwood-canopy`,label:`Redwood Canopy`,active:Te,detail:$},{id:`obsidian-steppe`,label:`Obsidian Steppe`,active:ke,detail:je},{id:`coral-lagoon`,label:`Coral Lagoon`,active:Pe,detail:Ie},{id:`salar-saltflats`,label:`Salar Salt Flats`,active:ze,detail:Ve},{id:`mute`,label:Ue?`Master Muted`:`Master Live`,active:Ue,detail:Ue?`Muted`:`Live`}]}function y(e){if(!e||typeof e.getItem!=`function`)return{...l};try{let n=e.getItem(t);return typeof n!=`string`||!n||n.length>4096?{...l}:_(JSON.parse(n))}catch{return{...l}}}function ee(e,n){if(!e||typeof e.setItem!=`function`)return!1;try{return e.setItem(t,JSON.stringify(_(n))),!0}catch{return!1}}function b(e){if(e?.ends!==`caps`)return 0;let t=e.bands,n=typeof e.generator==`string`&&e.generator.trim().toLowerCase()===`oneill-banded-v1`;if(t==null||typeof t==`number`&&!Number.isFinite(t))return n?3:0;if(typeof t!=`number`||t<2)return 0;let r=Math.floor(t);return r%2==0?r/2:r}function x(e,t){let n=e?.atmosphere?.density,r=typeof n==`number`&&Number.isFinite(n)&&n<=.02,i=!r&&e?.condition===`wrecked`,a=r||i,o=r?`vacuum`:i?`wrecked`:`atmospheric`,s=r?`Airless Vacuum — Silent`:i?`Wrecked Hulk — Silent`:`Atmospheric`,c=r?`vacuum`:i?`wrecked`:e?.ends===`caps`?`oneill-hall`:`open-ring`;if(e?.ends!==`caps`)return{atmosphereMode:o,atmosphereLabel:s,isSilent:a,isWrecked:i,stripKind:`open-ring`,stripLabel:`Open Ring`,zoneStatusLabel:`Open Ring`,inOptionBWindow:!1,bandPairs:0,stripNumber:0,environmentKind:c};let l=b(e);if(l<1)return{atmosphereMode:o,atmosphereLabel:s,isSilent:a,isWrecked:i,stripKind:`continuous-land`,stripLabel:`Continuous Land`,zoneStatusLabel:`Continuous Land`,inOptionBWindow:!1,bandPairs:0,stripNumber:0,environmentKind:c};let u=typeof e.circumferenceM==`number`&&Number.isFinite(e.circumferenceM)&&e.circumferenceM>0?e.circumferenceM:0,d=p(t,u),f=l*2,m=u>0?Math.floor(d/u*f)%f:0,h=m%2==1,g=Math.floor(m/2)+1,_=h?`Glass Window Strip ${g}/${l}`:`Land Strip ${g}/${l}`;return{atmosphereMode:o,atmosphereLabel:s,isSilent:a,isWrecked:i,stripKind:h?`window-strip`:`land-strip`,stripLabel:_,zoneStatusLabel:h?`Glass Window · Muted`:_,inOptionBWindow:h,bandPairs:l,stripNumber:g,environmentKind:c}}var S={"ring-v1":{label:`Open Ring Temperate`,layers:[`biome-bed`,`water-acoustics`,`weather`,`fauna`,`beacons`]},"oneill-habitat-v1":{label:`O'Neill Interior FDN`,layers:[`cylinder-resonance`,`biome-bed`,`water-acoustics`,`fauna`,`beacons`]},"oneill-banded-v1":{label:`O'Neill Banded Interior`,layers:[`cylinder-resonance`,`aurora-choir`,`biome-bed`,`water-acoustics`,`weather`,`fauna`,`beacons`]},"volcanic-caldera-v1":{label:`Volcanic Geothermal`,layers:[`volcanic-geothermal`,`biome-bed`,`weather`,`beacons`]},"glacial-icecap-v1":{label:`Glacial Icecap`,layers:[`alpine-glacier`,`aurora-choir`,`biome-bed`,`weather`,`beacons`]},"alpine-fjord-v1":{label:`Alpine Fjord & Calving`,layers:[`alpine-glacier`,`water-acoustics`,`biome-bed`,`weather`,`fauna`]},"braided-delta-v1":{label:`Braided Delta Rapids`,layers:[`tidal-estuary`,`water-acoustics`,`biome-bed`,`weather`,`fauna`,`beacons`]},"coral-atoll-v1":{label:`Coral Atoll Surf`,layers:[`coral-lagoon`,`water-acoustics`,`biome-bed`,`weather`,`fauna`]},"archipelago-v1":{label:`Archipelago Surf`,layers:[`coral-lagoon`,`water-acoustics`,`biome-bed`,`weather`,`fauna`,`beacons`]},"karst-towers-v1":{label:`Karst Falls & Echoes`,layers:[`water-acoustics`,`cave-drip`,`biome-bed`,`weather`,`fauna`,`beacons`]},"canyon-rift-v1":{label:`Canyon Rift Reverb`,layers:[`desert-canyon`,`biome-bed`,`weather`,`fauna`,`beacons`]},"cloud-forest-v1":{label:`Tepui Cloud Forest`,layers:[`redwood-canopy`,`water-acoustics`,`biome-bed`,`weather`,`fauna`,`beacons`]},"salt-flats-v1":{label:`Salar Salt-Flat Stillness`,layers:[`salar-saltflats`,`desert-canyon`,`biome-bed`,`weather`,`beacons`]},"desert-dunes-v1":{label:`Desert Dune Wind`,layers:[`desert-canyon`,`biome-bed`,`weather`,`beacons`]},"mesa-buttes-v1":{label:`Mesa Canyon Wind`,layers:[`obsidian-steppe`,`desert-canyon`,`biome-bed`,`weather`,`fauna`,`beacons`]},"basalt-columns-v1":{label:`Basalt Sea-Stack Surf`,layers:[`obsidian-steppe`,`water-acoustics`,`biome-bed`,`weather`,`fauna`]},"terraced-garden-v1":{label:`Terraced Garden Breeze`,layers:[`redwood-canopy`,`water-acoustics`,`biome-bed`,`weather`,`fauna`,`beacons`]},"fist-of-god-v1":{label:`High-Peak Alpine Wind`,layers:[`alpine-glacier`,`biome-bed`,`weather`,`beacons`]},"badlands-hoodoos-v1":{label:`Badlands Hoodoo Wind`,layers:[`desert-canyon`,`biome-bed`,`weather`,`fauna`,`beacons`]},"glacial-lagoons-v1":{label:`Glacial Lagoon & Icebergs`,layers:[`alpine-glacier`,`aurora-choir`,`water-acoustics`,`biome-bed`,`weather`,`fauna`]},"sea-stacks-v1":{label:`Sea-Stack Headland Surf`,layers:[`obsidian-steppe`,`water-acoustics`,`biome-bed`,`weather`,`fauna`,`beacons`]},"limestone-cenotes-v1":{label:`Turquoise Cenote Karst`,layers:[`tidal-estuary`,`water-acoustics`,`cave-drip`,`biome-bed`,`weather`,`fauna`,`beacons`]},"mangrove-deltas-v1":{label:`Tidal Mangrove Deltas`,layers:[`tidal-estuary`,`water-acoustics`,`biome-bed`,`weather`,`fauna`,`beacons`]},"obsidian-steppes-v1":{label:`Obsidian Basalt Steppes`,layers:[`obsidian-steppe`,`desert-canyon`,`biome-bed`,`weather`,`beacons`]},"bioluminescent-fjords-v1":{label:`Bioluminescent Fjord Surf`,layers:[`coral-lagoon`,`alpine-glacier`,`aurora-choir`,`water-acoustics`,`biome-bed`,`weather`,`fauna`,`beacons`]},"redwood-calderas-v1":{label:`Redwood Caldera Canopy`,layers:[`redwood-canopy`,`volcanic-geothermal`,`water-acoustics`,`biome-bed`,`weather`,`fauna`,`beacons`]}};function te(e,t){let n=t??x(e),r=typeof e?.generator==`string`&&e.generator.trim()?e.generator:``,i=e?.ends===`caps`?b(e)>=1?`oneill-banded-v1`:`oneill-habitat-v1`:`ring-v1`,a=r||i,o=Object.hasOwn(S,a)?S[a]:S[i];if(n.isSilent)return{generatorId:a,profileLabel:o.label,layers:[],mutedReason:n.atmosphereLabel};let s=[...o.layers];if(e?.ends===`caps`&&!s.includes(`cylinder-resonance`)&&(s=[`cylinder-resonance`,...s]),n.inOptionBWindow){let e=s.filter(e=>e===`cylinder-resonance`||e===`aurora-choir`||e===`weather`||e===`beacons`);return{generatorId:a,profileLabel:o.label,layers:e.length>0?e:[`cylinder-resonance`,`beacons`],mutedReason:`Glass Window · Muted`}}return{generatorId:a,profileLabel:o.label,layers:s,mutedReason:null}}function ne(e){let t=h(e.state.preset),n=t?t.label:`Custom`,r=e=>`${Math.round(e*100)}%`,i=e.soundscape.layers.length>0?e.soundscape.layers.join(`, `):`None (${e.soundscape.mutedReason??`Silent`})`,a=[`Arcward Sound Mixer Snapshot — ${e.soundscape.profileLabel} (${e.soundscape.generatorId})`,`Preset: ${n} | Mix: ${e.state.mono?`Mono`:`Stereo`} | Mute: ${e.state.muted?`Muted`:`Live`}`,`Buses: Master ${r(e.state.master)} | Music ${r(e.state.music)} | Habitat ${r(e.state.habitat)} | Movement ${r(e.state.movement)} | Weather ${r(e.state.weather)}`,`Environment: ${e.environment.label} | Atmosphere: ${e.habitatStatus.atmosphereLabel} | Zone: ${e.habitatStatus.zoneStatusLabel}`,`Procedural Layers: ${i}${e.soundscape.mutedReason&&e.soundscape.layers.length>0?` (${e.soundscape.mutedReason})`:``}`];return e.telemetry.length>0&&a.push(`Director Telemetry: ${e.telemetry.map(e=>`${e.label}=${e.detail}`).join(` | `)}`),a.join(`
`)}function re(e,t){let n=x(e,t);return n.atmosphereMode===`vacuum`?{kind:`vacuum`,label:`Airless Vacuum — Silent`,shortLabel:`Vacuum`,detail:`Airless world · atmospheric acoustics muted`}:n.atmosphereMode===`wrecked`?{kind:`wrecked`,label:`Wrecked Hulk — Silent`,shortLabel:`Wrecked`,detail:`Derelict hull · atmospheric acoustics muted`}:n.environmentKind===`oneill-hall`?{kind:`oneill-hall`,label:`O'Neill Enclosed FDN Hall`,shortLabel:`O'Neill FDN`,detail:n.stripKind===`window-strip`?`${n.stripLabel} · glazing reflection · surface ambience suppressed`:n.stripKind===`land-strip`?`${n.stripLabel} · resonant interior reflections`:`Closed rotating cylinder · resonant interior reflections`}:{kind:`open-ring`,label:`Open Ring`,shortLabel:`Open Ring`,detail:`Open-sky atmosphere · natural horizon attenuation`}}function ie(e,t,n={}){if(!t||typeof t!=`object`)return!1;let r=!1;try{let i=t.director;if(i&&typeof i==`object`){if(typeof i.setMasterVolume==`function`&&(i.setMasterVolume(e.master),r=!0),typeof i.setCategoryGain==`function`){for(let t of s){if(t.id===`master`)continue;let n=e[t.id];for(let e of t.categories)i.setCategoryGain(e,n)}r=!0}typeof i.setMono==`function`&&(i.setMono(e.mono),r=!0)}n.syncMuted!==!1&&(typeof t.muted!=`boolean`||t.muted!==e.muted)&&(typeof t.setMuted==`function`?(t.setMuted(e.muted),r=!0):typeof i?.setMuted==`function`&&(i.setMuted(e.muted),r=!0))}catch{}return r}var ae=new Set([`button`,`checkbox`,`color`,`file`,`hidden`,`image`,`radio`,`range`,`reset`,`submit`]),C=new Set([`textbox`,`searchbox`,`combobox`]);function w(e){if(!e||typeof e!=`object`)return!1;try{let t=e,n=t.nodeType===3&&t.parentElement&&typeof t.parentElement==`object`?t.parentElement:t;if(n.isContentEditable===!0)return!0;if(n.isContentEditable!==!1&&typeof n.contentEditable==`string`){let e=n.contentEditable.trim().toLowerCase();if(e===`true`||e===``||e===`plaintext-only`)return!0}if(typeof n.getAttribute==`function`){let e=n.getAttribute(`role`);if(typeof e==`string`&&C.has(e.trim().toLowerCase()))return!0}let r=typeof n.tagName==`string`?n.tagName.toUpperCase():``;if(r===`TEXTAREA`||r===`SELECT`)return!0;if(r!==`INPUT`)return!1;let i=typeof n.type==`string`?n.type.trim().toLowerCase():`text`;return!ae.has(i)}catch{return!1}}function T(e,t,n){try{if(w(e.target))return!0;if(typeof e.composedPath==`function`){let t=e.composedPath();if(Array.isArray(t)){for(let e=0;e<t.length;e++)if(w(t[e]))return!0}}}catch{}try{let e=t?.activeElement;if(w(e)){if(!n||typeof n.contains!=`function`)return!0;try{if(n.contains(e))return!0}catch{}}}catch{}return!1}function E(e){if(!e||typeof e.querySelector!=`function`)return!1;try{return e.querySelector(`dialog[open]`)!=null||e.querySelector(`[aria-modal="true"]:not([hidden])`)!=null}catch{return!1}}function oe(e){if(!e)return!1;try{if(e.documentElement?.classList?.contains(`aw-clean`))return!0}catch{}try{if(e.body?.classList?.contains(`aw-clean`))return!0}catch{}if(typeof e.querySelector==`function`)try{if(e.querySelector(`.aw-ui.aw-clean`)!=null)return!0}catch{}return!1}function se(e,t){return!(!e||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||!e.altKey||!e.shiftKey||e.ctrlKey||e.metaKey||e.code!==`Digit4`||T(e,t)||oe(t)||E(t))}function ce(e,t,n){return!(!e||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||e.altKey||e.shiftKey||e.ctrlKey||e.metaKey||e.code!==`Escape`&&e.key!==`Escape`||T(e,t,n)||E(t)||oe(t))}var D=`aw-sound-mixer-style`,O=new WeakMap,k=`
.aw-sm-root {
  position: fixed;
  bottom: 14px;
  right: 372px;
  z-index: 37;
  display: flex;
  flex-direction: column-reverse;
  align-items: flex-end;
  gap: 6px;
  pointer-events: none;
  font: 500 12px/1.35 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  color: #f0f6ff;
}
body:where(:has(.aw-p-audio-captions:not([hidden]):not(:empty))) .aw-sm-root {
  bottom: 64px;
}
body:where(:has(.aw-toast.aw-show)) .aw-sm-root {
  bottom: 68px;
}
body:where(:has(.aw-p-audio-captions:not([hidden]):not(:empty)):has(.aw-toast.aw-show)) .aw-sm-root {
  bottom: 112px;
}
body:where(:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) .aw-sm-root {
  bottom: 116px;
}
body:where(:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden]))) .aw-sm-root {
  bottom: 152px;
}
body:where(:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) .aw-sm-root {
  bottom: 162px;
}
body:where(:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) .aw-sm-root {
  bottom: 198px;
}
.aw-sm-pill {
  pointer-events: auto;
  appearance: none;
  border: 1px solid rgba(176, 222, 255, 0.36);
  border-radius: 999px;
  background: rgba(10, 16, 26, 0.88);
  color: #f0f6ff;
  font: inherit;
  padding: 6px 12px;
  cursor: pointer;
  white-space: nowrap;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.32);
  backdrop-filter: blur(8px);
}
.aw-sm-pill:hover,
.aw-sm-pill:focus-visible {
  background: rgba(18, 28, 44, 0.94);
  outline: 2px solid #93d5ff;
  outline-offset: 2px;
}
.aw-sm-panel {
  box-sizing: border-box;
  pointer-events: auto;
  width: 308px;
  max-width: calc(100dvw - 28px);
  max-height: calc(100dvh - 180px);
  overflow-y: auto;
  border: 1px solid rgba(176, 222, 255, 0.34);
  border-radius: 12px;
  background: rgba(10, 16, 26, 0.93);
  color: #f0f6ff;
  padding: 12px;
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.45);
  backdrop-filter: blur(10px);
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.aw-sm-panel[hidden] {
  display: none;
}
.aw-sm-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.aw-sm-title {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
  color: #f4f9ff;
}
.aw-sm-btn {
  appearance: none;
  border: 1px solid rgba(190, 224, 255, 0.38);
  border-radius: 7px;
  background: rgba(255, 255, 255, 0.09);
  color: #f0f6ff;
  font: inherit;
  font-size: 11px;
  padding: 4px 9px;
  cursor: pointer;
}
.aw-sm-btn:hover,
.aw-sm-btn:focus-visible {
  background: rgba(255, 255, 255, 0.2);
  outline: 2px solid #93d5ff;
  outline-offset: 1px;
}
.aw-sm-btn[aria-pressed="true"],
.aw-sm-btn[aria-checked="true"] {
  background: rgba(56, 152, 236, 0.34);
  border-color: #93d5ff;
  color: #ffffff;
}
.aw-sm-badge {
  border: 1px solid rgba(176, 222, 255, 0.28);
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.06);
  padding: 6px 8px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.aw-sm-badge-title {
  font-size: 11px;
  font-weight: 600;
  color: #b7e2ff;
}
.aw-sm-badge[data-kind="oneill-hall"] .aw-sm-badge-title {
  color: #86efac;
}
.aw-sm-badge[data-kind="vacuum"] .aw-sm-badge-title,
.aw-sm-badge[data-kind="wrecked"] .aw-sm-badge-title {
  color: #fcd34d;
}
.aw-sm-badge-detail {
  font-size: 11px;
  color: #c8def5;
}
.aw-sm-habitat-strip {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
  margin-top: 3px;
}
.aw-sm-atmo-pill,
.aw-sm-strip-pill {
  display: inline-flex;
  align-items: center;
  border: 1px solid rgba(176, 222, 255, 0.34);
  border-radius: 999px;
  background: rgba(12, 34, 56, 0.92);
  color: #e2f2ff;
  font-size: 10px;
  font-weight: 600;
  padding: 2px 7px;
}
.aw-sm-atmo-pill[data-atmosphere="vacuum"],
.aw-sm-atmo-pill[data-atmosphere="wrecked"] {
  border-color: rgba(252, 211, 77, 0.68);
  background: rgba(92, 52, 6, 0.92);
  color: #fef3c7;
}
.aw-sm-soundscape {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 6px 8px;
  border-radius: 8px;
  border: 1px solid rgba(176, 222, 255, 0.24);
  background: rgba(15, 23, 42, 0.84);
}
.aw-sm-soundscape-head {
  font-size: 11px;
  font-weight: 600;
  color: #e2f2ff;
}
.aw-sm-layers {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.aw-sm-layer-chip {
  display: inline-flex;
  align-items: center;
  border: 1px solid rgba(147, 197, 253, 0.42);
  border-radius: 999px;
  background: rgba(15, 36, 62, 0.94);
  color: #e2f2ff;
  font-size: 10px;
  font-weight: 600;
  padding: 2px 7px;
}
.aw-sm-layer-chip[data-muted="true"] {
  border-color: rgba(252, 211, 77, 0.65);
  background: rgba(92, 52, 6, 0.92);
  color: #fef3c7;
}
.aw-sm-strip-pill[data-strip="land-strip"] {
  border-color: rgba(134, 239, 172, 0.58);
  background: rgba(10, 56, 32, 0.92);
  color: #dcfce7;
}
.aw-sm-strip-pill[data-strip="window-strip"] {
  border-color: rgba(147, 197, 253, 0.65);
  background: rgba(15, 42, 84, 0.94);
  color: #dbeafe;
}
.aw-sm-strip-pill[hidden] {
  display: none;
}
.aw-sm-section-label {
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #b7d7f4;
}
.aw-sm-presets {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
.aw-sm-preset-btn {
  appearance: none;
  border: 1px solid rgba(190, 224, 255, 0.34);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  color: #f0f6ff;
  font: inherit;
  font-size: 11px;
  padding: 3px 9px;
  cursor: pointer;
}
.aw-sm-preset-btn:hover,
.aw-sm-preset-btn:focus-visible {
  background: rgba(255, 255, 255, 0.18);
  outline: 2px solid #93d5ff;
  outline-offset: 1px;
}
.aw-sm-preset-btn[aria-pressed="true"] {
  background: rgba(37, 99, 235, 0.45);
  border-color: #93d5ff;
  color: #ffffff;
}
.aw-sm-telemetry {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.aw-sm-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border: 1px solid rgba(176, 222, 255, 0.24);
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.06);
  color: #d6e4f2;
  font-size: 10px;
  padding: 2px 6px;
}
.aw-sm-chip[hidden] {
  display: none;
}
.aw-sm-chip[data-active="true"] {
  border-color: rgba(134, 239, 172, 0.55);
  background: rgba(22, 163, 74, 0.24);
  color: #dcfce7;
}
.aw-sm-chip[data-chip="mute"][data-active="true"] {
  border-color: rgba(252, 211, 77, 0.62);
  background: rgba(217, 119, 6, 0.28);
  color: #fef3c7;
}
.aw-sm-live {
  min-height: 14px;
  font-size: 11px;
  color: #bae6fd;
}
.aw-sm-sliders {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.aw-sm-row {
  display: grid;
  grid-template-columns: 1fr auto;
  grid-template-rows: auto auto;
  gap: 2px 8px;
  align-items: center;
}
.aw-sm-row-label {
  font-size: 11px;
  color: #d9ebff;
}
.aw-sm-row-val {
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: #f4f9ff;
}
.aw-sm-range {
  grid-column: 1 / -1;
  width: 100%;
  accent-color: #7cc6ff;
  cursor: pointer;
}
.aw-sm-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  flex-wrap: wrap;
}
html.aw-clean .aw-sm-root,
body.aw-clean .aw-sm-root,
html:has(.aw-ui.aw-clean) .aw-sm-root,
body:has(.aw-ui.aw-clean) .aw-sm-root,
.aw-clean .aw-sm-root {
  display: none;
}
@media (max-width: 720px) {
  .aw-sm-root {
    right: 12px;
    max-width: calc(100dvw - 24px);
  }
  .aw-sm-panel {
    width: min(308px, calc(100dvw - 24px));
  }
  .aw-sm-pill,
  .aw-sm-btn,
  .aw-sm-preset-btn {
    min-height: 36px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .aw-sm-pill,
  .aw-sm-btn,
  .aw-sm-preset-btn {
    transition: none;
  }
}
@media (forced-colors: active) {
  .aw-sm-root {
    forced-color-adjust: auto;
  }
  .aw-sm-panel,
  .aw-sm-badge,
  .aw-sm-chip,
  .aw-sm-chip[data-active="true"],
  .aw-sm-chip[data-chip="mute"][data-active="true"],
  .aw-sm-atmo-pill,
  .aw-sm-atmo-pill[data-atmosphere="vacuum"],
  .aw-sm-atmo-pill[data-atmosphere="wrecked"],
  .aw-sm-strip-pill,
  .aw-sm-strip-pill[data-strip="land-strip"],
  .aw-sm-strip-pill[data-strip="window-strip"],
  .aw-sm-soundscape,
  .aw-sm-layer-chip,
  .aw-sm-layer-chip[data-muted="true"] {
    background: Canvas;
    color: CanvasText;
    border-color: CanvasText;
  }
  .aw-sm-title,
  .aw-sm-badge-title,
  .aw-sm-badge[data-kind="oneill-hall"] .aw-sm-badge-title,
  .aw-sm-badge[data-kind="vacuum"] .aw-sm-badge-title,
  .aw-sm-badge[data-kind="wrecked"] .aw-sm-badge-title,
  .aw-sm-badge-detail,
  .aw-sm-soundscape-head,
  .aw-sm-section-label,
  .aw-sm-live,
  .aw-sm-row-label,
  .aw-sm-row-val {
    color: CanvasText;
  }
  .aw-sm-pill,
  .aw-sm-pill:hover:not(:disabled),
  .aw-sm-pill:focus-visible,
  .aw-sm-btn,
  .aw-sm-btn:hover:not(:disabled),
  .aw-sm-btn:focus-visible,
  .aw-sm-preset-btn,
  .aw-sm-preset-btn:hover:not(:disabled),
  .aw-sm-preset-btn:focus-visible {
    background: ButtonFace;
    color: ButtonText;
    border-color: ButtonText;
  }
  .aw-sm-pill:disabled,
  .aw-sm-btn:disabled,
  .aw-sm-preset-btn:disabled {
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-sm-btn[aria-pressed="true"],
  .aw-sm-btn[aria-pressed="true"]:hover:not(:disabled),
  .aw-sm-btn[aria-checked="true"],
  .aw-sm-btn[aria-checked="true"]:hover:not(:disabled),
  .aw-sm-preset-btn[aria-pressed="true"],
  .aw-sm-preset-btn[aria-pressed="true"]:hover:not(:disabled) {
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
  .aw-sm-pill:focus-visible,
  .aw-sm-btn:focus-visible,
  .aw-sm-preset-btn:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`;function A(e){if(typeof e==`function`)try{e()}catch{}}function le(e){let t=O.get(e)??0;if(O.set(e,t+1),t===0&&e.head&&typeof e.createElement==`function`)try{if(!e.getElementById(D)){let t=e.createElement(`style`);t.id=D,t.textContent=k,e.head.appendChild(t)}}catch{}let n=!1;return()=>{if(n)return;n=!0;let t=O.get(e)??0;if(t<=1){O.delete(e);try{e.getElementById(D)?.remove()}catch{}}else O.set(e,t-1)}}function j(e,t,n){if(e&&typeof e.dispatchEvent==`function`)try{typeof CustomEvent==`function`?e.dispatchEvent(new CustomEvent(t,{detail:n})):e.dispatchEvent({type:t,detail:n})}catch{}}function ue(e){try{return e?.localStorage??(typeof localStorage<`u`?localStorage:null)}catch{return null}}function M(t,u={}){let d=u&&typeof u==`object`&&!Array.isArray(u)?u:{},f=Object.hasOwn(d,`doc`)&&d.doc!==void 0?d.doc:typeof document<`u`?document:null,p=Object.hasOwn(d,`win`)&&d.win!==void 0?d.win:typeof window<`u`?window:null,m=Object.hasOwn(d,`storage`)&&d.storage!==void 0?d.storage:ue(p),b=Object.hasOwn(d,`resolveDirector`)&&typeof d.resolveDirector==`function`?d.resolveDirector:()=>{if(!p)return null;let e=p[o];return e&&typeof e==`object`?e:null},S=Object.hasOwn(d,`copyText`)&&typeof d.copyText==`function`?d.copyText:void 0,ae=(!Object.hasOwn(d,`mountHud`)||d.mountHud!==!1)&&f!=null,C=!1,w=!1,T=!1,E=!1,D=(()=>{try{return t.readLiveView?.()?.pos??t.readCurrentView?.()?.pos??null}catch{return null}})(),O=y(m),k=x(t.spec,D),M=re(t.spec,D),N=te(t.spec,k),de=(()=>{try{let e=b()?.getStatus?.();return e&&typeof e==`object`?e:null}catch{return null}})(),P=``,fe=null,F=null,I=null,L=null,R=null,z=null,B=null,V=null,H=null,U=null,W=null,G=null,K=null,q=null,J=null,Y=null,X=null,pe=new Map,me=new Map,he=new Map,Z=new Map,ge=()=>{let e=de;if(!e)try{let t=b()?.getStatus?.();t&&typeof t==`object`&&(e=t)}catch{}return v(e,O.muted)},_e=()=>{if(C||!L)return;L.setAttribute(`aria-expanded`,String(w));let e=Math.round(O.master*100);if(L.textContent=O.muted?`Mixer · Muted · ${M.shortLabel} (Alt+Shift+4)`:`Mixer · ${e}% · ${M.shortLabel} (Alt+Shift+4)`,z&&B&&V&&(z.dataset.kind=M.kind,B.textContent=M.label,V.textContent=M.detail),H&&U&&W){H.dataset.atmosphere=k.atmosphereMode,H.dataset.strip=k.stripKind,U.dataset.atmosphere=k.atmosphereMode,U.textContent=k.atmosphereLabel;let e=k.stripKind!==`open-ring`;W.hidden=!e,W.dataset.strip=k.stripKind,W.textContent=e?k.stripLabel:``}if(G&&K&&f&&typeof f.createElement==`function`){if(G.textContent=N.mutedReason?`${N.profileLabel} · ${N.mutedReason}`:`Generator Soundscape: ${N.profileLabel}`,K.textContent=``,N.layers.length===0){let e=f.createElement(`span`);e.className=`aw-sm-layer-chip`,e.dataset.muted=`true`,e.textContent=N.mutedReason??`Silent`,K.appendChild(e)}else for(let e of N.layers){let t=f.createElement(`span`);t.className=`aw-sm-layer-chip`,t.dataset.layer=e,t.textContent=e,K.appendChild(t)}}for(let e of ge()){let t=me.get(e.id);t&&(t.dataset.active=String(e.active),t.hidden=(e.id===`builders-gate`||e.id===`transit`||e.id===`soaring`||e.id===`excavation`||e.id===`cave-drip`||e.id===`aurora-choir`||e.id===`tidal-estuary`||e.id===`redwood-canopy`||e.id===`obsidian-steppe`||e.id===`coral-lagoon`||e.id===`salar-saltflats`)&&!e.active,t.textContent=e.id===`mute`?e.label:`${e.label}: ${e.detail}`)}for(let e of c){let t=pe.get(e.id);t&&t.setAttribute(`aria-pressed`,String(O.preset===e.id))}for(let e of s){let t=O[e.id],n=Math.round(t*100),r=he.get(e.id);r&&(r.value=String(n));let i=Z.get(e.id);i&&(i.textContent=`${n}%`)}Y&&(Y.setAttribute(`aria-pressed`,String(O.muted)),Y.textContent=O.muted?`Unmute All`:`Mute All`),X&&(X.setAttribute(`aria-checked`,String(O.mono)),X.textContent=O.mono?`Mono: On`:`Mono: Off`),J&&(J.textContent=P)},ve=e=>{if(!T){T=!0;try{ie(O,b(),{syncMuted:e})}finally{T=!1}}},Q=(e,t=!1)=>{if(C)return O;let r=O.muted;if(O=_(e),ee(m,O),ve(r!==O.muted),t){E=!0;try{j(f,i,{monoAudio:O.mono})}finally{E=!1}}return _e(),j(f,n,{expanded:w,state:O,environment:M,habitatStatus:k}),O},ye=e=>{if(C)return O;let t=h(e);return t?(P=`Applied ${t.label} preset`,Q(g(O,e))):O},be=()=>ne({state:O,environment:M,habitatStatus:k,soundscape:N,telemetry:ge()}),xe=async()=>{if(C)return!1;let e=be(),t=!1;if(typeof S==`function`)try{await S(e),t=!0}catch{t=!1}else if(typeof navigator<`u`&&navigator.clipboard?.writeText)try{await navigator.clipboard.writeText(e),t=!0}catch{t=!1}if(!t&&f&&typeof f.createElement==`function`){let n=f.createElement(`textarea`);n.value=e,n.setAttribute(`readonly`,``),n.style&&(n.style.position=`fixed`,n.style.opacity=`0`),(f.body??f.documentElement)?.appendChild?.(n);try{n.select?.(),t=!!f.execCommand?.(`copy`)}catch{t=!1}finally{n.remove?.()}}return C||(P=t?`Copied mix preset snapshot to clipboard.`:`Unable to copy mix preset snapshot to clipboard.`,J&&(J.textContent=P),q&&(q.textContent=t?`Snapshot Copied`:`Copy Failed`,F!==null&&clearTimeout(F),F=setTimeout(()=>{F=null,!C&&q&&(q.textContent=`Copy Mix Snapshot`)},1800),F.unref?.())),t},Se=e=>{C||(w=!!e,R&&(R.hidden=!w),L&&L.setAttribute(`aria-expanded`,String(w)),j(f,n,{expanded:w,state:O,environment:M,habitatStatus:k}))},Ce=()=>(Se(!w),w),we=e=>{let t=e,n=t.code===`KeyH`&&!t.altKey&&!t.shiftKey&&!t.ctrlKey&&!t.metaKey;t.code!==`Escape`&&t.key!==`Escape`&&!n&&!se(t,f)&&e.stopPropagation()};if(ae&&f&&typeof f.createElement==`function`){fe=le(f),I=f.createElement(`div`),I.className=`aw-sm-root`,I.dataset.panel=`sound-mixer`,I.setAttribute(`role`,`region`),I.setAttribute(`aria-label`,`Soundscape and acoustic mixer`),L=f.createElement(`button`),L.type=`button`,L.className=`aw-sm-pill`,L.setAttribute(`aria-expanded`,`false`),L.addEventListener(`click`,()=>Ce()),R=f.createElement(`div`),R.className=`aw-sm-panel`,R.hidden=!0;let t=f.createElement(`div`);t.className=`aw-sm-head`;let n=f.createElement(`h2`);n.className=`aw-sm-title`,n.textContent=`Soundscape & Acoustic Mixer`;let r=f.createElement(`button`);r.type=`button`,r.className=`aw-sm-btn`,r.textContent=`Close`,r.addEventListener(`click`,()=>{Se(!1),!e(f)&&!oe(f)&&L?.focus?.()}),t.appendChild(n),t.appendChild(r),z=f.createElement(`div`),z.className=`aw-sm-badge`,z.dataset.kind=M.kind,B=f.createElement(`span`),B.className=`aw-sm-badge-title`,V=f.createElement(`span`),V.className=`aw-sm-badge-detail`,H=f.createElement(`div`),H.className=`aw-sm-habitat-strip`,H.dataset.atmosphere=k.atmosphereMode,H.dataset.strip=k.stripKind,H.setAttribute(`aria-label`,`Habitat acoustic status`),U=f.createElement(`span`),U.className=`aw-sm-atmo-pill`,U.dataset.atmosphere=k.atmosphereMode,W=f.createElement(`span`),W.className=`aw-sm-strip-pill`,W.dataset.strip=k.stripKind,H.appendChild(U),H.appendChild(W),z.appendChild(B),z.appendChild(V),z.appendChild(H);let i=f.createElement(`div`);i.className=`aw-sm-soundscape`,i.dataset.smSoundscape=`true`,i.setAttribute(`aria-label`,`Active generator procedural audio layers`),G=f.createElement(`span`),G.className=`aw-sm-soundscape-head`,K=f.createElement(`div`),K.className=`aw-sm-layers`,K.dataset.smLayers=`true`,i.appendChild(G),i.appendChild(K);let a=f.createElement(`div`);a.className=`aw-sm-telemetry`,a.setAttribute(`aria-label`,`Active audio engines`);for(let e of ge()){let t=f.createElement(`span`);t.className=`aw-sm-chip`,t.dataset.chip=e.id,t.dataset.active=String(e.active),me.set(e.id,t),a.appendChild(t)}let o=f.createElement(`span`);o.className=`aw-sm-section-label`,o.textContent=`Acoustic Presets`;let u=f.createElement(`div`);u.className=`aw-sm-presets`,u.setAttribute(`role`,`group`),u.setAttribute(`aria-label`,`Acoustic presets`);for(let e of c){let t=f.createElement(`button`);t.type=`button`,t.className=`aw-sm-preset-btn`,t.dataset.preset=e.id,t.title=e.description,t.textContent=e.shortLabel,t.setAttribute(`aria-label`,`${e.label}: ${e.description}`),t.setAttribute(`aria-pressed`,String(O.preset===e.id)),t.addEventListener(`click`,()=>{ye(e.id)}),pe.set(e.id,t),u.appendChild(t)}J=f.createElement(`div`),J.className=`aw-sm-live`,J.setAttribute(`role`,`status`),J.setAttribute(`aria-live`,`polite`);let d=f.createElement(`div`);d.className=`aw-sm-sliders`;for(let e of s){let t=f.createElement(`div`);t.className=`aw-sm-row`;let n=`aw-sm-range-${e.id}`,r=f.createElement(`label`);r.className=`aw-sm-row-label`,r.htmlFor=n,r.textContent=e.label;let i=f.createElement(`span`);i.className=`aw-sm-row-val`;let a=f.createElement(`input`);a.id=n,a.type=`range`,a.className=`aw-sm-range`,a.min=`0`,a.max=`100`,a.step=`1`,a.setAttribute(`aria-label`,`${e.label} volume`),a.addEventListener(`input`,()=>{let t=Number(a.value)/100;Q({...O,[e.id]:t})}),he.set(e.id,a),Z.set(e.id,i),t.appendChild(r),t.appendChild(i),t.appendChild(a),d.appendChild(t)}let p=f.createElement(`div`);p.className=`aw-sm-actions`,Y=f.createElement(`button`),Y.type=`button`,Y.className=`aw-sm-btn`,Y.addEventListener(`click`,()=>{Q({...O,muted:!O.muted})}),X=f.createElement(`button`),X.type=`button`,X.className=`aw-sm-btn`,X.setAttribute(`role`,`switch`),X.addEventListener(`click`,()=>{Q({...O,mono:!O.mono},!0)});let m=f.createElement(`button`);m.type=`button`,m.className=`aw-sm-btn`,m.textContent=`Reset`,m.addEventListener(`click`,()=>{P=`Reset to Explorer Balanced preset`,Q({...l},!0)}),q=f.createElement(`button`),q.type=`button`,q.className=`aw-sm-btn`,q.setAttribute(`data-sm-action`,`copy-snapshot`),q.textContent=`Copy Mix Snapshot`,q.addEventListener(`click`,()=>{xe()}),p.appendChild(Y),p.appendChild(X),p.appendChild(m),p.appendChild(q),R.appendChild(t),R.appendChild(z),R.appendChild(i),R.appendChild(a),R.appendChild(o),R.appendChild(u),R.appendChild(d),R.appendChild(p),R.appendChild(J),I.appendChild(L),I.appendChild(R),I.addEventListener(`keydown`,we),(f.body??f.documentElement)?.appendChild(I)}let Te=t=>{if(C)return;let n=t;w&&ce(n,f,I)?(n.preventDefault?.(),n.stopPropagation?.(),Se(!1),!e(f)&&!oe(f)&&L?.focus?.()):se(n,f)&&(n.preventDefault?.(),Ce())};p?.addEventListener?.(`keydown`,Te,!0);let Ee=new WeakSet,$=e=>{if(C||E||Ee.has(e))return;Ee.add(e);let t=e?.detail;if(!t||typeof t!=`object`||Array.isArray(t))return;let n=t,r=Object.hasOwn(n,`preferences`)?n.preferences:void 0,i=r&&typeof r==`object`&&!Array.isArray(r)?r:null,a=i&&Object.hasOwn(i,`monoAudio`)?i.monoAudio:null,o=Object.hasOwn(n,`monoAudio`)?n.monoAudio:null,s=typeof a==`boolean`?a:typeof o==`boolean`?o:null;s!==null&&s!==O.mono&&Q({...O,mono:s},!1)};f?.addEventListener?.(r,$,{passive:!0}),f?.addEventListener?.(i,$,{passive:!0}),p&&p!==f&&(p.addEventListener?.(r,$,{passive:!0}),p.addEventListener?.(i,$,{passive:!0}));let De=new WeakSet,Oe=e=>{if(C||De.has(e))return;De.add(e);let t=e?.detail;t&&typeof t==`object`&&!Array.isArray(t)&&(de=t),T||(ve(!0),_e())};f?.addEventListener?.(a,Oe,{passive:!0}),p&&p!==f&&p.addEventListener?.(a,Oe,{passive:!0});let ke=e=>{let r=x(t.spec,D),i=re(t.spec,D),a=te(t.spec,r),o=r.atmosphereMode!==k.atmosphereMode||r.stripKind!==k.stripKind||r.stripLabel!==k.stripLabel||i.kind!==M.kind||i.detail!==M.detail||a.generatorId!==N.generatorId||a.mutedReason!==N.mutedReason;k=r,M=i,N=a,o&&(_e(),e&&j(f,n,{expanded:w,state:O,environment:M,habitatStatus:k,soundscape:N}))},Ae=t.sim?.on(`view`,e=>{!C&&e?.pos&&(D=e.pos,ke(!0))}),je=t.onRingChange?.(()=>{if(!C){try{D=t.readLiveView?.()?.pos??t.readCurrentView?.()?.pos??null}catch{D=null}k=x(t.spec,D),M=re(t.spec,D),N=te(t.spec,k),_e(),j(f,n,{expanded:w,state:O,environment:M,habitatStatus:k,soundscape:N})}});return ve(!0),_e(),j(f,n,{expanded:w,state:O,environment:M,habitatStatus:k}),{get expanded(){return w&&!C},getState:()=>O,getEnvironment:()=>M,getHabitatStatus:()=>k,getGeneratorSoundscape:()=>N,getTelemetry:()=>ge(),getMixSnapshotText:be,copyMixSnapshot:xe,setChannel(e,t){return Q({...O,[e]:t})},applyPreset:ye,setMono(e){return Q({...O,mono:!!e},!0)},setMuted(e){return Q({...O,muted:!!e})},resetDefaults(){return Q({...l},!0)},setExpanded:Se,toggleExpanded:Ce,stop(){C||(C=!0,w=!1,F!==null&&(clearTimeout(F),F=null),A(Ae),A(je),A(()=>p?.removeEventListener?.(`keydown`,Te,!0)),A(()=>f?.removeEventListener?.(r,$)),A(()=>f?.removeEventListener?.(i,$)),A(()=>p?.removeEventListener?.(r,$)),A(()=>p?.removeEventListener?.(i,$)),A(()=>f?.removeEventListener?.(a,Oe)),A(()=>p?.removeEventListener?.(a,Oe)),A(()=>I?.removeEventListener?.(`keydown`,we)),A(()=>I?.remove?.()),I=null,L=null,R=null,z=null,B=null,V=null,H=null,U=null,W=null,G=null,K=null,q=null,J=null,pe.clear(),me.clear(),he.clear(),Z.clear(),A(fe),fe=null)}}}export{M as attachSoundMixer};