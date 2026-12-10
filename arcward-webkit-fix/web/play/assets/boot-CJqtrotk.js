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
var e=`/_/w/directory`,t=[{id:`all`,label:`All`},{id:`open-rings`,label:`Open Rings`},{id:`oneill-cylinders`,label:`O'Neill Cylinders`},{id:`with-activity`,label:`With Activity`}],n={"ring-v1":`Standard Open Ring`,"oneill-habitat-v1":`O'Neill Habitat`,"oneill-banded-v1":`O'Neill Island Three`,"archipelago-v1":`Archipelago`,"canyon-rift-v1":`Canyon Rift`,"alpine-fjord-v1":`Alpine Fjord`,"terraced-garden-v1":`Terraced Garden`,"volcanic-caldera-v1":`Volcanic Caldera`,"coral-atoll-v1":`Coral Atoll`,"desert-dunes-v1":`Desert Dunes`,"glacial-icecap-v1":`Glacial Icecap`,"glacial-lagoons-v1":`Glacial Lagoons`,"karst-towers-v1":`Karst Towers`,"braided-delta-v1":`Braided Delta`,"fist-of-god-v1":`Fist-of-God Spire`,"mesa-buttes-v1":`Mesa Buttes`,"badlands-hoodoos-v1":`Badlands Hoodoos`,"basalt-columns-v1":`Basalt Columns`,"salt-flats-v1":`Mirror Salt Flats`,"cloud-forest-v1":`Cloud Forest`,"sea-stacks-v1":`Sea Stacks`,"limestone-cenotes-v1":`Limestone Cenotes`,"mangrove-deltas-v1":`Mangrove Deltas`,"obsidian-steppes-v1":`Obsidian Steppes`,"bioluminescent-fjords-v1":`Bioluminescent Fjords`,"redwood-calderas-v1":`Redwood Calderas`},r=[{token:`oneill-banded`,id:`oneill-banded-v1`},{token:`island-three-banded`,id:`oneill-banded-v1`},{token:`oneill-habitat`,id:`oneill-habitat-v1`},{token:`bioluminescent-fjord`,id:`bioluminescent-fjords-v1`},{token:`bioluminescent`,id:`bioluminescent-fjords-v1`},{token:`redwood-caldera`,id:`redwood-calderas-v1`},{token:`redwood`,id:`redwood-calderas-v1`},{token:`sea-stack`,id:`sea-stacks-v1`},{token:`cenote`,id:`limestone-cenotes-v1`},{token:`mangrove`,id:`mangrove-deltas-v1`},{token:`obsidian`,id:`obsidian-steppes-v1`},{token:`karst`,id:`karst-towers-v1`},{token:`delta`,id:`braided-delta-v1`},{token:`fjord`,id:`alpine-fjord-v1`},{token:`canyon`,id:`canyon-rift-v1`},{token:`atoll`,id:`coral-atoll-v1`},{token:`caldera`,id:`volcanic-caldera-v1`},{token:`dune`,id:`desert-dunes-v1`},{token:`lagoon`,id:`glacial-lagoons-v1`},{token:`glacial`,id:`glacial-icecap-v1`},{token:`icecap`,id:`glacial-icecap-v1`},{token:`terrace`,id:`terraced-garden-v1`},{token:`archipelago`,id:`archipelago-v1`},{token:`fist-of-god`,id:`fist-of-god-v1`},{token:`fist`,id:`fist-of-god-v1`},{token:`hoodoo`,id:`badlands-hoodoos-v1`},{token:`badlands`,id:`badlands-hoodoos-v1`},{token:`mesa`,id:`mesa-buttes-v1`},{token:`basalt`,id:`basalt-columns-v1`},{token:`salt`,id:`salt-flats-v1`},{token:`tepui`,id:`cloud-forest-v1`},{token:`cloud-forest`,id:`cloud-forest-v1`}];function i(e){let t=typeof e==`string`&&e.trim()?e.trim().toLowerCase():`ring-v1`;if(Object.hasOwn(n,t)){let e=n[t];if(e)return e}return t.replace(/-v\d+$/i,``).split(`-`).filter(Boolean).map(e=>e.charAt(0).toUpperCase()+e.slice(1)).join(` `)||t}function a(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function o(e){for(let t=0;t<e.length;t++){let n=e.charCodeAt(t);if(n<=31||n===127||n>=128&&n<=159)return!0}return!1}function s(e,t){let n=a(t,`generator`)??a(t,`generatorId`)??a(t,`generator_id`),o=typeof n==`string`&&/^[a-z0-9][a-z0-9-]{0,47}$/i.test(n.trim())?n.trim().toLowerCase():null,s=a(t,`ends`),c=typeof s==`string`?s.trim().toLowerCase():null,l=a(t,`bands`),u=typeof l==`number`&&Number.isFinite(l)?Math.floor(l):null,d=a(t,`radiusM`),f=a(t,`radius_m`),p=typeof d==`number`&&Number.isFinite(d)?d:typeof f==`number`&&Number.isFinite(f)?f:null,m=a(t,`habitatClass`)??a(t,`habitat_class`),h=m===`Open Ring`||m===`Island Three`||m===`Deep Cylinder`?m:null,g=c===`caps`||h===`Island Three`||h===`Deep Cylinder`||o===`oneill-habitat-v1`||o===`oneill-banded-v1`,_=o;if(!_){if(/(?:^|-)deep-cylinder(?:-|$)/.test(e))g=!0,_=`oneill-habitat-v1`;else if(/(?:^|-)(?:island-three-banded|oneill-banded)(?:-|$)/.test(e))g=!0,_=`oneill-banded-v1`;else if(/(?:^|-)(?:island-three|oneill|cylinder)(?:-|$)/.test(e))g=!0,_=e.includes(`banded`)?`oneill-banded-v1`:`oneill-habitat-v1`;else{let t=r.find(t=>e.includes(t.token));_=t?t.id:`ring-v1`}}let v;return v=h||(g?u!==null&&u>1||_===`oneill-banded-v1`||e.includes(`island-three`)?`Island Three`:p!==null&&p>=6e3||/(?:^|-)deep-cylinder(?:-|$)/.test(e)?`Deep Cylinder`:`Island Three`:`Open Ring`),{habitatClass:v,generatorId:_,generatorLabel:i(_),isCylinder:v!==`Open Ring`}}function c(e,t={}){if(!Array.isArray(e))return[];let n=t&&typeof t==`object`&&!Array.isArray(t)?t:{},r=n.filter??`all`,i=typeof n.query==`string`?n.query.trim().toLowerCase():``;return e.filter(e=>!e||typeof e!=`object`||r===`open-rings`&&e.isCylinder||r===`oneill-cylinders`&&!e.isCylinder||r===`with-activity`&&!e.hasAgentActivity&&e.worldOpCount+e.editOpCount<=0?!1:!i||[e.ringKey,e.habitatClass,e.generatorId,e.generatorLabel,e.hasAgentActivity?`ai agent explorers`:``].join(` `).toLowerCase().includes(i))}function l(e,t){let n=d(e);if(!n)return null;let r=typeof t==`string`?t.trim().replace(/\/+$/,``):``;return`node tools/mcp-explorer/src/cli.ts explore --url ${/^https?:\/\/[a-z0-9.-]+(?::\d{1,5})?$/i.test(r)?r:`https://arcward.app`}/mcp --ring ${n} --world-mode shared`}function u(e){return typeof e==`string`?e===`/w`||e.startsWith(`/w/`):!1}function d(e){if(typeof e!=`string`)return null;let t=e.trim().toLowerCase().replace(/[^a-z0-9_-]+/g,`-`).replace(/_+/g,`-`).replace(/-+/g,`-`).replace(/^-+|-+$/g,``);return t.length===0||t.length>64?null:t}function f(e){if(typeof e!=`string`||e.length===0||!e.startsWith(`/`)||e.startsWith(`//`)||e.includes(`\\`)||o(e))return!1;let t=e.indexOf(`?`);return!(t>=0?e.slice(0,t):e).includes(`:`)}function p(e){let t=d(e);if(!t)return null;let n=`/w/${t}?flags=live-presence,explorer-avatars,shared-edits`;return f(n)?n:null}function m(e){return typeof e!=`number`||!Number.isFinite(e)||e<0?0:Math.floor(e)}function h(e){let t=null;if(Array.isArray(e))t=e;else if(e&&typeof e==`object`){let n=e;t=a(n,`worlds`)??a(n,`items`)??a(n,`rings`)??null}if(!Array.isArray(t))return[];let n=new Map;for(let e=0;e<t.length&&n.size<200;e++){if(!Object.hasOwn(t,e))continue;let r=t[e];if(!r||typeof r!=`object`||Array.isArray(r))continue;let i=r,o=d(a(i,`ringKey`)??a(i,`ring_key`)??a(i,`ring`));if(!o)continue;let c=m(a(i,`lastActivityMs`)??a(i,`last_activity_ms`)??a(i,`lastActiveMs`)),l=a(i,`lastActiveAt`);if(c===0&&typeof l==`string`){let e=Date.parse(l);Number.isFinite(e)&&e>0&&(c=Math.floor(e))}let u=s(o,i),f=m(a(i,`agentOpCount`)??a(i,`agent_op_count`)),p={ringKey:o,worldOpCount:m(a(i,`worldOpCount`)??a(i,`world_op_count`)),editOpCount:m(a(i,`editOpCount`)??a(i,`edit_op_count`)),regionCount:m(a(i,`regionCount`)??a(i,`region_count`)),lastActivityMs:c,hasAgentActivity:!!(a(i,`hasAgentActivity`)??a(i,`has_agent_activity`))||f>0,agentOpCount:f,habitatClass:u.habitatClass,generatorId:u.generatorId,generatorLabel:u.generatorLabel,isCylinder:u.isCylinder},h=n.get(o);(!h||p.lastActivityMs>h.lastActivityMs)&&n.set(o,p)}return[...n.values()].sort((e,t)=>t.lastActivityMs-e.lastActivityMs||t.worldOpCount+t.editOpCount-(e.worldOpCount+e.editOpCount)||e.ringKey.localeCompare(t.ringKey))}function g(e,t=Date.now()){if(!Number.isFinite(e)||e<=0||!Number.isFinite(t))return`recently`;let n=Math.max(0,Math.floor((t-e)/1e3));return n<60?`just now`:n<3600?`${Math.floor(n/60)}m ago`:n<86400?`${Math.floor(n/3600)}h ago`:`${Math.floor(n/86400)}d ago`}function _(t){if(typeof t!=`string`)return e;let n=t.trim();if(!n||o(n))return e;if(f(n))return n;try{let e=new URL(n);if(e.protocol===`https:`||e.protocol===`http:`)return n}catch{}return e}async function v(e={}){let t=e&&typeof e==`object`&&!Array.isArray(e)?e:{},n=typeof t.fetchFn==`function`?t.fetchFn:typeof fetch==`function`?fetch:void 0;if(!n)return{ok:!1,error:`Network unavailable in this environment.`};let r=_(t.endpoint),i=typeof t.limit==`number`&&Number.isFinite(t.limit)?t.limit:20,a=Math.max(1,Math.min(50,Math.floor(i))),o=`${r}${r.includes(`?`)?`&`:`?`}limit=${a}`;try{let e=await n(o,{method:`GET`,headers:{Accept:`application/json`},signal:t.signal});if(!e.ok){try{e.body?.cancel?.().catch(()=>{})}catch{}return{ok:!1,status:e.status,error:`Directory unavailable (HTTP ${e.status}).`}}return{ok:!0,entries:h(await e.json())}}catch(e){return e&&typeof e==`object`&&e.name===`AbortError`?{ok:!1,error:`Request cancelled.`}:{ok:!1,error:`Could not reach the shared-worlds directory.`}}}function y(e){if(!e||typeof e!=`object`)return!1;let t=e;if(t.nodeType===3&&t.parentElement)return y(t.parentElement);if(t.isContentEditable===!0)return!0;if(typeof t.contentEditable==`string`){let e=t.contentEditable.trim().toLowerCase();if(e===``||e===`true`||e===`plaintext-only`)return!0}if(typeof t.tagName==`string`){let e=t.tagName.toUpperCase();if(e===`INPUT`||e===`TEXTAREA`||e===`SELECT`)return!0}if(typeof t.getAttribute==`function`)try{let e=t.getAttribute(`contenteditable`);if(e!==null&&e.trim().toLowerCase()!==`false`)return!0;let n=t.getAttribute(`role`)?.trim().toLowerCase();if(n===`textbox`||n===`searchbox`||n===`combobox`)return!0}catch{}return!1}function b(e,t){if(y(e?.target))return!0;if(typeof e?.composedPath==`function`)try{let t=e.composedPath();if(y(t[0]))return!0;for(let e=1;e<t.length;e++)if(y(t[e]))return!0}catch{}if(t)try{if(y(t.activeElement))return!0}catch{}return!1}function x(e){if(!e)return!1;try{if(e.documentElement?.classList?.contains?.(`aw-clean`)||e.body?.classList?.contains?.(`aw-clean`))return!0}catch{}try{if(typeof e.querySelector==`function`&&(e.querySelector(`.aw-ui.aw-clean`)!=null||e.querySelector(`.aw-clean`)!=null))return!0}catch{}return!1}var S=`dialog[open], [aria-modal="true"]:not([hidden])`;function C(e,t){if(!e)return!1;if(t&&typeof e.querySelectorAll==`function`)try{let n=e.querySelectorAll(S);for(let e=0;e<n.length;e++)if(n[e]!==t)return!0;return!1}catch{}if(typeof e.querySelector==`function`)try{let n=e.querySelector(S);return n!=null&&n!==t}catch{return!1}return!1}function ee(e,t){return!(!e||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||!e.altKey||!e.shiftKey||e.ctrlKey||e.metaKey||e.code!==`Digit7`||b(e,t)||t&&(C(t)||x(t)))}function te(e,t,n){return!(!e||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||e.altKey||e.shiftKey||e.ctrlKey||e.metaKey||e.code!==`Escape`&&e.key!==`Escape`||b(e,t)||t&&(C(t,n)||x(t)))}var ne=`arcward:shared-directory-status`,w=`aw-shared-directory-styles`,T=new WeakMap;function re(e){let t=T.get(e)??0;if(T.set(e,t+1),e.getElementById(w))return;let n=e.createElement(`style`);n.id=w,n.textContent=`
.aw-sd-host {
  position: fixed;
  top: 60px;
  left: 50%;
  transform: translateX(-50%);
  max-width: calc(100vw - 24px);
  z-index: 22;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  color: #f0f6fc;
}
body:has(.aw-oneill-pill:not([hidden])) .aw-sd-host,
body:has(.aw-first-light:not([hidden])) .aw-sd-host,
body:has(.aw-live-presence:not([hidden]), .aw-mcpc-trigger:not([hidden])) .aw-sd-host {
  top: 108px;
}
body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])) .aw-sd-host,
body:has(.aw-oneill-pill:not([hidden]), .aw-first-light:not([hidden])):has(.aw-live-presence:not([hidden]), .aw-mcpc-trigger:not([hidden])) .aw-sd-host {
  top: 152px;
}
body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-live-presence:not([hidden]), .aw-mcpc-trigger:not([hidden])) .aw-sd-host {
  top: 196px;
}
html.aw-clean .aw-sd-host,
body.aw-clean .aw-sd-host,
.aw-ui.aw-clean .aw-sd-host,
.aw-clean .aw-sd-host,
body:has(.aw-ui.aw-clean) .aw-sd-host,
html.aw-clean dialog.aw-sd-dialog,
body.aw-clean dialog.aw-sd-dialog,
.aw-ui.aw-clean dialog.aw-sd-dialog,
.aw-clean dialog.aw-sd-dialog,
body:has(.aw-ui.aw-clean) dialog.aw-sd-dialog {
  display: none;
}
.aw-sd-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-height: 36px;
  padding: 6px 12px;
  border-radius: 10px;
  border: 1px solid rgba(118, 184, 255, 0.42);
  background: rgba(11, 18, 32, 0.92);
  color: #f0f6fc;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
}
.aw-sd-pill:hover,
.aw-sd-btn:hover,
.aw-sd-join:hover {
  background: rgba(24, 40, 70, 0.96);
  border-color: rgba(126, 200, 255, 0.78);
}
.aw-sd-pill:focus-visible,
.aw-sd-btn:focus-visible,
.aw-sd-join:focus-visible,
.aw-sd-input:focus-visible,
.aw-sd-search-input:focus-visible,
.aw-sd-filter-chip:focus-visible {
  outline: 2px solid #7ee7ff;
  outline-offset: 2px;
}
.aw-sd-dialog {
  box-sizing: border-box;
  width: min(560px, calc(100vw - 24px));
  max-width: calc(100vw - 24px);
  max-height: min(680px, calc(100vh - 48px));
  margin: auto;
  padding: 16px;
  border-radius: 14px;
  border: 1px solid rgba(118, 184, 255, 0.48);
  background: rgba(10, 16, 28, 0.96);
  color: #f0f6fc;
  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.62);
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  overflow-y: auto;
  overscroll-behavior: contain;
}
.aw-sd-dialog::backdrop {
  background: rgba(4, 8, 16, 0.62);
}
.aw-sd-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 10px;
}
.aw-sd-title {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  color: #f4f8ff;
}
.aw-sd-actions {
  display: flex;
  gap: 8px;
}
.aw-sd-btn,
.aw-sd-join {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 32px;
  padding: 5px 11px;
  border-radius: 8px;
  border: 1px solid rgba(140, 185, 240, 0.38);
  background: rgba(20, 34, 58, 0.94);
  color: #f2f7ff;
  font-size: 12px;
  font-weight: 600;
  text-decoration: none;
  cursor: pointer;
}
.aw-sd-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.aw-sd-primary {
  background: rgba(28, 86, 134, 0.96);
  border-color: #7ee7ff;
  color: #ffffff;
}
.aw-sd-status {
  margin: 0 0 12px;
  color: #c8dcf2;
  font-size: 12px;
  line-height: 1.45;
}
.aw-sd-consent {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;
  padding: 12px;
  border-radius: 10px;
  border: 1px solid rgba(118, 184, 255, 0.3);
  background: rgba(16, 26, 46, 0.88);
  margin-bottom: 12px;
}
.aw-sd-consent[hidden],
.aw-sd-error[hidden],
.aw-sd-controls[hidden] {
  display: none;
}
.aw-sd-controls {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 12px;
  padding: 10px 11px;
  border-radius: 10px;
  border: 1px solid rgba(118, 184, 255, 0.26);
  background: rgba(13, 22, 38, 0.92);
}
.aw-sd-search-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.aw-sd-search-input {
  flex: 1;
  min-width: 0;
  min-height: 32px;
  padding: 5px 10px;
  border-radius: 8px;
  border: 1px solid rgba(140, 185, 240, 0.42);
  background: #070c16;
  color: #f2f7ff;
  font-size: 12px;
}
.aw-sd-search-input::placeholder {
  color: #9db7d8;
}
.aw-sd-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.aw-sd-filter-chip {
  min-height: 28px;
  padding: 3px 10px;
  border-radius: 999px;
  border: 1px solid rgba(140, 185, 240, 0.4);
  background: #14223b;
  color: #f0f6fc;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}
.aw-sd-filter-chip[aria-pressed="true"] {
  background: #075985;
  border-color: #7dd3fc;
  color: #f8fafc;
}
.aw-sd-controls-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 11px;
}
.aw-sd-filter-count {
  color: #c8dcf2;
  font-variant-numeric: tabular-nums;
}
.aw-sd-copy-status {
  color: #bae6fd;
  min-height: 15px;
}
.aw-sd-error {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid rgba(255, 146, 138, 0.55);
  background: rgba(66, 22, 26, 0.9);
  color: #ffdeda;
  font-size: 12px;
  margin-bottom: 12px;
}
.aw-sd-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0 0 14px;
  padding: 0;
  list-style: none;
}
.aw-sd-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid rgba(118, 184, 255, 0.28);
  background: rgba(15, 25, 44, 0.9);
}
.aw-sd-card-main {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
.aw-sd-card-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}
.aw-sd-slug {
  font-size: 13px;
  font-weight: 700;
  color: #f4f9ff;
}
.aw-sd-agent-badge {
  display: inline-block;
  padding: 2px 7px;
  border-radius: 999px;
  background: #0d5266;
  border: 1px solid rgba(94, 242, 255, 0.55);
  color: #e9fdff;
  font-size: 11px;
  font-weight: 600;
}
.aw-sd-habitat-badge,
.aw-sd-gen-badge {
  display: inline-block;
  padding: 2px 7px;
  border-radius: 999px;
  border: 1px solid rgba(140, 185, 240, 0.42);
  background: #162540;
  color: #e8f3ff;
  font-size: 11px;
  font-weight: 600;
}
.aw-sd-habitat-badge[data-habitat="Island Three"],
.aw-sd-habitat-badge[data-habitat="Deep Cylinder"] {
  border-color: #fbbf24;
  background: #35270b;
  color: #fef3c7;
}
.aw-sd-card-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
  flex: none;
}
.aw-sd-copy-mcp {
  background: #075985;
  border-color: #7dd3fc;
  color: #f8fafc;
}
.aw-sd-copy-mcp:hover {
  background: #0369a1;
  border-color: #bae6fd;
}
.aw-sd-empty-filter {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px dashed rgba(140, 185, 240, 0.35);
  background: rgba(15, 25, 44, 0.72);
  color: #d0e2f8;
  font-size: 12px;
}
.aw-sd-meta {
  color: #c2d6ee;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}
.aw-sd-form {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-top: 12px;
  border-top: 1px solid rgba(118, 184, 255, 0.24);
}
.aw-sd-form-label {
  font-size: 12px;
  font-weight: 600;
  color: #e4f0ff;
}
.aw-sd-form-row {
  display: flex;
  gap: 8px;
}
.aw-sd-input {
  flex: 1;
  min-width: 0;
  min-height: 34px;
  padding: 6px 10px;
  border-radius: 8px;
  border: 1px solid rgba(140, 185, 240, 0.42);
  background: rgba(7, 12, 22, 0.94);
  color: #f2f7ff;
  font-size: 13px;
}
.aw-sd-form-msg {
  margin: 0;
  min-height: 16px;
  font-size: 11px;
  color: #ffd3a8;
}
@media (max-width: 600px) {
  .aw-sd-host {
    max-width: calc(100dvw - 20px);
  }
  dialog.aw-sd-dialog,
  .aw-sd-dialog {
    width: calc(100dvw - 24px);
    max-width: calc(100dvw - 24px);
    padding: 12px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .aw-sd-pill,
  .aw-sd-btn,
  .aw-sd-join,
  .aw-sd-filter-chip {
    transition: none;
  }
}
@media (forced-colors: active) {
  .aw-sd-dialog,
  .aw-sd-card,
  .aw-sd-consent,
  .aw-sd-controls,
  .aw-sd-error,
  .aw-sd-empty-filter,
  .aw-sd-agent-badge,
  .aw-sd-habitat-badge,
  .aw-sd-habitat-badge[data-habitat="Island Three"],
  .aw-sd-habitat-badge[data-habitat="Deep Cylinder"],
  .aw-sd-gen-badge {
    forced-color-adjust: auto;
    border: 1px solid CanvasText;
    background: Canvas;
    color: CanvasText;
  }
  .aw-sd-title,
  .aw-sd-status,
  .aw-sd-filter-count,
  .aw-sd-copy-status,
  .aw-sd-slug,
  .aw-sd-meta,
  .aw-sd-form-label,
  .aw-sd-form-msg {
    color: CanvasText;
  }
  .aw-sd-pill,
  .aw-sd-pill:hover,
  .aw-sd-pill:focus-visible,
  .aw-sd-btn,
  .aw-sd-btn:hover,
  .aw-sd-btn:focus-visible,
  .aw-sd-join,
  .aw-sd-join:hover,
  .aw-sd-join:focus-visible,
  .aw-sd-copy-mcp,
  .aw-sd-copy-mcp:hover,
  .aw-sd-copy-mcp:focus-visible,
  .aw-sd-filter-chip,
  .aw-sd-filter-chip:hover,
  .aw-sd-filter-chip:focus-visible {
    forced-color-adjust: auto;
    border: 1px solid ButtonText;
    background: ButtonFace;
    color: ButtonText;
  }
  .aw-sd-primary,
  .aw-sd-primary:hover,
  .aw-sd-primary:focus-visible,
  .aw-sd-filter-chip[aria-pressed="true"],
  .aw-sd-filter-chip[aria-pressed="true"]:hover,
  .aw-sd-filter-chip[aria-pressed="true"]:focus-visible {
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
  .aw-sd-btn:disabled,
  .aw-sd-btn:disabled:hover {
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-sd-input,
  .aw-sd-input:focus-visible,
  .aw-sd-search-input,
  .aw-sd-search-input:focus-visible {
    background: Field;
    color: FieldText;
    border: 1px solid FieldText;
  }
  .aw-sd-input::placeholder,
  .aw-sd-search-input::placeholder {
    color: GrayText;
    opacity: 1;
  }
  .aw-sd-pill:focus-visible,
  .aw-sd-btn:focus-visible,
  .aw-sd-join:focus-visible,
  .aw-sd-copy-mcp:focus-visible,
  .aw-sd-filter-chip:focus-visible,
  .aw-sd-input:focus-visible,
  .aw-sd-search-input:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`,(e.head??e.documentElement??e.body)?.appendChild(n)}function ie(e){let t=(T.get(e)??0)-1;if(t<=0){T.delete(e);try{e.getElementById?.(w)?.remove?.()}catch{}}else T.set(e,t)}function E(e){if(typeof e==`function`)try{e()}catch{}}function ae(e){return e===`all`||e===`open-rings`||e===`oneill-cylinders`||e===`with-activity`}function D(e,t,n){let r=e.createElement(`button`);return r.type=`button`,r.className=n,r.textContent=t,r}function O(e,n={}){let r=n&&typeof n==`object`&&!Array.isArray(n)?n:{},i=r.doc??(typeof document<`u`?document:void 0),a=r.win??(typeof window<`u`?window:void 0),o=typeof r.nowMs==`function`?r.nowMs:()=>Date.now(),s=r.endpoint??`/_/w/directory`,d=r.limit??20,f=typeof r.pathname==`string`?r.pathname:typeof a?.location?.pathname==`string`?a.location.pathname:`/r/`,m=u(f),h=!1,_=m?`idle`:`consent`,y=[],S=`all`,w=``,T=null,O=!1,k=0,A=null,j=null;function M(){return c(y,{filter:S,query:w})}async function oe(e){if(typeof r.copyText==`function`)try{return await r.copyText(e),!0}catch{return!1}try{let t=a?.navigator?.clipboard;if(t&&typeof t.writeText==`function`)return await t.writeText(e),!0}catch{}if(i?.body&&typeof i.execCommand==`function`){let t=i.createElement(`textarea`);try{return t.value=e,t.setAttribute(`readonly`,``),t.setAttribute(`aria-hidden`,`true`),t.style&&(t.style.position=`fixed`,t.style.opacity=`0`,t.style.pointerEvents=`none`),i.body.appendChild(t),t.select?.(),!!i.execCommand(`copy`)}catch{return!1}finally{t.remove()}}return!1}function se(e){U&&(U.textContent=e,j!==null&&typeof a?.clearTimeout==`function`&&(a.clearTimeout(j),j=null),e&&typeof a?.setTimeout==`function`&&(j=a.setTimeout(()=>{j=null,!O&&U&&(U.textContent=``)},2500)))}let N=typeof r.navigate==`function`?r.navigate:e=>{try{a?.location&&typeof a.location.assign==`function`&&a.location.assign(e)}catch{}};function P(){if(i&&typeof i.dispatchEvent==`function`&&typeof CustomEvent==`function`)try{i.dispatchEvent(new CustomEvent(ne,{detail:{open:h,sharedWorld:m,loadState:_,count:y.length}}))}catch{}}let F=null,I=null,L=null,R=null,z=null,B=null,V=null,H=null,U=null,W=new Map,G=null,K=null,q=null,J=null,Y=null,X=null;function Z(){if(!i||!L)return;let e=M();R&&(R.disabled=_===`loading`||_===`consent`),G&&(G.hidden=_!==`consent`),B&&(B.hidden=_===`consent`);for(let[e,t]of W)t.setAttribute(`aria-pressed`,S===e?`true`:`false`);if(V&&V.value!==w&&(V.value=w),H&&(_===`loaded`?e.length===y.length?H.textContent=`${y.length} world${y.length===1?``:`s`}`:H.textContent=`${e.length} of ${y.length} worlds`:H.textContent=`0 worlds`),K&&q&&(K.hidden=_!==`error`,q.textContent=T??`Could not load shared worlds.`),z&&(_===`consent`?z.textContent=`Private /r/ world: zero network requests are sent until you click "Browse Live Worlds".`:_===`loading`?z.textContent=`Loading active shared worlds…`:_===`error`?z.textContent=`Shared worlds directory is temporarily unavailable.`:_===`loaded`&&y.length===0?z.textContent=`No active shared worlds yet — start a new one below!`:_===`loaded`?z.textContent=`Showing ${e.length} of ${y.length} active shared world${y.length===1?``:`s`} sorted by recent activity.`:z.textContent=`Browse active /w/ shared worlds or start a new one.`),J){for(;J.firstChild;)J.firstChild.remove();let t=o();if(_===`loaded`&&y.length>0&&e.length===0){let e=i.createElement(`li`);e.className=`aw-sd-empty-filter`;let t=i.createElement(`span`);t.textContent=`No shared worlds match the current search or habitat filter.`;let n=D(i,`Reset Filters`,`aw-sd-btn`);n.dataset.action=`reset-filters`,n.addEventListener(`click`,()=>{S=`all`,w=``,Z(),P()}),e.append(t,n),J.appendChild(e);return}for(let n of e){let e=p(n.ringKey);if(!e)continue;let a=i.createElement(`li`);a.className=`aw-sd-card`,a.dataset.ring=n.ringKey;let o=i.createElement(`div`);o.className=`aw-sd-card-main`;let s=i.createElement(`div`);s.className=`aw-sd-card-head`;let c=i.createElement(`span`);c.className=`aw-sd-slug`,c.textContent=`/w/${n.ringKey}`,s.appendChild(c);let l=i.createElement(`span`);l.className=`aw-sd-habitat-badge`,l.dataset.habitat=n.habitatClass,l.textContent=n.habitatClass,s.appendChild(l);let u=i.createElement(`span`);if(u.className=`aw-sd-gen-badge`,u.dataset.generator=n.generatorId,u.textContent=n.generatorLabel,s.appendChild(u),n.hasAgentActivity){let e=i.createElement(`span`);e.className=`aw-sd-agent-badge`,e.textContent=`AI Explorers Active`,s.appendChild(e)}let d=i.createElement(`span`);d.className=`aw-sd-meta`,d.textContent=`${n.worldOpCount} notes · ${n.editOpCount} edits · ${n.regionCount} regions · ${g(n.lastActivityMs,t)}`,o.append(s,d);let f=i.createElement(`div`);f.className=`aw-sd-card-actions`;let m=D(i,`Copy MCP Join CLI`,`aw-sd-btn aw-sd-copy-mcp`);m.dataset.action=`copy-mcp-join`,m.dataset.ring=n.ringKey,m.title=`Copy tools/mcp-explorer CLI command to join this shared world`,m.addEventListener(`click`,()=>{$.copyMcpJoinCommand(n.ringKey)});let h=i.createElement(`a`);h.className=`aw-sd-join aw-sd-primary`,h.href=e,h.textContent=`Join World`,h.addEventListener(`click`,t=>{typeof r.navigate==`function`&&(t.preventDefault(),N(e))}),f.append(m,h),a.append(o,f),J.appendChild(a)}}}function ce(){if(L){if(typeof L.showModal==`function`){if(!L.open)try{L.showModal()}catch{L.setAttribute(`open`,``)}}else L.setAttribute(`open`,``)}}function le(){if(L){if(typeof L.close==`function`&&L.open)try{L.close()}catch{L.removeAttribute(`open`)}else L.removeAttribute(`open`)}}if(i?.body){re(i),F=i.createElement(`div`),F.className=`aw-sd-host`,F.dataset.panel=`shared-directory`,I=D(i,`Shared Worlds · Alt+Shift+7`,`aw-sd-pill`),I.setAttribute(`aria-haspopup`,`dialog`),I.setAttribute(`aria-expanded`,`false`),I.addEventListener(`click`,()=>$.setOpen(!h)),L=i.createElement(`dialog`),L.className=`aw-sd-dialog`,L.setAttribute(`aria-label`,`Shared Worlds Active Directory`);let e=i.createElement(`div`);e.className=`aw-sd-header`;let n=i.createElement(`h2`);n.className=`aw-sd-title`,n.textContent=`Shared Worlds Directory`;let r=i.createElement(`div`);r.className=`aw-sd-actions`,R=D(i,`Refresh`,`aw-sd-btn`),R.addEventListener(`click`,()=>{$.refresh()});let a=D(i,`Close`,`aw-sd-btn`);a.setAttribute(`aria-label`,`Close Shared Worlds Directory`),a.addEventListener(`click`,()=>{$.setOpen(!1),x(i)||I?.focus?.()}),r.append(R,a),e.append(n,r),z=i.createElement(`p`),z.className=`aw-sd-status`,z.setAttribute(`aria-live`,`polite`),B=i.createElement(`div`),B.className=`aw-sd-controls`,B.dataset.section=`directory-filters`,B.hidden=_===`consent`;let o=i.createElement(`div`);o.className=`aw-sd-search-row`,V=i.createElement(`input`),V.type=`search`,V.className=`aw-sd-search-input`,V.setAttribute(`role`,`searchbox`),V.setAttribute(`aria-label`,`Filter shared worlds by name, habitat, or generator`),V.placeholder=`Filter worlds, habitats, or generators…`,V.autocomplete=`off`,V.addEventListener(`input`,()=>{$.setSearchQuery(V?.value??``)}),o.appendChild(V);let s=i.createElement(`div`);s.className=`aw-sd-filters`,s.setAttribute(`role`,`group`),s.setAttribute(`aria-label`,`Filter shared worlds`);for(let e of t){let t=D(i,e.label,`aw-sd-filter-chip`);t.dataset.sdFilter=e.id,t.setAttribute(`aria-pressed`,e.id===S?`true`:`false`),t.addEventListener(`click`,()=>{$.setFilter(e.id)}),W.set(e.id,t),s.appendChild(t)}let c=i.createElement(`div`);c.className=`aw-sd-controls-meta`,H=i.createElement(`span`),H.className=`aw-sd-filter-count`,H.dataset.sdResultCount=``,H.setAttribute(`role`,`status`),H.setAttribute(`aria-live`,`polite`),U=i.createElement(`span`),U.className=`aw-sd-copy-status`,U.dataset.sdCopyStatus=``,U.setAttribute(`role`,`status`),U.setAttribute(`aria-live`,`polite`),c.append(H,U),B.append(o,s,c),G=i.createElement(`div`),G.className=`aw-sd-consent`;let l=i.createElement(`span`);l.textContent=`You are exploring a private /r/ ring. Load the public /w/ directory only when you choose to browse live worlds.`;let u=D(i,`Browse Live Worlds`,`aw-sd-btn aw-sd-primary`);u.addEventListener(`click`,()=>{$.refresh()}),G.append(l,u),K=i.createElement(`div`),K.className=`aw-sd-error`,K.hidden=!0,q=i.createElement(`span`);let d=D(i,`Retry`,`aw-sd-btn`);d.addEventListener(`click`,()=>{$.refresh()}),K.append(q,d),J=i.createElement(`ul`),J.className=`aw-sd-list`;let f=i.createElement(`form`);f.className=`aw-sd-form`;let m=`aw-sd-new-ring`,g=i.createElement(`label`);g.className=`aw-sd-form-label`,g.htmlFor=m,g.textContent=`Start a New Shared World (/w/<ring-name>)`;let v=i.createElement(`div`);v.className=`aw-sd-form-row`,Y=i.createElement(`input`),Y.id=m,Y.type=`text`,Y.className=`aw-sd-input`,Y.placeholder=`e.g. aurora-ridge`,Y.autocomplete=`off`;let y=i.createElement(`button`);y.type=`submit`,y.className=`aw-sd-btn aw-sd-primary`,y.textContent=`Open Shared World`,v.append(Y,y),X=i.createElement(`p`),X.className=`aw-sd-form-msg`,X.setAttribute(`aria-live`,`polite`),f.addEventListener(`submit`,e=>{e.preventDefault();let t=p(Y?.value??``);t?(X&&(X.textContent=``),N(t)):X&&(X.textContent=`Enter letters, digits, or dashes (1–64 chars).`)}),f.append(g,v,X),L.addEventListener(`click`,e=>{if(e.target!==L)return;let t=L?.getBoundingClientRect?.();t&&t.width>0&&t.height>0&&e.clientX>=t.left&&e.clientX<=t.right&&e.clientY>=t.top&&e.clientY<=t.bottom||($.setOpen(!1),x(i)||I?.focus?.())}),L.addEventListener(`cancel`,e=>{e.preventDefault(),$.setOpen(!1),x(i)||I?.focus?.()}),L.addEventListener(`close`,()=>{!O&&h&&($.setOpen(!1),x(i)||I?.focus?.())}),L.append(e,z,B,G,K,J,f),F.append(I,L),i.body.appendChild(F)}let ue=e=>{O||(h&&te(e,i,L)?(e.preventDefault(),e.stopPropagation(),$.setOpen(!1),x(i)||I?.focus?.()):ee(e,i)?(e.preventDefault(),e.stopPropagation(),$.setOpen(!h)):h&&b(e,i)&&e.stopPropagation())};E(()=>a?.addEventListener(`keydown`,ue,!0));let Q;try{Q=e?.onRingChange?.(()=>{O||(m=u(typeof a?.location?.pathname==`string`?a.location.pathname:f),!m&&_===`idle`&&(_=`consent`),Z())})}catch{Q=void 0}let $={get open(){return h},get isSharedWorld(){return m},get loadState(){return _},get entries(){return y},get filteredEntries(){return M()},get filter(){return S},get searchQuery(){return w},get lastError(){return T},setFilter(e){O||(S=ae(e)?e:`all`,Z(),P())},setSearchQuery(e){O||(w=typeof e==`string`?e:``,Z(),P())},async copyMcpJoinCommand(e){if(O)return!1;let t=l(e,typeof a?.location?.origin==`string`?a.location.origin:void 0);if(!t)return!1;let n=await oe(t);return!O&&(se(n?`Copied MCP join CLI for /w/${e}`:`Copy unavailable in this browser`),n)},setOpen(t){if(O)return;let n=!!t;n!==h&&(n&&i&&C(i)||(h=n,I?.setAttribute(`aria-expanded`,h?`true`:`false`),h?(e.exitPointerLock?.(),ce(),Z(),m&&_===`idle`&&$.refresh()):le(),P()))},async refresh(){if(O)return;A?.abort(),A=typeof AbortController==`function`?new AbortController:null;let e=++k;_=`loading`,T=null,Z(),P();let t=await v({endpoint:s,limit:d,fetchFn:r.fetchFn,signal:A?.signal});O||e!==k||(t.ok?(y=t.entries,_=`loaded`,T=null):(_=`error`,T=t.error),Z(),P())},stop(){if(O)return;O=!0;let e=h;h=!1,I?.setAttribute(`aria-expanded`,`false`),k++,A?.abort(),A=null,j!==null&&typeof a?.clearTimeout==`function`&&(a.clearTimeout(j),j=null),E(()=>a?.removeEventListener(`keydown`,ue,!0)),E(Q),Q=void 0,E(()=>le()),e&&P(),E(()=>F?.remove()),F=null,I=null,L=null,R=null,z=null,B=null,V=null,H=null,U=null,W.clear(),G=null,K=null,q=null,J=null,Y=null,X=null,i&&ie(i)}};return Z(),P(),$}export{O as attachSharedDirectory};