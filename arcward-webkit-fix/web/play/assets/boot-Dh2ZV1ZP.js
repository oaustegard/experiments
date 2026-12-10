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
import{G as e,H as t,U as n,W as r,un as i}from"./frame-yield-Ci6ZZjFz.js";var a=`arcward.a11y.v1`,o=`arcward:a11y-settings-change`,s=new TextEncoder,c=[{id:`all`,label:`All`},{id:`keyboard`,label:`Keyboard`},{id:`mouse`,label:`Mouse & Trackpad`},{id:`gamepad`,label:`Gamepad`}],l=[{id:`keyboard`,label:`Trackpad / Keyboard`},{id:`touch`,label:`Touch`},{id:`gamepad`,label:`Gamepad`}],u={oneHandedPreset:`standard`,holdToToggleInput:!1},d=new Set([`standard`,`left-hand`,`right-hand`]);function f(e,t){return typeof e==`string`&&d.has(e)?e:t}function p(e){if(!e||typeof e.getItem!=`function`)return u;try{let t=e.getItem(a);if(!t||t.length>16384||s.encode(t).byteLength>16384)return u;let n=JSON.parse(t);if(!n||typeof n!=`object`||Array.isArray(n))return u;let r=n,i=Object.hasOwn(r,`oneHandedPreset`)?r.oneHandedPreset:void 0,o=Object.hasOwn(r,`holdToToggleInput`)?r.holdToToggleInput:void 0;return{oneHandedPreset:f(i,u.oneHandedPreset),holdToToggleInput:typeof o==`boolean`?o:u.holdToToggleInput}}catch{return u}}function m(e,t){if(!t||typeof t!=`object`||Array.isArray(t))return e;let n=t,r=Object.hasOwn(n,`oneHandedPreset`)?n.oneHandedPreset:void 0,i=Object.hasOwn(n,`holdToToggleInput`)?n.holdToToggleInput:void 0,a=r===void 0?e.oneHandedPreset:f(r,e.oneHandedPreset),o=typeof i==`boolean`?i:e.holdToToggleInput;return a===e.oneHandedPreset&&o===e.holdToToggleInput?e:{oneHandedPreset:a,holdToToggleInput:o}}function h(e=typeof window<`u`?window:void 0){if(!e)return`keyboard`;try{let t=e.navigator?.getGamepads?.();if(t){for(let e of t)if(e?.connected)return`gamepad`}}catch{}try{let t=!!e.matchMedia?.(`(pointer: coarse)`).matches,n=!!e.matchMedia?.(`(pointer: fine)`).matches,r=e.navigator?.maxTouchPoints??0;if(t||r>0&&!n)return`touch`}catch{}return`keyboard`}function g(e){return e===`left-hand`?`Left-Hand`:e===`right-hand`?`Right-Hand`:`Standard`}function _(e,t){let n=t.holdToToggleInput,r=n?`Toggle`:`Hold`,i,a;if(e===`touch`)a=n?`Tap Surface (Toggle)`:`Tap / Hold Surface`,i=[{action:`Walk & Auto-Sprint`,keys:`Left Thumb Stick`,note:`Push past 85% outer ring to auto-sprint`,devices:[`mouse`]},{action:`Look Around`,keys:`Drag Right Screen`,note:`Smooth direct drag look`,devices:[`mouse`]},{action:`Jump / Coyote-Jump`,keys:`Jump Button`,note:`Includes ledge coyote-time & jump buffer`,devices:[`mouse`]},{action:`Walk ↔ Fly & Speed`,keys:`Fly Button + Speed Pill`,note:`Scrub Fly Speed slider while airborne`,devices:[`mouse`]},{action:`O'Neill Zero-G Axis Flight`,keys:`Fly Up / Down (Aloft)`,note:`Ascend toward 0.72 R zero-G axis (capped at 0.85 R)`,devices:[`mouse`]},{action:`Craft & Glider`,keys:`Craft Dock · Jump Aloft`,note:`Deploy ring glider in midair`,devices:[`mouse`]}];else if(e===`gamepad`)a=n?`X / Square (Toggle)`:`Hold X / Square`,i=[{action:`Move & Look`,keys:`Left Stick · Right Stick`,note:`Smooth analog movement and camera look`,devices:[`gamepad`]},{action:`Sprint / Strider`,keys:`L3 Click (Toggle)`,note:`Auto-releases cleanly when stick returns to neutral`,devices:[`gamepad`]},{action:`Jump / Coyote-Jump`,keys:`A / Cross`,note:`Tap aloft to deploy glider`,devices:[`gamepad`]},{action:`Walk ↔ Fly & Altitude`,keys:`Y / Triangle · R2 / L2`,note:`Analog R2 ascend, L2 descend while flying`,devices:[`gamepad`]},{action:`O'Neill Zero-G Axis Flight`,keys:`Hold R2 / L2 (Aloft)`,note:`Climb to 0.72 R zero-G spin axis (capped at 0.85 R)`,devices:[`gamepad`]},{action:`Craft Tiers`,keys:`D-Pad Left / Right`,note:`Switch Foot, Suit, Flycycle, and Ship`,devices:[`gamepad`]}];else{let e=t.oneHandedPreset===`left-hand`,o=t.oneHandedPreset===`right-hand`,s=o?`I J K L / Arrows`:`W A S D`,c=e?`Q / E Turn · R / F Pitch`:o?`U / O Turn · H / N Pitch`:`Drag Trackpad · L Lock`,l=o?`Right Shift`:`Shift`;a=e?`${r} G`:o?`${r} P / Click`:`${r} Click`,i=[{action:`Walk / Strafe`,keys:s,note:e?`Left-Hand one-handed preset active`:o?`Right-Hand one-handed preset active`:`Standard movement`,devices:[`keyboard`,`gamepad`]},{action:`Look / Turn`,keys:c,note:e||o?`Mouse / trackpad drag still supported`:`Drag-first; double-click or L to pointer-lock`,devices:[`keyboard`,`mouse`,`gamepad`]},{action:`Sprint / Strider`,keys:`${r} ${l}`,note:n?`Toggle mode enabled in A11y Settings`:`Hold to sprint (toggleable in A11y)`,devices:[`keyboard`,`gamepad`]},{action:`Jump / Coyote-Jump`,keys:`Space`,note:`Tap again in midair to deploy glider`,devices:[`keyboard`,`gamepad`]},{action:`Walk ↔ Fly`,keys:`Double-Tap Space · F`,note:`Switch smoothly between ground and flight`,devices:[`keyboard`,`gamepad`]},{action:`O'Neill Zero-G Axis Flight`,keys:`Space / Ctrl (Aloft)`,note:`Ascend toward 0.72 R zero-G axis (capped at 0.85 R)`,devices:[`keyboard`,`gamepad`]},{action:`Auto-Walk / Cruise`,keys:`V`,note:`Press S or ↓ to brake; Shift to sprint`,devices:[`keyboard`]},{action:`Flight Autopilot & Heading`,keys:`Alt+Shift+=`,note:`Altitude presets, cardinal snaps & Option B strip cruise`,devices:[`keyboard`,`mouse`]},{action:`Craft & Glider`,keys:`1–4 Craft · Alt+Shift+F`,note:`Cycle Suit/Flycycle/Ship; toggle Flight Deck`,devices:[`keyboard`,`gamepad`]},{action:`Soaring Flight HUD`,keys:`Alt+Shift+6`,note:`Total-energy variometer, thermal centering & L/D`,devices:[`keyboard`]}]}return(e===`touch`||e===`gamepad`)&&i.push({action:`Flight Autopilot & Heading`,keys:`Alt+Shift+=`,note:`Altitude presets, cardinal snaps & Option B strip cruise`,devices:[`keyboard`,`mouse`,`gamepad`]},{action:`Soaring Flight HUD`,keys:`Alt+Shift+6`,note:`Total-energy variometer, thermal centering & O’Neill L/D`,devices:[`keyboard`,`gamepad`]}),[{id:`movement-flight`,title:`Movement & Flight`,rows:i},{id:`world-oneill`,title:`World & O'Neill Habitats`,rows:[{action:`Survey Surface / Landmark`,keys:a,devices:[`keyboard`,`mouse`,`gamepad`]},{action:`World Lab Switcher`,keys:`Alt+Shift+0`,note:`Open Ring · O’Neill 3+3 Banded · Rama · 13+ Generators`,devices:[`keyboard`,`mouse`]},{action:`Ring & O’Neill Mini-Map`,keys:`Alt+Shift+5`,note:`Orbital terminator & radial 3+3 cylinder cross-section`,devices:[`keyboard`,`mouse`]},{action:`Naturalist Field Guide`,keys:`Alt+Shift+3`,note:`Biome, atmosphere, Coriolis & O’Neill g(h) field cards`,devices:[`keyboard`,`mouse`]},{action:`Explore Modes & Flag Hub`,keys:`Alt+Shift+L · Shift+F`,note:`Curated Experience Bundles, 30 spectacles & live flag search`,devices:[`keyboard`,`mouse`]},{action:`Shared World Edits`,keys:`Alt+Shift+X`,note:`Place pins/cairns, AI-agent filter & Option B window guard`,devices:[`keyboard`,`mouse`]}]},{id:`navigation-tools`,title:`Navigation & Tools`,rows:[{action:`Fast Travel Waypoint Warp`,keys:`Alt+Shift+2`,note:`Arrival altitudes, Land Strip 1–3 shortcuts & warp history`,devices:[`keyboard`,`mouse`]},{action:`Expedition Journal`,keys:`Alt+Shift+1`,note:`Habitat stamps, pin/filter bar & Markdown travelogue`,devices:[`keyboard`,`mouse`]},{action:`Ring Atlas & Waypoints`,keys:`J`,note:`Tab unlocks cursor cleanly`,devices:[`keyboard`,`mouse`]},{action:`Hide HUD (Clean View)`,keys:`H`,devices:[`keyboard`]},{action:`Audio Mute / HUD Peek`,keys:`Alt+Shift+D · Alt+Shift+K`,devices:[`keyboard`]},{action:`Accessibility Settings`,keys:`A11y Pill`,note:`Scale, contrast, motor presets`,devices:[`mouse`]},{action:`Controls Quick Guide`,keys:`? (Shift+/)`,note:`Esc clears filter, then closes`,devices:[`keyboard`,`mouse`]}]},{id:`photo-audio-ai`,title:`Photo, Audio & AI Agents`,rows:[{action:`Photo Studio & Postcard`,keys:`Alt+Shift+9`,note:`Composition guides, Option B stamp & PNG export`,devices:[`keyboard`,`mouse`]},{action:`Photo Mode`,keys:`P`,note:`Free camera & time-of-day scrub`,devices:[`keyboard`,`mouse`,`gamepad`]},{action:`Soundscape Mixer`,keys:`Alt+Shift+4`,note:`Per-channel audio faders, 5 acoustic presets & mono`,devices:[`keyboard`,`mouse`]},{action:`3D Audio Compass`,keys:`Alt+Shift+8`,note:`Cardinal ear-cons, landmark ping & glide variometer`,devices:[`keyboard`]},{action:`Invite AI Agent (MCP Connect)`,keys:`Alt+Shift+N`,note:`Remote MCP v5 (15 tools), WebMCP v4 (13 tools) & Client JSON`,devices:[`keyboard`,`mouse`]},{action:`Shared Worlds Directory`,keys:`Alt+Shift+7`,note:`Filter Open Rings / O’Neill / Activity & Copy MCP Join CLI`,devices:[`keyboard`,`mouse`]},{action:`AI Companions & Live Presence`,keys:`Alt+Shift+G · Alt+Shift+V · Alt+Shift+P`,note:`Agent Explorer personas · Toggle avatars · Live presence`,devices:[`keyboard`,`mouse`]}]}]}function v(e,t,n=`all`){let r=0;for(let t of e)r+=t.rows.length;let i=t.trim().toLowerCase(),a=n!==`all`;if(!i&&!a)return{groups:e,matchedRows:r,totalRows:r};let o=[],s=0;for(let t of e){let e=a?t.rows.filter(e=>e.devices?.includes(n)??!1):t.rows;if(e.length===0)continue;let r=i.length>0&&t.title.toLowerCase().includes(i),c=!i||r?e:e.filter(e=>e.action.toLowerCase().includes(i)||e.keys.toLowerCase().includes(i)||(e.note?.toLowerCase().includes(i)??!1));c.length>0&&(o.push({id:t.id,title:t.title,rows:c}),s+=c.length)}return{groups:o,matchedRows:s,totalRows:r}}function y(e,t){let n=l.find(e=>e.id===t.mode)?.label??`Trackpad / Keyboard`,r=g(t.a11y.oneHandedPreset),i=t.a11y.holdToToggleInput?`Toggle`:`Hold`,a=c.find(e=>e.id===(t.deviceFilter??`all`)),o=(t.query??``).trim(),s=[`# Arcward Controls Cheat Sheet`,``,`- **Mode:** ${n} · **Preset:** ${r} · **Sprint/Survey:** ${i}`,`- **Device Filter:** ${a?.label??`All`}${o?` · **Search:** "${o}"`:``}`],u=e=>e.replace(/\|/g,`\\|`);for(let t of e){s.push(``,`## ${t.title}`,``,`| Action | Keys | Notes |`,`| --- | --- | --- |`);for(let e of t.rows)s.push(`| ${u(e.action)} | \`${u(e.keys)}\` | ${u(e.note??``)} |`)}return s.join(`
`)}function b(e,n){if(!e)return!1;if(typeof e.querySelectorAll==`function`)try{for(let t of e.querySelectorAll(`dialog[open], [aria-modal="true"]:not([hidden])`))if(t!==n)return!0;return!1}catch{}if(typeof e.querySelector==`function`)try{let t=e.querySelector(`dialog[open]`);if(t!=null&&t!==n)return!0;let r=e.querySelector(`[aria-modal="true"]:not([hidden])`);return r!=null&&r!==n}catch{return!1}return t(e)}function x(e,t=typeof document<`u`?document:void 0,i=null){if(e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||e.ctrlKey||e.metaKey||e.altKey||!(e.key===`?`||e.code===`Slash`&&e.shiftKey)||n(t)||b(t,i))return!1;let a;if(typeof e.composedPath==`function`)try{a=e.composedPath()[0]}catch{a=void 0}return!(r(a??e.target)||t&&r(t.activeElement))}var S=`aw-controls-guide-style`,ee=`aw-cg-trigger`,te=`aw-cg-dialog`,C=`
button.aw-cg-trigger {
  position: fixed;
  top: max(14px, env(safe-area-inset-top, 0px));
  left: calc(50% + 132px);
  z-index: 16;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 30px;
  min-height: 30px;
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid rgba(147, 229, 255, 0.55);
  background: #101724;
  background-color: #101724;
  color: #f4f7fc;
  font: 700 13px/1 system-ui, -apple-system, "Segoe UI", sans-serif;
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.45);
  cursor: pointer;
  pointer-events: auto;
}
@media (max-width: 720px) {
  button.aw-cg-trigger {
    top: max(64px, calc(env(safe-area-inset-top, 0px) + 52px));
    left: 50%;
    transform: translateX(-50%);
    min-height: 44px;
    padding: 8px 14px;
  }
  :where(body:has(.aw-oneill-pill:not([hidden])), body:has(.aw-first-light:not([hidden])), body:has(.aw-sg-wrap:not([hidden]))) button.aw-cg-trigger {
    top: max(108px, calc(env(safe-area-inset-top, 0px) + 96px));
  }
  :where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])), body:has(.aw-oneill-pill:not([hidden])):has(.aw-sg-wrap:not([hidden])), body:has(.aw-first-light:not([hidden])):has(.aw-sg-wrap:not([hidden]))) button.aw-cg-trigger {
    top: max(152px, calc(env(safe-area-inset-top, 0px) + 140px));
  }
  :where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-sg-wrap:not([hidden]))) button.aw-cg-trigger {
    top: max(196px, calc(env(safe-area-inset-top, 0px) + 184px));
  }
}
button.aw-cg-trigger:hover {
  background: #1b2840;
  background-color: #1b2840;
  border-color: #baefff;
}
button.aw-cg-trigger:focus-visible,
dialog.aw-cg-dialog button:focus-visible,
dialog.aw-cg-dialog input.aw-cg-search-input:focus-visible {
  outline: 2px solid #ffc872;
  outline-offset: 2px;
}
html.aw-clean button.aw-cg-trigger,
body.aw-clean button.aw-cg-trigger,
.aw-clean button.aw-cg-trigger,
body:has(.aw-ui.aw-clean) button.aw-cg-trigger,
html.aw-clean dialog.aw-cg-dialog,
body.aw-clean dialog.aw-cg-dialog,
.aw-clean dialog.aw-cg-dialog,
body:has(.aw-ui.aw-clean) dialog.aw-cg-dialog {
  display: none;
}
dialog.aw-cg-dialog {
  box-sizing: border-box;
  overscroll-behavior: contain;
  width: min(44rem, calc(100dvw - 2rem));
  max-height: calc(100dvh - 2.5rem);
  margin: auto;
  padding: 1rem 1.2rem;
  border-radius: 14px;
  border: 1px solid #6ba9d6;
  background: #0e1522;
  background-color: #0e1522;
  color: #f4f7fc;
  font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
  font-size: 13px;
  line-height: 1.4;
  box-shadow: 0 24px 56px rgba(0, 0, 0, 0.72);
  overflow-y: auto;
}
@media (max-width: 600px) {
  dialog.aw-cg-dialog {
    width: calc(100dvw - 16px);
    max-width: calc(100dvw - 16px);
    padding: 0.78rem 0.85rem;
  }
  .aw-cg-close,
  .aw-cg-mode-btn,
  dialog.aw-cg-dialog button.aw-cg-device-filter,
  dialog.aw-cg-dialog button.aw-cg-copy-btn,
  dialog.aw-cg-dialog button.aw-cg-search-clear {
    min-height: 44px;
  }
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) dialog.aw-cg-dialog,
:where(body:has(.aw-toast.aw-show)) dialog.aw-cg-dialog {
  max-height: calc(100dvh - 196px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden]))) dialog.aw-cg-dialog,
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) dialog.aw-cg-dialog {
  max-height: calc(100dvh - 248px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) dialog.aw-cg-dialog {
  max-height: calc(100dvh - 300px);
}
dialog.aw-cg-dialog::backdrop {
  background: rgba(6, 9, 14, 0.68);
}
.aw-cg-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 0.45rem;
}
.aw-cg-title {
  margin: 0;
  min-width: 0;
  font-size: 1.15em;
  font-weight: 700;
  color: #f4f7fc;
}
.aw-cg-close {
  flex-shrink: 0;
  white-space: nowrap;
  padding: 0.35em 0.75em;
  border-radius: 7px;
  border: 1px solid #5c7094;
  background: #141c2c;
  background-color: #141c2c;
  color: #f4f7fc;
  font: 600 12px/1.2 inherit;
  cursor: pointer;
}
.aw-cg-close:hover {
  background: #1f2c44;
  background-color: #1f2c44;
  border-color: #93e5ff;
}
.aw-cg-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: 0.85rem;
  padding-bottom: 0.65rem;
  border-bottom: 1px solid #29364e;
}
.aw-cg-modes {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}
.aw-cg-mode-btn {
  padding: 0.36em 0.72em;
  border-radius: 7px;
  border: 1px solid #596c8c;
  background: #141c2c;
  background-color: #141c2c;
  color: #f4f7fc;
  font: 600 12px/1.2 inherit;
  cursor: pointer;
}
.aw-cg-mode-btn:hover {
  background: #1f2c44;
  background-color: #1f2c44;
  border-color: #93e5ff;
}
.aw-cg-mode-btn[aria-pressed="true"] {
  background: #2c2416;
  background-color: #2c2416;
  color: #ffe3ab;
  border-color: #ffc872;
}
.aw-cg-a11y-status {
  margin: 0;
  font-size: 12px;
  color: #cbd7ea;
}
.aw-cg-search {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
  margin-bottom: 0.85rem;
  padding: 0.48rem 0.6rem;
  border-radius: 9px;
  border: 1px solid #354764;
  background: #0a101b;
  background-color: #0a101b;
}
dialog.aw-cg-dialog input.aw-cg-search-input {
  flex: 1 1 13rem;
  min-height: 32px;
  padding: 0.34rem 0.62rem;
  border-radius: 7px;
  border: 1px solid #4f6385;
  background: #141c2c;
  background-color: #141c2c;
  color: #f4f7fc;
  font: 500 12.5px/1.25 inherit;
}
dialog.aw-cg-dialog input.aw-cg-search-input::placeholder {
  color: #a9bdd8;
}
.aw-cg-search-count {
  font-size: 11.5px;
  font-weight: 600;
  color: #93e5ff;
  font-variant-numeric: tabular-nums;
}
dialog.aw-cg-dialog button.aw-cg-search-clear {
  padding: 0.32em 0.68em;
  border-radius: 7px;
  border: 1px solid #63799e;
  background: #182336;
  background-color: #182336;
  color: #f4f7fc;
  font: 600 12px/1.2 inherit;
  cursor: pointer;
}
dialog.aw-cg-dialog button.aw-cg-search-clear:hover {
  background: #23334e;
  background-color: #23334e;
  border-color: #93e5ff;
}
dialog.aw-cg-dialog button.aw-cg-search-clear[hidden],
.aw-cg-empty[hidden] {
  display: none;
}
.aw-cg-device-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.45rem;
  flex: 1 0 100%;
  padding-top: 0.38rem;
  border-top: 1px solid #24334b;
}
.aw-cg-device-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 0.32rem;
}
dialog.aw-cg-dialog button.aw-cg-device-filter {
  padding: 0.28em 0.65em;
  border-radius: 999px;
  border: 1px solid #596c8c;
  background: #141c2c;
  background-color: #141c2c;
  color: #f4f7fc;
  font: 600 11.5px/1.2 inherit;
  cursor: pointer;
}
dialog.aw-cg-dialog button.aw-cg-device-filter:hover {
  background: #1f2c44;
  background-color: #1f2c44;
  border-color: #93e5ff;
}
dialog.aw-cg-dialog button.aw-cg-device-filter[aria-pressed="true"] {
  background: #075985;
  background-color: #075985;
  color: #f8fafc;
  border-color: #7dd3fc;
}
.aw-cg-copy-wrap {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
}
dialog.aw-cg-dialog button.aw-cg-copy-btn {
  padding: 0.3em 0.72em;
  border-radius: 7px;
  border: 1px solid #7dd3fc;
  background: #075985;
  background-color: #075985;
  color: #f8fafc;
  font: 600 11.5px/1.2 inherit;
  cursor: pointer;
  white-space: nowrap;
}
dialog.aw-cg-dialog button.aw-cg-copy-btn:hover {
  background: #0369a1;
  background-color: #0369a1;
  border-color: #bae6fd;
}
.aw-cg-copy-status {
  font-size: 11px;
  color: #bae6fd;
  min-height: 14px;
}
.aw-cg-empty {
  grid-column: 1 / -1;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.75rem 0.85rem;
  border-radius: 9px;
  border: 1px dashed #4f6385;
  background: #101724;
  background-color: #101724;
  color: #cbd7ea;
  font-size: 12.5px;
}
.aw-cg-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1rem;
}
@media (max-width: 660px) {
  .aw-cg-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
.aw-cg-group-title {
  margin: 0 0 0.5rem;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #93e5ff;
}
.aw-cg-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.48rem;
}
.aw-cg-row {
  display: flex;
  flex-direction: column;
  gap: 0.14rem;
  padding-bottom: 0.42rem;
  border-bottom: 1px solid rgba(148, 197, 255, 0.12);
}
.aw-cg-row-top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.6rem;
}
.aw-cg-action {
  font-weight: 600;
  color: #f4f7fc;
}
.aw-cg-kbd {
  display: inline-block;
  padding: 0.12em 0.48em;
  border-radius: 5px;
  border: 1px solid #4f6385;
  background: #182336;
  background-color: #182336;
  color: #ffe3ab;
  font: 600 11.5px/1.3 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.aw-cg-note {
  font-size: 11.5px;
  color: #cbd7ea;
}
@media (prefers-reduced-motion: reduce) {
  button.aw-cg-trigger,
  dialog.aw-cg-dialog,
  .aw-cg-mode-btn,
  .aw-cg-close,
  dialog.aw-cg-dialog input.aw-cg-search-input,
  dialog.aw-cg-dialog button.aw-cg-search-clear,
  dialog.aw-cg-dialog button.aw-cg-device-filter,
  dialog.aw-cg-dialog button.aw-cg-copy-btn {
    transition: none;
    animation: none;
  }
}
@media (forced-colors: active) {
  button.aw-cg-trigger,
  button.aw-cg-trigger:hover,
  button.aw-cg-trigger:focus-visible,
  .aw-cg-mode-btn,
  .aw-cg-mode-btn:hover,
  .aw-cg-mode-btn:focus-visible,
  .aw-cg-close,
  .aw-cg-close:hover,
  .aw-cg-close:focus-visible,
  dialog.aw-cg-dialog button.aw-cg-search-clear,
  dialog.aw-cg-dialog button.aw-cg-search-clear:hover,
  dialog.aw-cg-dialog button.aw-cg-search-clear:focus-visible,
  dialog.aw-cg-dialog button.aw-cg-device-filter,
  dialog.aw-cg-dialog button.aw-cg-device-filter:hover,
  dialog.aw-cg-dialog button.aw-cg-device-filter:focus-visible,
  dialog.aw-cg-dialog button.aw-cg-copy-btn,
  dialog.aw-cg-dialog button.aw-cg-copy-btn:hover,
  dialog.aw-cg-dialog button.aw-cg-copy-btn:focus-visible {
    forced-color-adjust: auto;
    background: ButtonFace;
    background-color: ButtonFace;
    color: ButtonText;
    border-color: ButtonText;
  }
  dialog.aw-cg-dialog,
  .aw-cg-search,
  .aw-cg-empty,
  .aw-cg-kbd {
    forced-color-adjust: auto;
    background: Canvas;
    background-color: Canvas;
    color: CanvasText;
    border-color: CanvasText;
    box-shadow: none;
  }
  dialog.aw-cg-dialog input.aw-cg-search-input,
  dialog.aw-cg-dialog input.aw-cg-search-input:focus-visible {
    forced-color-adjust: auto;
    background: Field;
    background-color: Field;
    color: FieldText;
    border-color: FieldText;
  }
  .aw-cg-title,
  .aw-cg-a11y-status,
  .aw-cg-search-count,
  .aw-cg-copy-status,
  .aw-cg-group-title,
  .aw-cg-action,
  .aw-cg-note {
    forced-color-adjust: auto;
    color: CanvasText;
  }
  dialog.aw-cg-dialog input.aw-cg-search-input::placeholder {
    color: GrayText;
    opacity: 1;
  }
  .aw-cg-meta,
  .aw-cg-device-bar,
  .aw-cg-row {
    border-color: CanvasText;
  }
  button.aw-cg-trigger:focus-visible,
  dialog.aw-cg-dialog button:focus-visible,
  dialog.aw-cg-dialog input.aw-cg-search-input:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
  .aw-cg-mode-btn[aria-pressed="true"],
  .aw-cg-mode-btn[aria-pressed="true"]:hover,
  .aw-cg-mode-btn[aria-pressed="true"]:focus-visible,
  dialog.aw-cg-dialog button.aw-cg-device-filter[aria-pressed="true"],
  dialog.aw-cg-dialog button.aw-cg-device-filter[aria-pressed="true"]:hover,
  dialog.aw-cg-dialog button.aw-cg-device-filter[aria-pressed="true"]:focus-visible {
    background: Highlight;
    background-color: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
}
`,w=new WeakMap;function ne(e){let t=w.get(e)??0;if(w.set(e,t+1),typeof e.getElementById==`function`&&e.getElementById(`aw-controls-guide-style`))return!0;if(e.head&&typeof e.head.appendChild==`function`){let t=e.createElement(`style`);return t.id=S,t.textContent=C,e.head.appendChild(t),!0}return!0}function re(e){if(!e)return;let t=w.get(e)??0;if(t<=1){w.delete(e);try{e.getElementById?.(S)?.remove?.()}catch{}}else w.set(e,t-1)}function T(t,a={}){let s=a&&typeof a==`object`&&!Array.isArray(a)?a:{},u=s.doc??(typeof document<`u`?document:void 0),d=s.win??(typeof window<`u`?window:void 0),f=s.storage;if(f===void 0)try{f=d?.localStorage??null}catch{f=null}let S=!1,C=!1,w=!1,T=!1,E=s.initialMode??h(d),D=`all`,O=p(f),k=``,A=null,j=null,M=!1,N=null,P=null,F=null,I=null,L=null,R=null,z=null,B=null,V=new Map,H=new Map;function U(){return v(_(E,O),k,D)}function W(){if(!P||!B||!F||!u)return;for(let[e,t]of V)t.setAttribute(`aria-pressed`,e===E?`true`:`false`);for(let[e,t]of H)t.setAttribute(`aria-pressed`,e===D?`true`:`false`);let e=g(O.oneHandedPreset),t=O.holdToToggleInput?`Toggle`:`Hold`;F.textContent=`Preset: ${e} · Sprint/Survey: ${t}`;let{groups:n,matchedRows:r,totalRows:i}=U(),a=k.trim().length>0,o=a||D!==`all`;if(I&&I.value!==k&&(I.value=k),L&&(L.textContent=o?`Showing ${r} of ${i} controls`:`${i} controls`),R&&(R.hidden=!o),B.replaceChildren(),n.length===0){let e=u.createElement(`div`);e.className=`aw-cg-empty`,e.setAttribute(`data-empty-filter`,`true`);let t=u.createElement(`span`);t.textContent=a?`No controls match "${k.trim()}".`:`No controls match the selected device filter.`;let n=u.createElement(`button`);n.type=`button`,n.className=`aw-cg-search-clear`,n.textContent=`Clear filter`,n.addEventListener(`click`,()=>{S||(D=`all`,k=``,W(),I?.focus?.())}),e.appendChild(t),e.appendChild(n),B.appendChild(e)}else for(let e of n){let t=u.createElement(`section`);t.setAttribute(`data-group`,e.id);let n=u.createElement(`h3`);n.className=`aw-cg-group-title`,n.textContent=e.title,t.appendChild(n);let r=u.createElement(`ul`);r.className=`aw-cg-list`;for(let t of e.rows){let e=u.createElement(`li`);e.className=`aw-cg-row`;let n=u.createElement(`div`);n.className=`aw-cg-row-top`;let i=u.createElement(`span`);i.className=`aw-cg-action`,i.textContent=t.action;let a=u.createElement(`kbd`);if(a.className=`aw-cg-kbd`,a.textContent=t.keys,n.appendChild(i),n.appendChild(a),e.appendChild(n),t.note){let n=u.createElement(`span`);n.className=`aw-cg-note`,n.textContent=t.note,e.appendChild(n)}r.appendChild(e)}t.appendChild(r),B.appendChild(t)}}function ie(){if(!u||typeof u.createElement!=`function`||(M=ne(u),!u.body||typeof u.body.appendChild!=`function`))return;let e=u.createElement(`button`);e.type=`button`,e.className=ee,e.setAttribute(`data-panel`,`controls-guide`),e.setAttribute(`aria-label`,`Open Controls Quick-Reference Guide (?)`),e.setAttribute(`aria-haspopup`,`dialog`),e.setAttribute(`aria-expanded`,`false`),e.textContent=`?`,e.addEventListener(`click`,()=>{S||J()}),u.body.appendChild(e),N=e;let t=u.createElement(`dialog`);t.className=te,t.setAttribute(`aria-label`,`Controls Quick-Reference Guide`);let n=u.createElement(`div`);n.className=`aw-cg-head`;let r=u.createElement(`h2`);r.className=`aw-cg-title`,r.textContent=`Controls Quick-Reference Guide`;let a=u.createElement(`button`);a.type=`button`,a.className=`aw-cg-close`,a.setAttribute(`aria-label`,`Close Controls Guide`),a.textContent=`Close (Esc)`,a.addEventListener(`click`,()=>{S||q()}),n.appendChild(r),n.appendChild(a);let o=u.createElement(`div`);o.className=`aw-cg-meta`;let s=u.createElement(`div`);s.className=`aw-cg-modes`,s.setAttribute(`role`,`group`),s.setAttribute(`aria-label`,`Input Device Mode`);for(let e of l){let t=u.createElement(`button`);t.type=`button`,t.className=`aw-cg-mode-btn`,t.setAttribute(`data-mode`,e.id),t.setAttribute(`aria-pressed`,e.id===E?`true`:`false`),t.textContent=e.label,t.addEventListener(`click`,()=>{S||(w=!0,Y(e.id))}),V.set(e.id,t),s.appendChild(t)}let d=u.createElement(`p`);d.className=`aw-cg-a11y-status`,o.appendChild(s),o.appendChild(d);let f=u.createElement(`div`);f.className=`aw-cg-search`,f.setAttribute(`role`,`search`);let p=u.createElement(`input`);p.type=`search`,p.className=`aw-cg-search-input`,p.setAttribute(`role`,`searchbox`),p.setAttribute(`aria-label`,`Filter controls and hotkeys`),p.placeholder=`Filter hotkeys, tools, O’Neill, Alt+Shift…`,p.addEventListener(`input`,()=>{S||Z(p.value)});let m=u.createElement(`span`);m.className=`aw-cg-search-count`,m.setAttribute(`role`,`status`),m.setAttribute(`aria-live`,`polite`);let h=u.createElement(`button`);h.type=`button`,h.className=`aw-cg-search-clear`,h.setAttribute(`aria-label`,`Clear controls filter`),h.textContent=`Clear`,h.hidden=!0,h.addEventListener(`click`,()=>{S||(D=`all`,k=``,W(),p.focus())});let g=u.createElement(`div`);g.className=`aw-cg-device-bar`;let _=u.createElement(`div`);_.className=`aw-cg-device-filters`,_.setAttribute(`role`,`group`),_.setAttribute(`aria-label`,`Filter controls by input device`);for(let e of c){let t=u.createElement(`button`);t.type=`button`,t.className=`aw-cg-device-filter`,t.setAttribute(`data-device-filter`,e.id),t.setAttribute(`aria-pressed`,e.id===D?`true`:`false`),t.textContent=e.label,t.addEventListener(`click`,()=>{S||X(e.id)}),H.set(e.id,t),_.appendChild(t)}let v=u.createElement(`div`);v.className=`aw-cg-copy-wrap`;let y=u.createElement(`button`);y.type=`button`,y.className=`aw-cg-copy-btn`,y.setAttribute(`data-action`,`copy-cheat-sheet`),y.textContent=`Copy Cheat Sheet`,y.addEventListener(`click`,()=>{S||$()});let b=u.createElement(`span`);b.className=`aw-cg-copy-status`,b.setAttribute(`data-cg-copy-status`,``),b.setAttribute(`role`,`status`),b.setAttribute(`aria-live`,`polite`),v.appendChild(y),v.appendChild(b),g.appendChild(_),g.appendChild(v),f.appendChild(p),f.appendChild(m),f.appendChild(h),f.appendChild(g);let x=u.createElement(`div`);x.className=`aw-cg-grid`,t.appendChild(n),t.appendChild(o),t.appendChild(f),t.appendChild(x),t.addEventListener(`cancel`,e=>{e.preventDefault(),S||(k.trim().length>0?(Z(``),p.focus()):q())}),t.addEventListener(`close`,()=>{!S&&C&&(G(),i.event(`controls_guide.toggle`,{open:!1,mode:E}))}),t.addEventListener(`click`,e=>{if(!(S||e.target!==t)){if(typeof t.getBoundingClientRect==`function`)try{let n=t.getBoundingClientRect();if(n&&n.width>0&&n.height>0){let t=e;if(t.clientX>=n.left&&t.clientX<=n.right&&t.clientY>=n.top&&t.clientY<=n.bottom)return}}catch{}q()}}),u.body.appendChild(t),P=t,F=d,I=p,L=m,R=h,z=b,B=x,W()}function ae(){let e=A;if(A=null,!n(u)&&e?.isConnected&&typeof e.focus==`function`)try{e.focus()}catch{}}function G(){C=!1,k.length>0&&(k=``,I&&(I.value=``)),D=`all`,N?.setAttribute(`aria-expanded`,`false`),ae()}function K(){if(!(S||C)){C=!0,!T&&f&&(O=p(f)),W(),A=u?.activeElement??N;try{t.exitPointerLock?.()}catch{}if(P){if(P.isConnected&&typeof P.showModal==`function`)try{P.showModal()}catch{P.setAttribute(`open`,``)}else P.setAttribute(`open`,``)}N?.setAttribute(`aria-expanded`,`true`);try{i.event(`controls_guide.toggle`,{open:!0,mode:E})}catch{}}}function q(){let e=!!(P?.open||P?.hasAttribute?.(`open`));if(C||e){if(G(),P){if(typeof P.close==`function`&&P.open)try{P.close()}catch{P.removeAttribute(`open`)}else P.removeAttribute(`open`)}if(!S)try{i.event(`controls_guide.toggle`,{open:!1,mode:E})}catch{}}}function J(){return!S&&(C?q():K(),C)}function Y(e){S||e===E||(E=e,W())}function X(e){S||e===D||(D=e,W())}function Z(e){if(S)return;let t=typeof e==`string`?e:``;t!==k&&(k=t,W())}function Q(){let{groups:e}=U();return y(e,{mode:E,a11y:O,deviceFilter:D,query:k})}async function oe(e){if(typeof s.copyText==`function`)try{return await s.copyText(e),!0}catch{return!1}try{let t=d?.navigator?.clipboard;if(t&&typeof t.writeText==`function`)return await t.writeText(e),!0}catch{}if(u?.body&&typeof u.execCommand==`function`){let t=u.createElement(`textarea`);try{return t.value=e,t.setAttribute(`readonly`,``),t.setAttribute(`aria-hidden`,`true`),t.style&&(t.style.position=`fixed`,t.style.opacity=`0`,t.style.pointerEvents=`none`),u.body.appendChild(t),t.select?.(),!!u.execCommand(`copy`)}catch{return!1}finally{t.remove()}}return!1}function se(e){z&&(z.textContent=e,j!==null&&typeof d?.clearTimeout==`function`&&(d.clearTimeout(j),j=null),e&&typeof d?.setTimeout==`function`&&(j=d.setTimeout(()=>{j=null,!S&&z&&(z.textContent=``)},2500),j.unref?.()))}async function $(){if(S)return!1;let e=await oe(Q());return!S&&(se(e?`Copied Markdown cheat sheet`:`Copy unavailable`),e)}let ce=u?{get activeElement(){let e=u.activeElement;return e===I?null:e},get documentElement(){return u.documentElement},querySelector(e){return e===`dialog[open]`||e===`[aria-modal="true"]:not([hidden])`?b(u,P)?{}:null:typeof u.querySelector==`function`?u.querySelector(e):null}}:void 0,le=e=>!!(I&&e.target===I),ue=t=>{if(S)return;let n=t;if((C||P?.open||P?.hasAttribute?.(`open`))&&(n.key===`Escape`||n.code===`Escape`)){let t=le(n)?{key:n.key,code:n.code,defaultPrevented:n.defaultPrevented,repeat:n.repeat,isComposing:n.isComposing,keyCode:n.keyCode,altKey:n.altKey,ctrlKey:n.ctrlKey,metaKey:n.metaKey,shiftKey:n.shiftKey,target:null}:n;if(!e(t,ce))return;if(k.trim().length>0){n.preventDefault?.(),n.stopPropagation?.(),Z(``),I?.focus?.();return}n.preventDefault?.(),n.stopPropagation?.(),q()}else!w&&E!==`keyboard`&&!r(n,u)&&Y(`keyboard`),x(n,u,P)&&(n.preventDefault?.(),J())},de=e=>{if(S||w)return;let t=e;t.pointerType===`touch`&&E!==`touch`?Y(`touch`):t.pointerType===`mouse`&&E===`touch`&&Y(`keyboard`)},fe=()=>{S||w||Y(`gamepad`)},pe=e=>{if(S)return;T=!0;let t=m(O,e.detail);t!==O&&(O=t,W())},me=e=>{if(S)return;let t=e;if(t.key!==null&&t.key!==void 0&&t.key!==`arcward.a11y.v1`)return;let n=p(f);(n.oneHandedPreset!==O.oneHandedPreset||n.holdToToggleInput!==O.holdToToggleInput)&&(O=n,W())};return ie(),d?.addEventListener(`keydown`,ue,!0),d?.addEventListener(`pointerdown`,de),d?.addEventListener(`gamepadconnected`,fe),d?.addEventListener(`storage`,me),u?.addEventListener(o,pe),{isOpen:()=>C,open:K,close:q,toggle:J,getInputMode:()=>E,setInputMode:Y,getDeviceFilter:()=>D,setDeviceFilter:X,getFilterQuery:()=>k,setFilterQuery:Z,getCheatSheetMarkdown:Q,copyCheatSheet:$,getA11ySnapshot:()=>({...O}),stop(){if(!S){S=!0,j!==null&&typeof d?.clearTimeout==`function`&&(d.clearTimeout(j),j=null),q();for(let e of[()=>d?.removeEventListener(`keydown`,ue,!0),()=>d?.removeEventListener(`pointerdown`,de),()=>d?.removeEventListener(`gamepadconnected`,fe),()=>d?.removeEventListener(`storage`,me),()=>u?.removeEventListener(o,pe),()=>N?.remove(),()=>P?.remove(),()=>{M&&(M=!1,re(u))}])try{e()}catch{}N=null,P=null,F=null,I=null,L=null,R=null,z=null,B=null,V.clear(),H.clear(),A=null}}}}export{T as attachControlsGuide};