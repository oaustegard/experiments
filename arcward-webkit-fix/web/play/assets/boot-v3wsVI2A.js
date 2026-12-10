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
import{G as e,H as t,U as n,W as r,Wn as i,un as a}from"./frame-yield-Ci6ZZjFz.js";import{E as o}from"./src-CBSex7a3.js";var s=`Alt+Shift+N`,c=[`webmcp`,`shared-edits`,`live-presence`,`explorer-avatars`],l=[`shared-edits`,`live-presence`],u=[`arcward_observe_surroundings`,`arcward_sample_local_grid`,`arcward_scout_for`,`arcward_move_to`,`arcward_set_locomotion`,`arcward_capture_view`,`arcward_probe_reticle`,`arcward_list_world_generators`,`arcward_plan_route`,`arcward_get_environment_telemetry`,`arcward_preview_world_generator`,`arcward_get_world_catalog`,`arcward_navigate_habitat`,`arcward_compare_generators`,`arcward_get_expedition_brief`,`arcward_plan_scenic_circuit`,`arcward_find_landmark_vista`,`arcward_get_terrain_profile`,`arcward_plan_orbital_launch`,`arcward_get_transit_and_caves`,`arcward_get_session_capabilities`],d=[`observe_surroundings`,`sample_local_grid`,`move_to`,`scout_for`,`place_cairn`,`place_echo_stone`,`render_topo_card`,`list_nearby_landmarks`,`plan_route`,`get_shared_world_activity`,`list_world_generators`,`submit_shared_edit`,`preview_world_generator`,`get_habitat_profile`,`list_world_activity`,`compare_world_generators`,`plan_scenic_circuit`,`find_landmark_vista`,`plan_orbital_launch`,`list_active_shared_worlds`],f=[{uri:`arcward://generators`,kind:`static`,mimeType:`application/json`,summary:`Live catalog of all 26+ WASM-accelerated pluggable world generators & habitat presets.`},{uri:`arcward://guide/navigation`,kind:`static`,mimeType:`text/markdown`,summary:`Wrap-safe coordinates, Option B 3L+3W glass-strip safety & /w/ beacon rules.`},{uri:`arcward://world/{ringKey}/profile`,kind:`template`,mimeType:`application/json`,summary:`Live habitat astrophysics (R, C, spin period, g(h), Coriolis & Option B strips).`},{uri:`arcward://world/{ringKey}/activity`,kind:`template`,mimeType:`application/json`,summary:`Live shared edits, cairns, agent vs human breakdown & Option B safePos coords.`},{uri:`arcward://world/{ringKey}/expedition-brief`,kind:`template`,mimeType:`text/markdown`,summary:`1-page LLM-ready field briefing with habitat class, Option B strips, activity & route params.`},{uri:`arcward://world/{ringKey}/terrain-profile`,kind:`template`,mimeType:`application/json`,summary:`Elevation cross-section, relief stats, highest peak & Option B 3L+3W strip breakdown.`},{uri:`arcward://world/{ringKey}/transit-and-caves`,kind:`template`,mimeType:`application/json`,summary:`Transit hub & station ring network, cave entrances & Option B glass-strip exclusion.`}],p=[{name:`explore-ringworld`,args:`<ringKey> [goal]`,summary:`Autonomous Ringworld expedition with terrain scan, route plan & horizon card.`},{name:`survey-oneill-cylinder`,args:`<ringKey> [bands]`,summary:`O'Neill cylinder interior survey using get_habitat_profile & avoidWindowStrips.`},{name:`compare-world-biomes`,args:`[ends]`,summary:`Pluggable world-generator comparison with terrain stats & launch URLs.`},{name:`join-live-expedition`,args:`[ringKey] [goal]`,summary:`Collaborative shared-world expedition inspecting live activity & safePos coords.`},{name:`plan_multi_agent_expedition`,args:`[ringKey] [partySize] [goal]`,summary:`Multi-agent rendezvous mission combining live world activity, party roles & Option B safePos coords.`}];function m(e){return`arcward://world/${x(e)}/expedition-brief`}function h(e){return`arcward://world/${x(e)}/terrain-profile`}function g(e){return`arcward://world/${x(e)}/transit-and-caves`}function _(e){let t=e&&typeof e==`object`&&!Array.isArray(e)?e:null,n=t?.ends===`caps`,r=y(t?.generator),i=typeof t?.bands==`number`&&Number.isFinite(t.bands)?Math.max(1,Math.min(12,Math.floor(t.bands))):n&&r===`oneill-banded-v1`?6:1;if(!n||i<2)return{isCylinder:n,isOptionB:!1,rawBands:i,bandPairs:0,totalStrips:1,landStrips:1,windowStrips:0,stripLabel:null};let a=i%2==1?i:Math.floor(i/2);return{isCylinder:!0,isOptionB:!0,rawBands:i,bandPairs:a,totalStrips:a*2,landStrips:a,windowStrips:a,stripLabel:`${a}L+${a}W Option B`}}function v(e){let t=_(e);return t.isOptionB?`Option B ${t.landStrips}L+${t.windowStrips}W (${t.totalStrips} alternating Land/Window strips): keep walking agents on Land Strips (--avoid-windows) and interior flight altitude <= 0.85 * R.`:t.isCylinder?`O'Neill Cylinder (caps): interior flight ceiling stays <= 0.85 * R; use plan_orbital_launch for rim-port handoff.`:null}function y(e){if(typeof e!=`string`)return null;let t=e.trim().toLowerCase();return!/^[a-z0-9][a-z0-9-]{0,47}$/.test(t)||t===`ring-v1`?null:t}function ee(e){let t=e&&typeof e==`object`&&!Array.isArray(e)?e:{},n=`${b(t.origin)}/mcp`,r=x(t.ringName),i=t.spec&&typeof t.spec==`object`&&!Array.isArray(t.spec)?t.spec:null,a=y(i?.generator),o=_(i),s=o.isCylinder,c=o.isOptionB?o.totalStrips:o.rawBands,l=[];s&&l.push(`--ends caps`,`--bands ${c}`);let u=[];a&&u.push(`--generator ${a}`),u.push(...l),o.isOptionB&&u.push(`--avoid-windows`);let d=u.length>0?` ${u.join(` `)}`:``,f=l.length>0?` ${l.join(` `)}`:``,p=[];a&&p.push(`--generator ${a}`),p.push(...l);let m=p.length>0?` ${p.join(` `)}`:``,h=s?`node tools/mcp-explorer/src/cli.ts prompts --url ${n} --get survey-oneill-cylinder --ring ${r} --bands ${c}`:`node tools/mcp-explorer/src/cli.ts prompts --url ${n} --get explore-ringworld --ring ${r} --goal overlook`;return[{id:`explore`,label:`Autonomous Expedition + Beacon`,command:`node tools/mcp-explorer/src/cli.ts explore --url ${n} --ring ${r} --agent explorer --steps 6 --leave-beacon${d}`},{id:`habitat-profile`,label:`Habitat Astrophysics Profile`,command:`node tools/mcp-explorer/src/cli.ts habitat-profile --url ${n} --ring ${r}${f}`},{id:`compare-generators`,label:`Pluggable World-Generator Comparison`,command:`node tools/mcp-explorer/src/cli.ts compare-generators --url ${n}`},{id:`resources-read`,label:`Read Native MCP World Resource`,command:`node tools/mcp-explorer/src/cli.ts resources --url ${n} --read arcward://world/${r}/profile`},{id:`prompts-get`,label:`Render Native MCP Mission Prompt`,command:h},{id:`brief`,label:`1-Page LLM Expedition Brief (MCP v6)`,command:`node tools/mcp-explorer/src/cli.ts brief --url ${n} --ring ${r}`},{id:`compare-live`,label:`Live Biome Comparison in 1 Call (MCP v6)`,command:`node tools/mcp-explorer/src/cli.ts compare-live --url ${n} --ring ${r}${f}`},{id:`circuit`,label:`Scenic Circuit Planner (MCP v7)`,command:`node tools/mcp-explorer/src/cli.ts circuit --url ${n} --ring ${r}${m}`},{id:`party`,label:`Multi-Agent Party Briefing (MCP v7)`,command:`node tools/mcp-explorer/src/cli.ts party --url ${n} --ring ${r} --party-size 3`},{id:`vista`,label:`Landmark Vista & Camera Jump (MCP v8)`,command:`node tools/mcp-explorer/src/cli.ts vista --url ${n} --ring ${r}${m} --count 3`},{id:`profile`,label:`Terrain Elevation Cross-Section (MCP v8)`,command:`node tools/mcp-explorer/src/cli.ts profile --url ${n} --ring ${r}`},{id:`launch`,label:`Orbital Launch & Transfer Plan (MCP v9)`,command:`node tools/mcp-explorer/src/cli.ts launch --url ${n} --ring ${r}${f}`},{id:`worlds`,label:`Active Shared /w/ Worlds (MCP v9)`,command:`node tools/mcp-explorer/src/cli.ts worlds --url ${n} --limit 10`},{id:`transit-caves`,label:`Transit Hubs & Cave Network (MCP v9)`,command:`node tools/mcp-explorer/src/cli.ts transit-caves --url ${n} --ring ${r}`}]}var te=[{label:`Private /r/ Rings Stay Offline`,detail:`Default /r/<ring> visits never publish presence or shared edits over the network.`},{label:`Explicit agent: Identity Badges`,detail:`Shared /w/<ring> worlds require agent:<provider>:<slug> headers and badged 3D avatars.`},{label:`Authoritative Rate & Spawn Limits`,detail:`Collector enforces 128 ops/hr agent edit quotas and 35 m protected spawn/landmark zones.`},{label:`1-Click Human Sovereignty`,detail:`Pause / Take Over WebMCP (Alt+Shift+M) or Hide AI Agents (Alt+Shift+V) at any instant.`}];function b(e){if(typeof e==`string`){let t=e.trim().replace(/\/+$/,``);if(/^https?:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(t)&&!t.includes(`..`))try{let e=new URL(t);if(e.protocol===`http:`||e.protocol===`https:`)return e.origin}catch{}}return`https://arcward.app`}function x(e){if(typeof e==`string`){let t=e.trim().toLowerCase().replace(/[^a-z0-9-]/g,``);if(t.length>0)return t.slice(0,64)}return`amber-reach`}function S(e,t=`agent:claude:explorer`){let n=b(e),r=typeof t==`string`&&t.length<=64&&/^agent:[a-z0-9-]+:[a-z0-9-]+$/.test(t)?t:`agent:claude:explorer`,i={mcpServers:{arcward:{type:`streamable-http`,url:`${n}/mcp`,headers:{"X-Arcward-Agent-Id":r}}}};return JSON.stringify(i,null,2)}var C=/^[a-f0-9]{7,40}$/i,w=/^https:\/\/github\.com\/[a-z0-9_.-]+\/[a-z0-9_.-]+\/commit\/[a-f0-9]{7,40}$/i,T=/^(?:-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?|[a-z0-9][a-z0-9._,-]{0,47})$/i;function E(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function D(e,t){if(e.length<=t)return e;let n=t;if(n>0){let t=e.charCodeAt(n-1);t>=55296&&t<=56319&&--n}return e.slice(0,Math.max(0,n))}function O(e,t=128){if(typeof e!=`string`)return null;let n=e.replace(/[\u0000-\u001f\u007f-\u009f]+/g,` `).replace(/\s+/g,` `).trim();return n.length>0?D(n,t):null}function k(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=e,n=E(t,`ok`);if(typeof n!=`boolean`)return null;let r=O(E(t,`status`),32);if(r!==`ok`&&r!==`degraded`)return null;let i=O(E(t,`commit`),64),a=i&&C.test(i)?i.toLowerCase():null,o=O(E(t,`shortCommit`),16),s=o&&C.test(o)?o.toLowerCase():a?a.slice(0,8):null,c=O(E(t,`commitUrl`),200),l=c&&w.test(c)?c:null;return{ok:n,status:r,env:O(E(t,`env`),32),commit:a,shortCommit:s,commitUrl:l,branch:O(E(t,`branch`),96),builtAt:O(E(t,`builtAt`),64)}}async function ne(e={}){let t=e&&typeof e==`object`&&!Array.isArray(e)?e:{},n=t.fetchFn===void 0?typeof globalThis.fetch==`function`?globalThis.fetch.bind(globalThis):null:t.fetchFn;if(!n)return null;let r=`/health`;if(typeof t.origin==`string`&&t.origin.trim().length>0)try{let e=new URL(t.origin.trim());(e.protocol===`https:`||e.protocol===`http:`)&&(r=`${e.origin}/health`)}catch{return null}let i=typeof t.timeoutMs==`number`&&Number.isFinite(t.timeoutMs)?Math.max(50,Math.min(5e3,Math.floor(t.timeoutMs))):2500,a=typeof AbortController==`function`?new AbortController:null,o=()=>a?.abort();t.signal?.addEventListener?.(`abort`,o,{once:!0});let s=a?setTimeout(()=>a.abort(),i):null;try{if(t.signal?.aborted)return null;let e=await n(r,{method:`GET`,cache:`no-store`,headers:{Accept:`application/json`},...a?{signal:a.signal}:{}});if(!e.ok){try{await e.body?.cancel?.()}catch{}return null}return k(await e.json())}catch{return null}finally{s!==null&&clearTimeout(s),t.signal?.removeEventListener?.(`abort`,o)}}function A(e){if(typeof e!=`string`)return``;let t=e.trim().split(/[?#]/,1)[0]??``,n=/^\/(?:r|w)\/[^/]+(\/.*)$/i.exec(t);if(!n?.[1])return``;let r=n[1].split(`/`).filter(e=>e.length>0);if(r.length===0||r.length>2)return``;let i=[];for(let e of r){let t=e;try{t=decodeURIComponent(e)}catch{return``}let n=t.trim();if(!n||n.length>48||n===`.`||n===`..`||n.includes(`..`)||n.includes(`--`)||!T.test(n))return``;i.push(encodeURIComponent(n).replace(/%2C/gi,`,`))}return i.length>0?`/${i.join(`/`)}`:``}function j(e){let t=e&&typeof e==`object`&&!Array.isArray(e)?e:{},n=x(t.ringName),r=A(t.pathname),i=new URLSearchParams(typeof t.search==`string`?t.search:``),a=(i.get(`flags`)??``).split(`,`).map(e=>e.trim()).filter(e=>e.length>0),o=new Set(a);if(t.enableWebMcpSuite!==!1)for(let e of c)o.add(e);else for(let e of l)o.add(e);o.size>0&&i.set(`flags`,[...o].join(`,`));let s=i.toString(),u=typeof t.hash==`string`&&t.hash.startsWith(`#`)&&!/[\u0000-\u001f\u007f-\u009f]/.test(t.hash)?t.hash:``;return`/w/${n}${r}${s?`?${s}`:``}${u}`}function M(e){return typeof e==`string`&&e.startsWith(`/`)&&!e.startsWith(`//`)&&!/[\u0000-\u001f\u007f-\u009f\\]/.test(e)}function N(e){if(!e||typeof e!=`object`||Array.isArray(e))return`Open Ringworld`;if(e.ends===`caps`){let t=_(e);return`O'Neill Cylinder${t.isOptionB?t.rawBands%2==1?` · ${t.rawBands}-pair (${t.stripLabel})`:` · ${t.rawBands}-band (${t.stripLabel})`:``}${typeof e.generator==`string`&&e.generator?` (${e.generator})`:``}`}return`Open Ringworld${typeof e.ringClass==`string`&&e.ringClass?` (${e.ringClass})`:``}`}function P(e){let t=e&&typeof e==`object`&&!Array.isArray(e)?e:{},n=b(t.origin),r=x(t.ringName),a=`${n}${typeof t.sharedRelativeUrl==`string`&&M(t.sharedRelativeUrl)?t.sharedRelativeUrl:`/w/${r}?flags=${l.join(`,`)}`}`,o=t.pos&&typeof t.pos==`object`&&!Array.isArray(t.pos)?t.pos:null,s=o?i(o):0,c=Number.isFinite(s)?Math.round(s):0,u=c===0?0:c,p=o&&Number.isFinite(o.u)?Math.round(o.u):0,m=p===0?0:p,h=o&&Number.isFinite(o.h)?Math.round(o.h):12,_=h===0?0:h,y=typeof t.worldGeneratorCount==`number`&&Number.isFinite(t.worldGeneratorCount)&&t.worldGeneratorCount>=1?Math.floor(t.worldGeneratorCount):null,ee=y?` (Remote MCP v9: ${d.length} tools · ${f.length} resources · ${y} world generators · WASM)`:` (Remote MCP v9: ${d.length} tools · ${f.length} resources)`,te=v(t.spec),S=[`Join me as an AI Explorer in Arcward!`,`- World: ${r} — ${typeof t.worldSummary==`string`&&t.worldSummary.trim().length>0?t.worldSummary:`Open Ringworld`}`,`- Shared World URL: ${a}`,`- MCP Endpoint: ${n}/mcp${ee}`,`- Transit & Caves Resource: ${g(r)}`];if(t.hostedHealth?.shortCommit){let e=t.hostedHealth.env?` · ${t.hostedHealth.env}`:``;S.push(`- Hosted Build: ${t.hostedHealth.shortCommit}${e} (${n}/health)`)}return t.inSharedWorld===!0&&S.push(`- Session Mode: Live Shared /w/ (co-exploration active)`),te&&S.push(`- Habitat Guidance: ${te}`),S.push(`- Rendezvous Coordinates: s = ${u} m, u = ${m} m, h = ${_} m`,`Start by calling observe_surroundings (or arcward_get_session_capabilities / arcward_observe_surroundings), plan_orbital_launch, and scout nearby landmarks around (s=${u}, u=${m}).`),S.join(`
`)}function re(e,t,n){let r=!1;try{r=typeof e?.modelContext?.registerTool==`function`}catch{r=!1}let i=Array.isArray(t)&&t.includes(`webmcp`),a=typeof n==`string`&&/^\/w\/[^/]+/i.test(n);return{apiAvailable:r,flagEnabled:i,inSharedWorld:a,tools:u}}function F(e){if(!e)return!1;try{if(e.documentElement?.classList?.contains(`aw-clean`))return!0}catch{}try{if(e.body?.classList?.contains(`aw-clean`))return!0}catch{}if(typeof e.querySelector==`function`)try{if(e.querySelector(`.aw-ui.aw-clean`)!=null||e.querySelector(`.aw-clean`)!=null)return!0}catch{}return!1}function I(e,n){if(!e)return!1;if(typeof e.querySelectorAll==`function`)try{for(let t of e.querySelectorAll(`dialog[open], [aria-modal="true"]:not([hidden])`))if(t!==n)return!0;return!1}catch{}try{if(t(e))return!0}catch{}if(typeof e.querySelector==`function`)try{let t=e.querySelector(`[aria-modal="true"]:not([hidden])`);return t!=null&&t!==n}catch{return!1}return!1}function L(e,t=typeof document<`u`?document:void 0,n=null){if(!e||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||!e.altKey||!e.shiftKey||e.ctrlKey||e.metaKey||e.code!==`KeyN`||F(t)||I(t,n))return!1;if(typeof e.composedPath==`function`)try{let t=e.composedPath();if(Array.isArray(t)){for(let e=0;e<t.length;e++)if(r(t[e]??null))return!1}}catch{}return!(r(e.target)||t&&r(t.activeElement))}var R=`aw-mcp-connect-style`,ie=`aw-mcpc-trigger`,ae=`aw-mcpc-dialog`,z=`
button.aw-mcpc-trigger {
  box-sizing: border-box;
  position: fixed;
  top: 60px;
  left: 50%;
  transform: translateX(-50%);
  max-width: calc(100vw - 24px);
  max-width: calc(100dvw - 24px);
  z-index: 16;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 30px;
  padding: 5px 12px;
  border-radius: 999px;
  border: 1px solid rgba(147, 229, 255, 0.58);
  background: #101724;
  background-color: #101724;
  color: #f4f7fc;
  font: 600 12px/1.2 system-ui, -apple-system, "Segoe UI", sans-serif;
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.45);
  cursor: pointer;
  pointer-events: auto;
}
:where(body:has(.aw-oneill-pill:not([hidden]))) button.aw-mcpc-trigger,
:where(body:has(.aw-first-light:not([hidden]))) button.aw-mcpc-trigger,
:where(body:has(.aw-webmcp-pill:not([hidden]))) button.aw-mcpc-trigger,
:where(body:has(.aw-live-presence:not([hidden]))) button.aw-mcpc-trigger,
:where(body:has(.aw-sd-host:not([hidden]))) button.aw-mcpc-trigger,
:where(body:has(.aw-se-root:not([hidden]))) button.aw-mcpc-trigger {
  top: 108px;
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-live-presence:not([hidden]))) button.aw-mcpc-trigger,
:where(body:has(.aw-webmcp-pill:not([hidden])):has(.aw-live-presence:not([hidden]))) button.aw-mcpc-trigger,
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-webmcp-pill:not([hidden]))) button.aw-mcpc-trigger {
  top: 152px;
}
@media (max-width: 720px) {
  button.aw-mcpc-trigger {
    top: auto;
    right: auto;
    bottom: 56px;
    left: 50%;
    transform: translateX(-50%);
  }
}
button.aw-mcpc-trigger:hover:not(:disabled) {
  background: #1b2840;
  background-color: #1b2840;
  border-color: #baefff;
}
button.aw-mcpc-trigger:disabled,
.aw-mcpc-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
button.aw-mcpc-trigger:focus-visible,
dialog.aw-mcpc-dialog button:focus-visible {
  outline: 2px solid #ffc872;
  outline-offset: 2px;
}
html.aw-clean button.aw-mcpc-trigger,
body.aw-clean button.aw-mcpc-trigger,
body:has(.aw-ui.aw-clean) button.aw-mcpc-trigger,
.aw-ui.aw-clean button.aw-mcpc-trigger,
.aw-clean button.aw-mcpc-trigger,
html.aw-clean dialog.aw-mcpc-dialog,
body.aw-clean dialog.aw-mcpc-dialog,
body:has(.aw-ui.aw-clean) dialog.aw-mcpc-dialog,
.aw-ui.aw-clean dialog.aw-mcpc-dialog,
.aw-clean dialog.aw-mcpc-dialog {
  display: none;
}
dialog.aw-mcpc-dialog {
  box-sizing: border-box;
  width: min(44rem, calc(100vw - 2rem));
  width: min(44rem, calc(100dvw - 2rem));
  max-height: calc(100dvh - 2.5rem);
  margin: auto;
  padding: 1.05rem 1.2rem;
  border-radius: 14px;
  border: 1px solid #6ba9d6;
  background: #0e1522;
  background-color: #0e1522;
  color: #f4f7fc;
  font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
  font-size: 13px;
  line-height: 1.42;
  box-shadow: 0 24px 56px rgba(0, 0, 0, 0.72);
  overflow-y: auto;
}
dialog.aw-mcpc-dialog::backdrop {
  background: rgba(6, 9, 14, 0.68);
}
.aw-mcpc-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}
.aw-mcpc-title {
  margin: 0;
  font-size: 1.15em;
  font-weight: 700;
  color: #f4f7fc;
}
.aw-mcpc-sub {
  margin: 0.25rem 0 0.8rem;
  font-size: 12px;
  color: #cbd7ea;
}
.aw-mcpc-section {
  padding: 0.72rem 0;
  border-top: 1px solid #29364e;
}
.aw-mcpc-section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: 0.45rem;
}
.aw-mcpc-section-title {
  margin: 0;
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #93e5ff;
}
.aw-mcpc-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid #5c7094;
  background: #141c2c;
  background-color: #141c2c;
  color: #ffe3ab;
  font-size: 11px;
  font-weight: 700;
}
.aw-mcpc-code {
  margin: 0 0 0.55rem;
  padding: 0.65rem 0.75rem;
  border-radius: 8px;
  border: 1px solid #354764;
  background: #090e18;
  background-color: #090e18;
  color: #e6f0ff;
  font: 11.5px/1.4 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  overflow-x: auto;
  white-space: pre;
}
.aw-mcpc-cli-list {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}
.aw-mcpc-cli-card {
  padding: 0.52rem 0.65rem;
  border-radius: 8px;
  border: 1px solid #29364e;
  background: #121a2a;
  background-color: #121a2a;
}
.aw-mcpc-cli-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: 0.35rem;
}
.aw-mcpc-cli-label {
  font-size: 12px;
  font-weight: 700;
  color: #f4f7fc;
}
.aw-mcpc-cli-card .aw-mcpc-code {
  margin: 0;
  padding: 0.45rem 0.6rem;
}
.aw-mcpc-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
  align-items: center;
}
.aw-mcpc-btn {
  padding: 0.4em 0.8em;
  border-radius: 7px;
  border: 1px solid #5c7094;
  background: #141c2c;
  background-color: #141c2c;
  color: #f4f7fc;
  font: 600 12px/1.2 inherit;
  cursor: pointer;
}
.aw-mcpc-btn:hover:not(:disabled) {
  background: #1f2c44;
  background-color: #1f2c44;
  border-color: #93e5ff;
}
.aw-mcpc-btn-primary {
  background: #2c2416;
  background-color: #2c2416;
  color: #ffe3ab;
  border-color: #ffc872;
}
.aw-mcpc-btn-primary:hover:not(:disabled) {
  background: #3b2f1c;
  background-color: #3b2f1c;
}
.aw-mcpc-hint {
  margin: 0 0 0.65rem;
  padding: 0.48rem 0.65rem;
  border-radius: 8px;
  border: 1px solid #5c7094;
  background: #141c2c;
  background-color: #141c2c;
  color: #ffe3ab;
  font-size: 12px;
  line-height: 1.38;
}
.aw-mcpc-tools {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  list-style: none;
  margin: 0 0 0.6rem;
  padding: 0;
}
.aw-mcpc-tool {
  padding: 2px 7px;
  border-radius: 5px;
  border: 1px solid #3e5273;
  background: #131d2e;
  background-color: #131d2e;
  color: #cbd7ea;
  font: 600 11px/1.3 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
.aw-mcpc-guardrails {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.5rem;
}
@media (max-width: 620px) {
  .aw-mcpc-guardrails {
    grid-template-columns: minmax(0, 1fr);
  }
}
.aw-mcpc-guard {
  padding: 0.5rem 0.65rem;
  border-radius: 8px;
  border: 1px solid #29364e;
  background: #121a2a;
  background-color: #121a2a;
}
.aw-mcpc-guard-title {
  display: block;
  font-size: 12px;
  font-weight: 700;
  color: #f4f7fc;
  margin-bottom: 0.15rem;
}
.aw-mcpc-guard-desc {
  display: block;
  font-size: 11.5px;
  color: #cbd7ea;
}
.aw-mcpc-rp-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.5rem;
  list-style: none;
  margin: 0 0 0.55rem;
  padding: 0;
}
@media (max-width: 620px) {
  .aw-mcpc-rp-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
.aw-mcpc-rp-card {
  padding: 0.48rem 0.62rem;
  border-radius: 8px;
  border: 1px solid #29364e;
  background: #121a2a;
  background-color: #121a2a;
}
.aw-mcpc-rp-uri {
  display: block;
  font: 700 11px/1.3 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  color: #93e5ff;
  margin-bottom: 0.15rem;
  word-break: break-all;
}
.aw-mcpc-rp-meta {
  display: block;
  font-size: 11px;
  color: #ffe3ab;
  margin-bottom: 0.15rem;
}
.aw-mcpc-rp-desc {
  display: block;
  font-size: 11.5px;
  color: #cbd7ea;
}
.aw-mcpc-status {
  margin: 0.4rem 0 0;
  min-height: 1.2em;
  font-size: 12px;
  color: #86e0a2;
}
@media (max-width: 600px) {
  dialog.aw-mcpc-dialog {
    width: calc(100vw - 20px);
    width: calc(100dvw - 20px);
    max-width: calc(100vw - 20px);
    max-width: calc(100dvw - 20px);
    padding: 0.85rem;
  }
  .aw-mcpc-btn {
    min-height: 36px;
  }
}
:where(body:has(.aw-p-tool-dock:not([hidden]))) dialog.aw-mcpc-dialog,
:where(body:has(.aw-p-audio-captions:not([hidden]):not(:empty))) dialog.aw-mcpc-dialog,
:where(body:has(.aw-toast.aw-show)) dialog.aw-mcpc-dialog {
  max-height: calc(100dvh - 180px);
}
:where(body:has(.aw-p-tool-dock:not([hidden])):has(.aw-toast.aw-show)) dialog.aw-mcpc-dialog,
:where(body:has(.aw-p-tool-dock:not([hidden])):has(.aw-p-audio-captions:not([hidden]):not(:empty))) dialog.aw-mcpc-dialog {
  max-height: calc(100dvh - 240px);
}
@media (prefers-reduced-motion: reduce) {
  button.aw-mcpc-trigger,
  dialog.aw-mcpc-dialog,
  .aw-mcpc-btn {
    transition: none;
    animation: none;
  }
}
@media (forced-colors: active) {
  dialog.aw-mcpc-dialog,
  .aw-mcpc-code,
  .aw-mcpc-tool,
  .aw-mcpc-badge,
  .aw-mcpc-hint,
  .aw-mcpc-cli-card,
  .aw-mcpc-rp-card,
  .aw-mcpc-guard {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border-color: ButtonText;
  }
  button.aw-mcpc-trigger,
  button.aw-mcpc-trigger:hover:not(:disabled),
  .aw-mcpc-btn,
  .aw-mcpc-btn:hover:not(:disabled) {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border-color: ButtonText;
  }
  .aw-mcpc-btn-primary,
  .aw-mcpc-btn-primary:hover:not(:disabled) {
    forced-color-adjust: auto;
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
  button.aw-mcpc-trigger:disabled,
  .aw-mcpc-btn:disabled,
  .aw-mcpc-btn-primary:disabled {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  button.aw-mcpc-trigger:focus-visible,
  dialog.aw-mcpc-dialog button:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
  .aw-mcpc-title,
  .aw-mcpc-sub,
  .aw-mcpc-section-title,
  .aw-mcpc-cli-label,
  .aw-mcpc-guard-title,
  .aw-mcpc-guard-desc,
  .aw-mcpc-rp-uri,
  .aw-mcpc-rp-meta,
  .aw-mcpc-rp-desc,
  .aw-mcpc-status {
    color: CanvasText;
  }
}
`;async function B(e,t,n){try{if(typeof e?.navigator?.clipboard?.writeText==`function`)return await e.navigator.clipboard.writeText(n),!0}catch{}if(t&&typeof t.createElement==`function`&&t.body&&typeof t.body.appendChild==`function`&&typeof t.execCommand==`function`){let e=t.createElement(`textarea`);e.value=n,e.setAttribute(`readonly`,``),e.style.position=`fixed`,e.style.opacity=`0`,e.style.pointerEvents=`none`,t.body.appendChild(e);try{return e.select(),!!t.execCommand(`copy`)}catch{return!1}finally{e.remove()}}return!1}var V=new WeakMap;function H(e){if(e)try{e()}catch{}}function oe(e){let t=V.get(e);if(t){t.count+=1;return}let n=null,r=!1;try{let t=typeof e.getElementById==`function`?e.getElementById(R):null;if(t)n=t;else if(e.head&&typeof e.head.appendChild==`function`){let t=e.createElement(`style`);t.id=R,t.textContent=z,e.head.appendChild(t),n=t,r=!0}}catch{}V.set(e,{count:1,el:n,owned:r})}function se(e){let t=V.get(e);t&&(--t.count,t.count<=0&&(V.delete(e),t.owned&&t.el&&H(()=>t.el?.remove?.())))}function U(r,i={}){let c=i&&typeof i==`object`&&!Array.isArray(i)?i:{},l=c.doc??(typeof document<`u`?document:void 0),u=c.win??(typeof window<`u`?window:void 0),_=!1,y=!1,b=null,x=!1,C=null,w=null,T=null,E=new Map,D=null,O=null,k=null,A=null,F=null,I=null,R=!1,z=null;function V(){try{return o().length}catch{return 26}}function U(){return u?.location?.origin??`https://arcward.app`}function W(){return r.spec?.name??r.address?.ring??`amber-reach`}function G(){return S(U())}function K(){return j({ringName:W(),pathname:u?.location?.pathname,search:u?.location?.search,hash:u?.location?.hash,enableWebMcpSuite:!0})}function q(){let e=null;try{e=r?.readLiveView?.()?.pos??null}catch{e=null}if(!e)try{e=r?.readCurrentView?.()?.pos??null}catch{e=null}let t=typeof u?.location?.pathname==`string`&&/^\/w\/[^/]+/i.test(u.location.pathname);return P({origin:U(),ringName:W(),worldSummary:N(r?.spec),sharedRelativeUrl:K(),pos:e,spec:r?.spec,worldGeneratorCount:V(),inSharedWorld:t,hostedHealth:I})}function ce(){return ee({origin:U(),ringName:W(),spec:r.spec})}function le(){if(!w)return;T&&(T.textContent=G());let e=ce();for(let t of e){let e=E.get(t.id);e&&(e.textContent=t.command)}let t=re(u?.navigator,r.flags??[],u?.location?.pathname);if(D&&(t.apiAvailable&&t.flagEnabled?D.textContent=`WebMCP v10 Active (${t.tools.length} tools)`:t.apiAvailable?D.textContent=`navigator.modelContext Ready`:D.textContent=`Browser WebMCP Unavailable`),A){if(I?.shortCommit){let e=I.env?` · ${I.env}`:``;A.textContent=`Build ${I.shortCommit}${e}`,A.hidden=!1}else A.textContent=`${V()} WASM generators`,A.hidden=!1}if(k){let e=v(r.spec);k.textContent=e??``,k.hidden=!e}if(O){let e=t.inSharedWorld?`Connected in shared world /w/${W()}.`:`Currently on private /r/${W()} — switch to /w/ (?flags=shared-edits,live-presence) to explore alongside AI agents.`;O.textContent=e}}async function J(e){if(_)return;let t,n;if(e===`config`)t=G(),n=`MCP server JSON`;else if(e===`prompt`)t=q(),n=`Explorer prompt`;else if(e===`brief-uri`)t=m(W()),n=`Expedition Brief URI`;else if(e===`terrain-profile-uri`)t=h(W()),n=`Terrain Profile URI`;else if(e===`transit-caves-uri`)t=g(W()),n=`Transit & Caves URI`;else{let r=ce().find(t=>t.id===e);if(!r)return;t=r.command,n=`${r.label} CLI command`}let r=!1;try{r=!!(c.copyText?await Promise.resolve(c.copyText(t)):await B(u,l,t))}catch{r=!1}!_&&F&&(F.textContent=r?`Copied ${n} to clipboard.`:`Clipboard unavailable — select and copy ${n} above.`,H(()=>a.event(`mcp_connect.copy`,{kind:e,ok:r})))}function ue(){if(_)return;let e=K();if(M(e)){if(H(()=>a.event(`mcp_connect.switch_shared_world`,{ring:W()})),c.navigate)H(()=>c.navigate?.(e));else try{u?.location?.assign(e)}catch{}}}function de(){if(!l||typeof l.createElement!=`function`||(oe(l),x=!0,!l.body||typeof l.body.appendChild!=`function`))return;let e=l.createElement(`button`);e.type=`button`,e.className=ie,e.setAttribute(`data-panel`,`mcp-connect`),e.setAttribute(`aria-label`,`Invite an AI Agent via MCP or WebMCP (${s})`),e.setAttribute(`aria-haspopup`,`dialog`),e.setAttribute(`aria-expanded`,`false`),e.textContent=`Invite AI Agent`,e.addEventListener(`click`,()=>{_||me()}),l.body.appendChild(e),C=e;let t=l.createElement(`dialog`);t.className=ae,t.setAttribute(`aria-label`,`Invite an AI Agent (MCP & WebMCP)`);let n=l.createElement(`div`);n.className=`aw-mcpc-head`;let i=l.createElement(`h2`);i.className=`aw-mcpc-title`,i.textContent=`Invite an AI Agent`;let o=l.createElement(`button`);o.type=`button`,o.className=`aw-mcpc-btn`,o.setAttribute(`aria-label`,`Close Invite an AI Agent modal`),o.textContent=`Close (Esc)`,o.addEventListener(`click`,()=>{_||Z()}),n.appendChild(i),n.appendChild(o);let c=V(),m=l.createElement(`p`);m.className=`aw-mcpc-sub`,m.textContent=`Connect an external Remote MCP v9 agent (${d.length} tools · ${f.length} resources · ${c} WASM world generators) or in-browser WebMCP v10 explorer (${s}).`;let h=l.createElement(`span`);h.className=`aw-mcpc-badge`,h.setAttribute(`data-hosted-health`,``),h.textContent=`${c} WASM generators`,n.insertBefore(h,o);let g=l.createElement(`p`);g.className=`aw-mcpc-hint`,g.setAttribute(`data-option-b-hint`,``),g.hidden=!0;let v=l.createElement(`section`);v.className=`aw-mcpc-section`;let ee=l.createElement(`div`);ee.className=`aw-mcpc-section-head`;let b=l.createElement(`h3`);b.className=`aw-mcpc-section-title`,b.textContent=`External MCP v9 Client Setup (POST /mcp · ${d.length} tools · ${c} generators)`,ee.appendChild(b);let S=l.createElement(`pre`);S.className=`aw-mcpc-code`;let ne=l.createElement(`ul`);ne.className=`aw-mcpc-tools`,ne.setAttribute(`data-tool-dir`,`remote-mcp`);for(let e of d){let t=l.createElement(`li`);t.className=`aw-mcpc-tool`,t.textContent=e,ne.appendChild(t)}let j=l.createElement(`div`);j.className=`aw-mcpc-actions`;let M=l.createElement(`button`);M.type=`button`,M.className=`aw-mcpc-btn`,M.setAttribute(`data-action`,`copy-config`),M.textContent=`Copy MCP Client JSON`,M.addEventListener(`click`,()=>{J(`config`)});let N=l.createElement(`button`);N.type=`button`,N.className=`aw-mcpc-btn aw-mcpc-btn-primary`,N.setAttribute(`data-action`,`copy-prompt`),N.textContent=`Copy Explorer Prompt`,N.addEventListener(`click`,()=>{J(`prompt`)});let P=l.createElement(`button`);P.type=`button`,P.className=`aw-mcpc-btn`,P.setAttribute(`data-action`,`copy-brief-uri`),P.textContent=`Copy Brief URI`,P.addEventListener(`click`,()=>{J(`brief-uri`)});let I=l.createElement(`button`);I.type=`button`,I.className=`aw-mcpc-btn`,I.setAttribute(`data-action`,`copy-circuit-cmd`),I.textContent=`Copy Circuit Command`,I.addEventListener(`click`,()=>{J(`circuit`)});let L=l.createElement(`button`);L.type=`button`,L.className=`aw-mcpc-btn`,L.setAttribute(`data-action`,`copy-transit-caves-uri`),L.textContent=`Copy Transit & Caves URI`,L.addEventListener(`click`,()=>{J(`transit-caves-uri`)});let R=l.createElement(`button`);R.type=`button`,R.className=`aw-mcpc-btn`,R.setAttribute(`data-action`,`copy-launch-cmd`),R.textContent=`Copy Launch Command`,R.addEventListener(`click`,()=>{J(`launch`)}),j.appendChild(M),j.appendChild(N),j.appendChild(P),j.appendChild(I),j.appendChild(L),j.appendChild(R);let z=l.createElement(`p`);z.className=`aw-mcpc-status`,z.setAttribute(`role`,`status`),z.setAttribute(`aria-live`,`polite`),v.appendChild(ee),v.appendChild(S),v.appendChild(ne),v.appendChild(j),v.appendChild(z);let B=l.createElement(`section`);B.className=`aw-mcpc-section`;let H=l.createElement(`div`);H.className=`aw-mcpc-section-head`;let se=l.createElement(`h3`);se.className=`aw-mcpc-section-title`;let U=ce();se.textContent=`Standalone CLI Snippets (tools/mcp-explorer v9 · ${U.length} commands)`,H.appendChild(se),E=new Map;let W=l.createElement(`div`);W.className=`aw-mcpc-cli-list`;for(let e of U){let t=l.createElement(`div`);t.className=`aw-mcpc-cli-card`,t.setAttribute(`data-cli-snippet`,e.id);let n=l.createElement(`div`);n.className=`aw-mcpc-cli-head`;let r=l.createElement(`span`);r.className=`aw-mcpc-cli-label`,r.textContent=e.label;let i=l.createElement(`button`);i.type=`button`,i.className=`aw-mcpc-btn`,i.setAttribute(`data-action`,`copy-cli-${e.id}`),i.textContent=`Copy`,i.addEventListener(`click`,()=>{J(e.id)}),n.appendChild(r),n.appendChild(i);let a=l.createElement(`pre`);a.className=`aw-mcpc-code`,a.textContent=e.command,E.set(e.id,a),t.appendChild(n),t.appendChild(a),W.appendChild(t)}B.appendChild(H),B.appendChild(W);let G=l.createElement(`section`);G.className=`aw-mcpc-section`,G.setAttribute(`data-section`,`mcp-resources-prompts`);let K=l.createElement(`div`);K.className=`aw-mcpc-section-head`;let q=l.createElement(`h3`);q.className=`aw-mcpc-section-title`,q.textContent=`Native MCP 2025-03-26 Resources (${f.length}) & Prompts (${p.length})`,K.appendChild(q);let de=l.createElement(`ul`);de.className=`aw-mcpc-rp-grid`,de.setAttribute(`data-mcp-dir`,`resources`);for(let e of f){let t=l.createElement(`li`);t.className=`aw-mcpc-rp-card`;let n=l.createElement(`span`);n.className=`aw-mcpc-rp-uri`,n.textContent=e.uri;let r=l.createElement(`span`);r.className=`aw-mcpc-rp-meta`,r.textContent=`${e.kind} · ${e.mimeType}`;let i=l.createElement(`span`);i.className=`aw-mcpc-rp-desc`,i.textContent=e.summary,t.appendChild(n),t.appendChild(r),t.appendChild(i),de.appendChild(t)}let fe=l.createElement(`ul`);fe.className=`aw-mcpc-rp-grid`,fe.setAttribute(`data-mcp-dir`,`prompts`);for(let e of p){let t=l.createElement(`li`);t.className=`aw-mcpc-rp-card`;let n=l.createElement(`span`);n.className=`aw-mcpc-rp-uri`,n.textContent=e.name;let r=l.createElement(`span`);r.className=`aw-mcpc-rp-meta`,r.textContent=`prompt · ${e.args}`;let i=l.createElement(`span`);i.className=`aw-mcpc-rp-desc`,i.textContent=e.summary,t.appendChild(n),t.appendChild(r),t.appendChild(i),fe.appendChild(t)}G.appendChild(K),G.appendChild(de),G.appendChild(fe);let Y=l.createElement(`section`);Y.className=`aw-mcpc-section`;let X=l.createElement(`div`);X.className=`aw-mcpc-section-head`;let he=l.createElement(`h3`);he.className=`aw-mcpc-section-title`;let ge=re(u?.navigator,r.flags??[],u?.location?.pathname);he.textContent=`Live WebMCP v10 Browser Tools (${ge.tools.length} tools)`;let _e=l.createElement(`span`);_e.className=`aw-mcpc-badge`,X.appendChild(he),X.appendChild(_e);let Q=l.createElement(`p`);Q.className=`aw-mcpc-sub`;let ve=l.createElement(`ul`);ve.className=`aw-mcpc-tools`,ve.setAttribute(`data-tool-dir`,`webmcp`);for(let e of ge.tools){let t=l.createElement(`li`);t.className=`aw-mcpc-tool`,t.textContent=e,ve.appendChild(t)}let $=l.createElement(`button`);$.type=`button`,$.className=`aw-mcpc-btn aw-mcpc-btn-primary`,$.setAttribute(`data-action`,`switch-shared`),$.textContent=`Open Shared World (/w/ + shared-edits + live-presence + WebMCP)`,$.addEventListener(`click`,ue),Y.appendChild(X),Y.appendChild(Q),Y.appendChild(ve),Y.appendChild($);let ye=l.createElement(`section`);ye.className=`aw-mcpc-section`;let be=l.createElement(`h3`);be.className=`aw-mcpc-section-title`,be.textContent=`Safe Agent Guardrails`,be.style.marginBottom=`0.45rem`;let xe=l.createElement(`ul`);xe.className=`aw-mcpc-guardrails`;for(let e of te){let t=l.createElement(`li`);t.className=`aw-mcpc-guard`;let n=l.createElement(`span`);n.className=`aw-mcpc-guard-title`,n.textContent=e.label;let r=l.createElement(`span`);r.className=`aw-mcpc-guard-desc`,r.textContent=e.detail,t.appendChild(n),t.appendChild(r),xe.appendChild(t)}ye.appendChild(be),ye.appendChild(xe),t.appendChild(n),t.appendChild(m),t.appendChild(g),t.appendChild(v),t.appendChild(B),t.appendChild(G),t.appendChild(Y),t.appendChild(ye),t.addEventListener(`cancel`,e=>{e.preventDefault(),_||Z()}),t.addEventListener(`close`,()=>{!_&&y&&(pe(),a.event(`mcp_connect.toggle`,{open:!1}))}),t.addEventListener(`click`,e=>{if(!(_||e.target!==t)){if(typeof t.getBoundingClientRect==`function`)try{let n=t.getBoundingClientRect();if(n&&n.width>0&&n.height>0){let t=e;if(t.clientX>=n.left&&t.clientX<=n.right&&t.clientY>=n.top&&t.clientY<=n.bottom)return}}catch{}Z()}}),l.body.appendChild(t),w=t,T=S,D=_e,O=Q,k=g,A=h,F=z,le()}function fe(){if(_||R)return;let e=c.fetchFn,t=u?.location?.protocol??``;(e===void 0?t===`https:`||t===`http:`:e!==null)&&(R=!0,z=typeof AbortController==`function`?new AbortController:null,ne({origin:u?.location?.origin,...e===void 0?{}:{fetchFn:e},...z?{signal:z.signal}:{}}).then(e=>{!_&&e&&(I=e,le())}))}function Y(){let e=b;if(b=null,!(n(l)||l?.body?.classList?.contains?.(`aw-clean`))&&e?.isConnected&&typeof e.focus==`function`)try{e.focus()}catch{}}function pe(){y=!1,C?.setAttribute(`aria-expanded`,`false`),Y()}function X(){if(!(_||y)){y=!0,le(),fe(),F&&(F.textContent=``),b=l?.activeElement??C;try{r.exitPointerLock?.()}catch{}if(w){if(w.isConnected&&typeof w.showModal==`function`)try{w.showModal()}catch{w.setAttribute(`open`,``)}else w.setAttribute(`open`,``)}C?.setAttribute(`aria-expanded`,`true`),a.event(`mcp_connect.toggle`,{open:!0})}}function Z(){let e=!!(w?.open||w?.hasAttribute?.(`open`));if(y||e){if(pe(),w){if(typeof w.close==`function`&&w.open)try{w.close()}catch{w.removeAttribute(`open`)}else w.removeAttribute(`open`)}_||a.event(`mcp_connect.toggle`,{open:!1})}}function me(){return!_&&(y?Z():X(),y)}function he(){if(!l)return!1;if(typeof l.querySelectorAll==`function`)try{for(let e of l.querySelectorAll(`dialog[open], [aria-modal="true"]:not([hidden])`))if(e!==w)return!0;return!1}catch{}return!!t(l)}let ge=l?{get activeElement(){let e=l.activeElement;return e&&w&&typeof w.contains==`function`&&w.contains(e)?e:null},get documentElement(){return l.documentElement},querySelector(e){return e===`dialog[open]`||e===`[aria-modal="true"]:not([hidden])`?he()?{}:null:typeof l.querySelector==`function`?l.querySelector(e):null}}:void 0,_e=t=>{if(_)return;let n=t;if((y||w?.open||w?.hasAttribute?.(`open`))&&(n.code===`Escape`||n.key===`Escape`)){if(l?.body?.classList?.contains?.(`aw-clean`)||!e(n,ge))return;n.preventDefault?.(),n.stopPropagation?.(),Z()}else L(n,l,w)&&(n.preventDefault?.(),me())};de(),H(()=>u?.addEventListener(`keydown`,_e,!0));let Q;try{Q=r?.onRingChange?.(()=>{!_&&y&&le()})}catch{Q=void 0}return{isOpen:()=>y,open:X,close:Z,toggle:me,getMcpConfigJson:G,getExplorerPrompt:q,getSharedWorldUrl:K,getCliSnippets:ce,getHostedHealth:()=>I,stop(){_||(_=!0,H(()=>z?.abort()),z=null,Z(),H(()=>u?.removeEventListener(`keydown`,_e,!0)),H(Q),H(()=>C?.remove()),H(()=>w?.remove()),x&&l&&(x=!1,se(l)),C=null,w=null,T=null,E.clear(),D=null,O=null,k=null,A=null,F=null,b=null)}}}export{U as attachMcpConnect};