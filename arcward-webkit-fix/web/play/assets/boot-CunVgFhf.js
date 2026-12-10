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
const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["assets/flags-CDBLZt8s.js","assets/rolldown-runtime-DK3Fl9T5.js","assets/compose-CLTiRb73.js","assets/frame-yield-Ci6ZZjFz.js"])))=>i.map(i=>d[i]);
import{H as e,K as t,U as n,W as r,un as i,zn as a}from"./frame-yield-Ci6ZZjFz.js";import{$ as o,Q as s,X as c,Z as l,et as u,nt as d,tt as f}from"./src-BAAQ4ZW8.js";import{n as p,t as m}from"./url-BfmQ5nRU.js";var h=[`render-hifi`,`atmo-hifi`,`models`,`craft`,`digging`,`audio-stings`,`audio-soundscape`,`fauna`,`ecology`,`weather`,`weather-precip`,`terminator-weather`,`underground-caves`,`caves-lighting`,`ring-thermals`,`transit`,`signal-cairns`,`echo-stones`,`world-markings`,`lore-decoder`,`building`,`gear`,`survival`,`system-space`],g=[{id:`living-world`,label:`Living World`,summary:`Flagship Living Explore bundle: optical spectacles, living weather, Audio Director, Controls Guide & auto-HUD.`,flags:[`living-explore`]},{id:`scenic-flight`,label:`Scenic Flight`,summary:`Soaring variometer HUD, Orbital & O’Neill mini-map, sunlit rising thermals, guided scenic flyover & hi-fi skies.`,flags:[`soaring-hud`,`ring-minimap`,`thermal-plumes`,`scenic-tour`,`sky-delighters`,`render-hifi`,`atmo-hifi`]},{id:`oneill-habitat`,label:`O'Neill Habitat`,summary:`Closed O’Neill cylinder end-caps & 3+3 windows, 26+-generator World Lab switcher & live microgravity g(h) telemetry.`,flags:[`oneill-cylinder`,`world-lab`,`habitat-telemetry`]},{id:`ai-agents-multiplayer`,label:`Shared Worlds & AI Party`,summary:`Full multiplayer & AI party suite: Shared Worlds Directory, live /w/ presence beacons, synced edits, autonomous companions & MCP bridge.`,flags:[`webmcp`,`agent-explorer`,`mcp-connect`,`shared-directory`,`live-presence`,`shared-edits`]},{id:`oneill-showcase`,label:`O'Neill Showcase`,summary:`Complete O’Neill Island Three living-cylinder expedition: 3+3 windows, Living Explore spectacles, interior Scenic Tour, autopilot, World Lab, Field Guide & mini-map.`,flags:[`oneill-cylinder`,`living-explore`,`world-lab`,`habitat-telemetry`,`scenic-tour`,`flight-autopilot`,`field-guide`,`ring-minimap`]},{id:`ai-agent-multiplayer`,label:`AI Agents & MCP Lab`,summary:`WebMCP in-browser agent tools, Remote MCP CLI snippets, autonomous AI companions, live /w/ presence & collaborative shared edits.`,flags:[`webmcp`,`mcp-connect`,`agent-explorer`,`live-presence`,`shared-edits`]}],_=[{id:`m3-living-ring-showcase`,label:`M3 Living Ring Showcase`,summary:`M3 Living Ring expedition: live ecology, interactive fauna, seasonal migration flocks, cloud glories, underground caves, focused headlamp lighting, starwell beams & Living Explore spectacles.`,flags:[`ecology`,`fauna`,`migration-flocks`,`cloud-glories`,`underground-caves`,`caves-lighting`,`starwell-beams`,`living-explore`]},{id:`m4-shared-transit-showcase`,label:`M4 Shared Worlds & Transit Showcase`,summary:`M4 collaborative /w/ exploration: synced shared edits, live multiplayer presence, tube & rim-wall transit, orbital relays, 3D physical artifacts, WebMCP agent tools & AI Explorer.`,flags:[`shared-edits`,`live-presence`,`transit`,`orbital-relays`,`physical-artifacts`,`webmcp`,`agent-explorer`]},{id:`m5-survival-shelter-showcase`,label:`M5 Survival & Shelter Showcase`,summary:`M5 playable survival & shelter loop: climate & crafting vitals, modular shelter building, Surface Nets digging, expedition gear & Audio Director.`,flags:[`survival`,`building`,`digging`,`gear`,`audio-director`]},{id:`m6-beyond-ring-showcase`,label:`M6 Beyond the Ring Showcase`,summary:`M6 orbital departure & high-altitude flight: whole-ring System Space, Builders’ Jump Gate, rim launch & rim-wall plumes, Ringworld Flight megastructures, Soaring HUD & orbital mini-map.`,flags:[`system-space`,`builders-gate`,`rim-launch-plumes`,`rim-wall-plumes`,`ringworld-flight`,`soaring-hud`,`ring-minimap`]}],v=[{id:`flycycle-flight`,label:`M2 Flycycle & Ship Flight`,summary:`Thermal soaring, Flycycle & Personal Ship cycling (G), Chord Drive pulse climbs (G / H), 3D craft models & stings.`,flags:[`render-hifi`,`models`,`craft`,`chord-drive`,`ring-thermals`,`arch-sightlines`,`audio-soundscape`,`audio-stings`]}],y={digging:`Smooth Surface Nets terrain excavation, core sampling & OPFS edit persistence (Q carve/apply, Shift+Q HUD).`,"living-explore":`Flagship Living Explore v5 bundle: 30+ zero-HUD optical & living-world spectacles, living weather, Audio Director, Controls Guide & 4 Preset Packs (Alt+Shift+L).`,"world-lab":`World Lab v8 switcher for Open Ringworlds, Island Three, Rama O’Neill cylinders, 26+ pluggable world generators, category chips, search & Copy Link (Alt+Shift+0).`,"oneill-cylinder":`Closed O’Neill habitat cylinder end-caps, Option B 3+3 window bands, axial microgravity & mirrored solar vistas.`,"habitat-telemetry":`Habitat Telemetry v3: generator physics profile, Option B seam proximity, live tAt() solar clock & Copy Telemetry Snapshot (Alt+Shift+Y).`,"soaring-hud":`Soaring HUD v2: Total-Energy variometer, O’Neill gravity & ceiling envelope, m/s|km/h toggle & Option B strip banner (Alt+Shift+6).`,"ring-minimap":`Live SVG Ringworld orbital terminator map & O’Neill 3+3 cross-section with radial 0g altitude dot (Alt+Shift+5).`,"sound-mixer":`Sound Mixer v3: interactive category mixer, 5 acoustic presets & live habitat/Option B acoustic status (Alt+Shift+4).`,"audio-compass":`Audio Compass v7: directional spatial sound radar, 26+-generator soundscape profiles & Copy Acoustic Snapshot (Alt+Shift+8).`,"shared-directory":`Shared Worlds Directory v3: browse active /w/ worlds with habitat/generator filters, live counts & MCP join CLI copy (Alt+Shift+7).`,"photo-studio":`Photo Studio v4: 26+ generator postcard stamps, 4:3 framing, live compass bearing, WCAG AAA copy & PNG export (Alt+Shift+9).`,"scenic-tour":`Scenic Tour v3: O’Neill cylinder interior flythrough & pluggable world-generator spline tours with instant player take-over (Alt+Shift+U).`,"ring-atlas":`Ring Atlas v3: visual landmark search/filter, Option B 3+3 sector overlay, bookmarks & 1-click Copy Pin Link (Alt+Shift+Z).`,"offline-cache":`Bounded 32 MiB static asset pre-warm cache & instant last-spot session resume (Alt+Shift+Q).`,"agent-explorer":`Autonomous AI Explorer v3 with 4 exploration personas, O’Neill Option B safe pathing, live perception readout & MCP prompt copy (Alt+Shift+G).`,"mcp-connect":`MCP Connect v5: WebMCP v7 (18 tools) & Remote MCP v8 (18 tools / 6 resources) directories, habitat-aware CLI snippets & 1-click Copy (Alt+Shift+N).`,"controls-guide":`Controls Guide v3: Wave 600+ hotkey reference, input-device filter & 1-click Markdown Cheat Sheet copy (?).`,"contextual-hud":`Quietly fades idle HUD chrome during exploration; hover edges or press Alt+Shift+K to reveal.`,"weather-coupled":`World-coupled living rainstorms, gusts, shifting cloud decks & localized downpours.`,"audio-director":`Adaptive soundscape director mixing biome, altitude, storm & habitat acoustics with WCAG captions (Alt+Shift+D).`,"thermal-plumes":`Diegetic sunlit mist & pollen rising thermal updraft ribbons for soaring flight.`,"shared-edits":`Phase-3 collaborative synced digging & building on /w/ shared worlds with optimistic rollback (Alt+Shift+X).`,"live-presence":`Live Presence v2: /r/ <-> /w/ mode toggle, Human+AI co-explorer roster drawer, 1-click /w/ invite & stealth default (Alt+Shift+P).`,"perf-profiler":`Live 300-frame sparkline, p50/p95/p99 frame times, GPU pass bars & JSON snapshot copy (Alt+Shift+O).`,"expedition-journal":`Expedition Journal v4: searchbox, habitat/bookmark filters, 26+-generator Markdown log & discovered landmark milestones (Alt+Shift+1).`,"fast-travel":`Scenic Waypoint Warp launcher for 1-click leaps across ring sectors & curated overlooks (Alt+Shift+2).`,"field-guide":`Live Naturalist & Astrophysics Field Guide with contextual habitat physics cards & auto-discovery milestones (Alt+Shift+3).`,"flight-autopilot":`Autonomous Ringworld & O’Neill flight autopilot with altitude hold, heading cruise & Option B glass-window avoidance.`,"explorer-avatars":`Visible 3D explorer & badged AI companion avatars moving live across /w/ shared worlds.`,"rim-aurora":`Nocturnal orbital rim aurora curtains & geomagnetic glow across high-latitude night skies.`,"starwell-beams":`Volumetric sunlit starwell crepuscular rays shining across distant orbital arches.`,"arch-sunbeams":`High-altitude orbital arch sunbeams piercing cloud layers along the spinward horizon.`,"landing-beacons":`Illuminated ground & harbour landing beacons guiding dusk and night flight approaches.`,"craft-boost-gates":`Aerial slipstream boost gates & luminous flight rings along high-speed soaring corridors.`,"craft-slipstream":`Aerodynamic wingtip & fuselage slipstream ribbons trailing high-speed flight craft.`,"flight-trials":`Timed aerial checkpoint courses & precision glider/flycycle soaring trials.`,"ringworld-flight":`Curated Niven Ringworld & high-speed aerial flight showcase combining 3D craft, orbital megastructures & flight spectacles.`,"warp-streaks":`Relativistic high-speed flight warp streaks radiating across the sky during boost climbs & chord dives.`,"rim-spires":`Colossal Ringworld rim-wall structural spires & atmospheric tether towers rising along distant horizon flanks.`,"space-tethers":`Orbital elevator cables & illuminated space-tether ribbons anchoring habitat rims toward zenith.`,"sky-riders":`Distant high-altitude patrol gliders and orbital skiffs cruising along sunlit ring corridors.`,"craft-sonic-cone":`Transonic vapor condensation cone & shock shimmer forming around craft approaching Mach 1.`,"boost-overdrive":`High-energy craft overdrive thruster plumes & peak-Mach surge visual feedback.`,"starship-docks":`Illuminated orbital starship dock silhouettes and beacon pylons poised above ring ports.`,"builders-gate":`Colossal Builders’ Inter-Ring Jump Gate megastructure & luminous harmonic aperture above rim orbit.`,"rim-launch-plumes":`High-altitude magnetic rim-wall launch plume exhaust ribbons & orbital transfer vapour trails.`,"orbital-relays":`High-altitude sunlit orbital relay constellation & harmonic inter-ring beacon flashes.`,"migration-flocks":`Ecology-coupled seasonal bird & glider migration flocks banking along live wind corridors.`,"rim-wall-plumes":`Giant atmospheric rim-wall spill plumes & high-altitude vapour sheets venting along ring walls.`,"cloud-glories":`Diffractive Brocken-spectre cloud glory rings & sunlit water-droplet coronas over cloud decks.`,"physical-artifacts":`3D WebGPU physical Builders’ relics, cairn prisms & wayfinding artifacts grounded across the habitat.`},b=[{id:`arch-earthshine`,label:`Arch Earthshine`,milestone:`m6-beyond-ring`,description:`Opposite-wall nocturnal archlight sky bounce illuminating Ringworld night horizons.`},{id:`endcap-veil`,label:`O’Neill End-Cap Veil`,milestone:`m6-beyond-ring`,description:`O’Neill cylinder hemispherical end-cap atmospheric veil & luminous zero-G axial hub halo.`},{id:`oneill-mirror-glint`,label:`O’Neill Mirror Glint`,milestone:`m6-beyond-ring`,description:`45-degree O’Neill solar mirror sky-glint & sunlit structural mullion bands across Option B windows.`},{id:`green-flash`,label:`Emerald Green Flash`,milestone:`m3-living-ring`,description:`Grazing-horizon sunset and sunrise refractive atmospheric emerald-cyan dispersion flash.`},{id:`subsun-glint`,label:`Aviator Subsun Glint`,milestone:`m3-living-ring`,description:`High-altitude aviator subsun ice-plate mirror reflection shimmering beneath cloud decks.`},{id:`solar-corona`,label:`Eclipse Solar Corona`,milestone:`m6-beyond-ring`,description:`Shadow-square eclipse solar corona helmet streamers and luminous diamond-ring flare.`},{id:`circumzenithal-arc`,label:`Circumzenithal Arc`,milestone:`m3-living-ring`,description:`High-altitude prismatic overhead ice-crystal circumzenithal rainbow arc in crisp skies.`},{id:`noctilucent-clouds`,label:`Noctilucent Clouds`,milestone:`m3-living-ring`,description:`Electric-blue twilight mesospheric noctilucent cloud billows glowing after sunset.`},{id:`glacier-calving`,label:`Glacier Calving Plumes`,milestone:`m3-living-ring`,description:`Tidewater glacier ice-cliff calving mist clouds and drifting brash-ice sea plumes.`},{id:`lagoon-manta`,label:`Lagoon Manta Rays`,milestone:`m3-living-ring`,description:`Gliding subsurface shallow-lagoon manta ray squadrons and sunlit turquoise reef schools.`},{id:`ocean-dolphins`,label:`Coastal Dolphin Pods`,milestone:`m3-living-ring`,description:`Breaching coastal dolphin pods leaping in sunlit silver splash arcs across open swells.`},{id:`canyon-swifts`,label:`Canyon Swift Flocks`,milestone:`m3-living-ring`,description:`Wheeling sheer-cliff, karst-spire & canyon swift flocks banking along sunlit rock faces.`},{id:`dune-saltation`,label:`Dune Sand Saltation`,milestone:`m3-living-ring`,description:`Wind-driven golden sand saltation streamers skimming across sunlit desert dune crests.`},{id:`river-rapids`,label:`River Rapids & Foam`,milestone:`m3-living-ring`,description:`Cascading whitewater river rapids, standing foam ribbons and sunlit creek spray.`},{id:`salt-mirage`,label:`Salar Heat Mirage`,milestone:`m3-living-ring`,description:`Sunlit salar salt-flat & desert inferior heat-mirage sky-reflection pools receding as you approach.`},{id:`builders-gate`,label:`Builders’ Jump Gate`,milestone:`m6-beyond-ring`,description:`Colossal Builders’ Inter-Ring Jump Gate megastructure & luminous harmonic aperture above rim orbit.`},{id:`rim-launch-plumes`,label:`Rim Launch Plumes`,milestone:`m6-beyond-ring`,description:`High-altitude magnetic rim-wall launch plume exhaust ribbons & orbital transfer vapour trails.`},{id:`orbital-relays`,label:`Orbital Relays`,milestone:`m4-transit-lore-building`,description:`High-altitude sunlit orbital relay constellation & harmonic inter-ring beacon flashes.`},{id:`migration-flocks`,label:`Migration Flocks`,milestone:`m3-living-ring`,description:`Ecology-coupled seasonal bird & glider migration flocks banking along live wind corridors.`},{id:`rim-wall-plumes`,label:`Rim-Wall Spill Plumes`,milestone:`m6-beyond-ring`,description:`Giant atmospheric rim-wall spill plumes & high-altitude vapour sheets venting along ring walls.`},{id:`cloud-glories`,label:`Cloud Glories`,milestone:`m3-living-ring`,description:`Diffractive Brocken-spectre cloud glory rings & sunlit water-droplet coronas over cloud decks.`},{id:`physical-artifacts`,label:`Physical Artifacts`,milestone:`m4-transit-lore-building`,description:`3D WebGPU physical Builders’ relics, cairn prisms & wayfinding artifacts grounded across the habitat.`}],x=[{id:`flag-digging`,keys:`Q / Shift+Q`,action:`Digging & Sampler`,summary:`Carve or apply brush at gaze (Q) and toggle the Digging HUD (Shift+Q).`,flag:`digging`},{id:`flag-models`,keys:`Look / G`,action:`3D Models & Craft`,summary:`Render instanced 3D ruins, stations, props, and mounted craft (when paired with craft).`,flag:`models`},{id:`flag-underground-caves`,keys:`Walk / Shift+C`,action:`Subterranean Caves`,summary:`Explore bioluminescent caverns with CaveReverb acoustics (add caves-lighting for Shift+C headlamp).`,flag:`underground-caves`},{id:`flag-terminator-weather`,keys:`Auto / Shift+W`,action:`Terminator Storms`,summary:`Dawn mist, dew glint & dusk gusts at shadow-square terminators (pair with weather for Shift+W HUD).`,flag:`terminator-weather`},{id:`flag-world-lab`,keys:`Alt+Shift+0`,action:`World Lab`,summary:`Open World Lab geometry, 26+-generator & seed roller switcher.`,flag:`world-lab`},{id:`flag-expedition-journal`,keys:`Alt+Shift+1`,action:`Expedition Journal`,summary:`Open personal Expedition Journal logbook & biome/landmark milestones.`,flag:`expedition-journal`},{id:`flag-fast-travel`,keys:`Alt+Shift+2`,action:`Fast Travel`,summary:`Open Scenic Waypoint Warp launcher for instant leaps across the habitat.`,flag:`fast-travel`},{id:`flag-field-guide`,keys:`Alt+Shift+3`,action:`Field Guide`,summary:`Open Naturalist & Astrophysics Field Guide with live habitat cards.`,flag:`field-guide`},{id:`flag-ring-minimap`,keys:`Alt+Shift+5`,action:`Ring & Cylinder Mini-Map`,summary:`Toggle live SVG orbital terminator & O’Neill 3+3 cross-section mini-map.`,flag:`ring-minimap`},{id:`flag-photo-studio`,keys:`Alt+Shift+9`,action:`Photo Studio`,summary:`Open composition guides, 5 lighting presets & stamped PNG postcard studio.`,flag:`photo-studio`},{id:`flag-mcp-connect`,keys:`Alt+Shift+N`,action:`MCP Connect`,summary:`Open AI Agent MCP / WebMCP directories & habitat-aware CLI snippets.`,flag:`mcp-connect`}];function S(e){return e.split(`-`).filter(e=>e.length>0).map(e=>e.charAt(0).toUpperCase()+e.slice(1)).join(` `)}function C(e){return typeof e==`string`&&e.length>0&&Object.hasOwn(y,e)}function w(e=[]){let t=l.map(e=>{let t=C(e.id)?y[e.id]:void 0;return t?{...e,description:t}:e}),n=new Set(t.map(e=>e.id));n.has(`flag-hub`)||(t.push({id:o,label:`Flag Hub Explorer`,milestone:`other`,description:`Interactive Milestone Flag Explorer & curated preset switcher (Shift+F).`}),n.add(o));for(let e of b)n.has(e.id)||(t.push(e),n.add(e.id));for(let r of e){if(n.has(r.name))continue;let e=(C(r.name)?y[r.name]:void 0)??(r.turnsOn||r.task||r.name).trim();t.push({id:r.name,label:S(r.name)||r.name,milestone:`other`,description:e.length>0?e:r.name}),n.add(r.name)}return t}function T(){let e=u.map(e=>e.id===`tonight-showcase`?{...e,summary:`Complete M2–M6 showcase: models, craft, digging, caves, terminator weather, thermals, cairns, echo stones, markings, transit, gear, survival & system space.`,flags:h}:e),t=[...g,..._],n=new Set(t.map(e=>e.id));for(let r of e)if(n.has(r.id)||(t.push(r),n.add(r.id)),r.id===`m2-models-landmarks`)for(let e of v)n.has(e.id)||(t.push(e),n.add(e.id));return t}function E(){let e=d({visible:!0}).controls,t=new Set(e.map(e=>e.id)),n=x.filter(e=>!t.has(e.id));return[...e,...n]}var D=w(),O=T(),k=E(),A=`aw-flag-hub-search-style`;function j(e){let t=``;for(let n=0;n<e.length;n++){let r=e.charCodeAt(n);r<32||r===127||r>=128&&r<=159||(t+=e[n]??``)}return t}var M=new WeakMap,N=`
dialog.aw-flaghub-dialog .aw-flaghub-search {
  box-sizing: border-box;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
  margin: 0.55rem 0 0.7rem;
  padding: 0.5rem 0.65rem;
  border-radius: 0.55em;
  border: 1px solid #3d5678;
  background: #0b101b;
}
dialog.aw-flaghub-dialog .aw-flaghub-search-input {
  box-sizing: border-box;
  flex: 1 1 14rem;
  min-width: 0;
  min-height: 34px;
  padding: 0.35rem 0.65rem;
  border-radius: 0.45em;
  border: 1px solid #486285;
  background: #101726;
  color: #f4f7fc;
  font: inherit;
}
dialog.aw-flaghub-dialog .aw-flaghub-search-input::placeholder {
  color: #9db4d2;
}
dialog.aw-flaghub-dialog .aw-flaghub-search-input:focus-visible {
  outline: 2px solid #9be6ff;
  outline-offset: 2px;
  border-color: #9be6ff;
}
dialog.aw-flaghub-dialog .aw-flaghub-search-count {
  font-size: 0.78em;
  font-weight: 600;
  color: #bae6fd;
  font-variant-numeric: tabular-nums;
}
dialog.aw-flaghub-dialog button.aw-flaghub-search-clear {
  appearance: none;
  min-height: 32px;
  padding: 0.3rem 0.68rem;
  border-radius: 0.45em;
  border: 1px solid #7292c0;
  background: #1a2438;
  color: #f4f7fc;
  font: inherit;
  font-size: 0.8em;
  font-weight: 600;
  cursor: pointer;
}
dialog.aw-flaghub-dialog button.aw-flaghub-search-clear:hover,
dialog.aw-flaghub-dialog button.aw-flaghub-search-clear:focus-visible {
  background: #24344f;
  border-color: #9be6ff;
  outline: 2px solid #9be6ff;
  outline-offset: 1px;
}
dialog.aw-flaghub-dialog button.aw-flaghub-copy-url {
  appearance: none;
  min-height: 32px;
  padding: 0.3rem 0.72rem;
  border-radius: 0.45em;
  border: 1px solid #7dd3fc;
  background: #075985;
  color: #f8fafc;
  font: inherit;
  font-size: 0.8em;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
}
dialog.aw-flaghub-dialog button.aw-flaghub-copy-url:hover,
dialog.aw-flaghub-dialog button.aw-flaghub-copy-url:focus-visible {
  background: #0369a1;
  outline: 2px solid #9be6ff;
  outline-offset: 2px;
}
dialog.aw-flaghub-dialog .aw-flaghub-copy-status {
  flex: 1 0 100%;
  min-width: 0;
  font-size: 0.78em;
  color: #bae6fd;
  min-height: 1.15em;
  overflow-wrap: anywhere;
}
dialog.aw-flaghub-dialog .aw-flaghub-copy-status:empty {
  display: none;
}
dialog.aw-flaghub-dialog button.aw-flaghub-search-clear:disabled,
dialog.aw-flaghub-dialog button.aw-flaghub-copy-url:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
html.aw-clean dialog.aw-flaghub-dialog,
body.aw-clean dialog.aw-flaghub-dialog,
.aw-clean dialog.aw-flaghub-dialog,
.aw-ui.aw-clean dialog.aw-flaghub-dialog,
body:has(.aw-ui.aw-clean) dialog.aw-flaghub-dialog {
  display: none;
}
dialog.aw-flaghub-dialog button.aw-flaghub-search-clear[hidden],
dialog.aw-flaghub-dialog .aw-flaghub-search-empty[hidden],
dialog.aw-flaghub-dialog .aw-flaghub-chip[data-search-hidden="true"],
dialog.aw-flaghub-dialog .aw-flaghub-group[data-search-hidden="true"] {
  display: none;
}
dialog.aw-flaghub-dialog .aw-flaghub-search-empty {
  box-sizing: border-box;
  min-width: 0;
  margin: 0.5rem 0;
  padding: 0.7rem 0.85rem;
  border-radius: 0.55em;
  border: 1px dashed #486285;
  background: #101726;
  color: #d1def0;
  font-size: 0.86em;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  overflow-wrap: anywhere;
}
dialog.aw-flaghub-dialog .aw-flaghub-search-empty > span {
  min-width: 0;
  overflow-wrap: anywhere;
}
@media (max-width: 600px) {
  dialog.aw-flaghub-dialog {
    box-sizing: border-box;
    width: calc(100vw - 24px);
    max-width: calc(100vw - 24px);
    max-height: max(220px, calc(100dvh - 32px));
    padding: 12px;
    overscroll-behavior: contain;
    overflow-wrap: anywhere;
  }
  dialog.aw-flaghub-dialog .aw-flaghub-search {
    padding: 8px;
    gap: 8px;
  }
  dialog.aw-flaghub-dialog .aw-flaghub-search-input {
    flex: 1 1 100%;
    width: 100%;
    min-height: 36px;
  }
  dialog.aw-flaghub-dialog button.aw-flaghub-search-clear,
  dialog.aw-flaghub-dialog button.aw-flaghub-copy-url {
    min-height: 36px;
  }
}
:where(body:has(.aw-live-presence:not([hidden]))) dialog.aw-flaghub-dialog,
:where(body:has(.aw-p-tool-dock:not([hidden]))) dialog.aw-flaghub-dialog {
  max-height: max(220px, calc(100dvh - 220px));
}
:where(body:has(.aw-p-tool-dock:not([hidden])):has(.aw-toast.aw-show)) dialog.aw-flaghub-dialog,
:where(body:has(.aw-p-tool-dock:not([hidden])):has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) dialog.aw-flaghub-dialog {
  max-height: max(220px, calc(100dvh - 300px));
}
@media (prefers-reduced-motion: reduce) {
  dialog.aw-flaghub-dialog .aw-flaghub-search-input,
  dialog.aw-flaghub-dialog button.aw-flaghub-search-clear,
  dialog.aw-flaghub-dialog button.aw-flaghub-copy-url {
    transition: none;
  }
}
@media (forced-colors: active) {
  dialog.aw-flaghub-dialog .aw-flaghub-search,
  dialog.aw-flaghub-dialog .aw-flaghub-search-empty,
  dialog.aw-flaghub-dialog .aw-flaghub-search-input,
  dialog.aw-flaghub-dialog button.aw-flaghub-search-clear,
  dialog.aw-flaghub-dialog button.aw-flaghub-copy-url {
    forced-color-adjust: auto;
  }
  dialog.aw-flaghub-dialog .aw-flaghub-search,
  dialog.aw-flaghub-dialog .aw-flaghub-search-empty {
    background: Canvas;
    color: CanvasText;
    border-color: CanvasText;
  }
  dialog.aw-flaghub-dialog .aw-flaghub-search-input {
    background: Field;
    color: FieldText;
    border-color: FieldText;
  }
  dialog.aw-flaghub-dialog .aw-flaghub-search-input::placeholder {
    color: GrayText;
  }
  dialog.aw-flaghub-dialog .aw-flaghub-search-count,
  dialog.aw-flaghub-dialog .aw-flaghub-copy-status {
    color: CanvasText;
  }
  dialog.aw-flaghub-dialog button.aw-flaghub-search-clear,
  dialog.aw-flaghub-dialog button.aw-flaghub-copy-url {
    background: ButtonFace;
    color: ButtonText;
    border-color: ButtonText;
  }
  dialog.aw-flaghub-dialog button.aw-flaghub-search-clear:hover:not(:disabled),
  dialog.aw-flaghub-dialog button.aw-flaghub-copy-url:hover:not(:disabled) {
    background: ButtonFace;
    color: ButtonText;
    border-color: Highlight;
  }
  dialog.aw-flaghub-dialog .aw-flaghub-search-input:focus-visible,
  dialog.aw-flaghub-dialog button.aw-flaghub-search-clear:focus-visible,
  dialog.aw-flaghub-dialog button.aw-flaghub-copy-url:focus-visible {
    outline: 2px solid Highlight;
    border-color: Highlight;
  }
  dialog.aw-flaghub-dialog button.aw-flaghub-search-clear:disabled,
  dialog.aw-flaghub-dialog button.aw-flaghub-copy-url:disabled {
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
}
`;function P(e,t){if(!Array.isArray(e))return[];let n=[];for(let t=0;t<e.length;t++){let r=e[t];r&&typeof r==`object`&&!Array.isArray(r)&&n.push(r)}let r=typeof t==`string`?j(t).slice(0,128).trim().toLowerCase():``;return r?n.filter(e=>`${typeof e.id==`string`?e.id:``} ${typeof e.label==`string`?e.label:``} ${typeof e.milestone==`string`?e.milestone:``} ${typeof e.description==`string`?e.description:``}`.toLowerCase().includes(r)):n}function F(e){if(!e?.head||typeof e.createElement!=`function`)return()=>{};let t=!1;try{let n=M.get(e)??0;if(M.set(e,n+1),t=!0,!(typeof e.getElementById==`function`&&e.getElementById(`aw-flag-hub-search-style`))){let t=e.createElement(`style`);t.id=A,t.textContent=N,e.head.appendChild(t)}}catch{}return()=>{if(t){t=!1;try{let t=Math.max(0,(M.get(e)??1)-1);t===0?(M.delete(e),(typeof e.getElementById==`function`?e.getElementById(A):null)?.remove?.()):M.set(e,t)}catch{}}}}async function I(e,t,n){try{let n=t?.navigator?.clipboard;if(n&&typeof n.writeText==`function`)return await n.writeText(e),!0}catch{}if(!n||typeof n.createElement!=`function`)return!1;try{let t=n.createElement(`textarea`);t.value=e,t.setAttribute(`readonly`,`true`),t.style.position=`fixed`,t.style.left=`-9999px`,(n.body??n.documentElement)?.appendChild(t),t.select();let r=typeof n.execCommand==`function`&&n.execCommand(`copy`);return t.remove(),!!r}catch{return!1}}function L(e,t,n={}){let r=n&&typeof n==`object`&&!Array.isArray(n)?n:{},i=!1,a=``,o=null,s=null,c=null,l=null,u=null,d=null,f=null,p=null,m=null,h=null,g=null,_=()=>{if(typeof r.getActiveCount!=`function`)return 0;try{let e=r.getActiveCount();return typeof e==`number`&&Number.isFinite(e)?Math.max(0,Math.floor(e)):0}catch{return 0}},v=()=>{if(!g||typeof g.querySelectorAll!=`function`)return;let e=[];if(typeof t==`function`)try{let n=t();Array.isArray(n)&&(e=n)}catch{e=[]}let n=P(e,a),r=new Set(n.map(e=>e.id)),i=j(a).slice(0,128).trim(),o=Array.from(g.querySelectorAll(`.aw-flaghub-chip[data-flaghub-flag]`)),s=0;for(let e of o){let t=e.dataset.flaghubFlag??``;!i||r.has(t)||(e.textContent??``).toLowerCase().includes(i.toLowerCase())?(e.removeAttribute(`data-search-hidden`),s+=1):e.setAttribute(`data-search-hidden`,`true`)}let c=Array.from(g.querySelectorAll(`.aw-flaghub-group`));for(let e of c)e.querySelector(`.aw-flaghub-chip:not([data-search-hidden="true"])`)===null?e.setAttribute(`data-search-hidden`,`true`):e.removeAttribute(`data-search-hidden`);let d=o.length>0?o.length:e.length,f=o.length>0?s:n.length,h=_();if(l){let e=`${h} active · `;l.textContent=i?`${e}${f} / ${d} flags`:`${e}${d} flags`}if(u&&(u.hidden=i.length===0),p&&m){let e=i.length>0&&f===0;p.hidden=!e,m.textContent=e?`No flags match "${i}".`:``}},y=e=>{i||(a=typeof e==`string`?e.slice(0,128):``,c&&c.value!==a&&(c.value=a),v())},b=()=>{!i&&c&&(a=c.value.slice(0,128),v())},x=()=>{y(``),c?.focus?.()},S=async()=>{if(i)return!1;let t=``;if(typeof r.getShareUrl==`function`)try{let e=r.getShareUrl();t=typeof e==`string`?e:``}catch{t=``}if(!t)return!1;let n=!1;try{n=typeof r.copyText==`function`?!!await Promise.resolve(r.copyText(t)):await I(t,r.win,e)}catch{n=!1}if(!i&&f){let e=_();f.textContent=n?`Copied flags URL (${e} active).`:`Clipboard unavailable — copy URL from address bar.`}return n},C=()=>{S()},w=e=>{if(e.code===`Escape`||e.key===`Escape`){if(e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;a.trim().length>0&&(e.preventDefault(),e.stopPropagation(),y(``))}else e.stopPropagation()},T=()=>{try{if(c?.removeEventListener(`input`,b),c?.removeEventListener(`keydown`,w),u?.removeEventListener(`click`,x),d?.removeEventListener(`click`,C),h?.removeEventListener(`click`,x),s?.remove(),p?.remove(),g&&typeof g.querySelectorAll==`function`)for(let e of g.querySelectorAll(`[data-search-hidden]`))e.removeAttribute(`data-search-hidden`)}catch{}s=null,c=null,l=null,u=null,d=null,f=null,p=null,m=null,h=null,g=null,o?.(),o=null};return{get query(){return a},setQuery:y,copyFlagsUrl:S,sync:()=>{if(i||!e||typeof e.querySelector!=`function`)return;let t=null;try{t=e.querySelector(`dialog.aw-flaghub-dialog`)}catch{return}if(t){if(g!==t||!s?.isConnected){if(T(),typeof e.createElement!=`function`)return;o=F(e),g=t;let n=e.createElement(`div`);n.className=`aw-flaghub-search`,n.setAttribute(`role`,`search`),n.dataset.flaghubSearch=`true`;let r=e.createElement(`input`);r.type=`search`,r.className=`aw-flaghub-search-input`,r.setAttribute(`role`,`searchbox`),r.setAttribute(`aria-label`,`Filter flags by name, category, or description`),r.placeholder=`Search flags by name, category, or description…`,r.value=a,r.addEventListener(`input`,b),r.addEventListener(`keydown`,w);let i=e.createElement(`span`);i.className=`aw-flaghub-search-count`,i.setAttribute(`role`,`status`),i.setAttribute(`aria-live`,`polite`),i.setAttribute(`data-flaghub-active-summary`,`true`);let _=e.createElement(`button`);_.type=`button`,_.className=`aw-flaghub-search-clear`,_.dataset.action=`clear-search`,_.textContent=`Clear`,_.hidden=a.trim().length===0,_.addEventListener(`click`,x);let v=e.createElement(`button`);v.type=`button`,v.className=`aw-flaghub-copy-url`,v.dataset.action=`copy-flags-url`,v.textContent=`Copy Flags URL`,v.addEventListener(`click`,C);let y=e.createElement(`span`);y.className=`aw-flaghub-copy-status`,y.setAttribute(`role`,`status`),y.setAttribute(`aria-live`,`polite`),y.setAttribute(`data-flaghub-copy-status`,`true`),n.appendChild(r),n.appendChild(i),n.appendChild(_),n.appendChild(v),n.appendChild(y);let S=e.createElement(`div`);S.className=`aw-flaghub-search-empty`,S.setAttribute(`role`,`status`),S.setAttribute(`aria-live`,`polite`),S.dataset.flaghubSearchEmpty=`true`,S.hidden=!0;let E=e.createElement(`span`),D=e.createElement(`button`);D.type=`button`,D.className=`aw-flaghub-search-clear`,D.dataset.action=`clear-search-empty`,D.textContent=`Clear filter`,D.addEventListener(`click`,x),S.appendChild(E),S.appendChild(D);let O=t.querySelector(`.aw-flaghub-milestones, .aw-flaghub-group`);O?.parentNode?(O.parentNode.insertBefore(n,O),O.parentNode.insertBefore(S,O)):(t.appendChild(n),t.appendChild(S)),s=n,c=r,l=i,u=_,d=v,f=y,p=S,m=E,h=D}v()}},stop(){i||(i=!0,a=``,T())}}}function R(e){let t=``;for(let n=0;n<e.length;n++){let r=e.charCodeAt(n);r<32||r===127||r>=128&&r<=159||(t+=e[n]??``)}return t}function z(e){if(typeof e==`function`)try{e()}catch{}}var B={activeElement:null};function V(e){if(!e)return!1;if(n(e)||e.body?.classList?.contains(`aw-clean`))return!0;if(typeof e.querySelector==`function`)try{if(e.querySelector(`.aw-clean`)!=null)return!0}catch{}return!1}function H(e,t,n=null){let i=null;if(typeof e.composedPath==`function`)try{let t=e.composedPath();Array.isArray(t)&&t.length>0&&(i=t[0]??null)}catch{i=null}if(r(e.target,B)||r(i,B))return!0;let a=t.activeElement;if(!a)return!1;if(n&&typeof n.contains==`function`)try{if(!n.contains(a))return!1}catch{}return r(a,B)}function U(t,n){if(!t||!n||t.defaultPrevented||t.repeat||t.isComposing||t.keyCode===229||!t.shiftKey||t.ctrlKey||t.metaKey||t.altKey||t.code!==`KeyF`||H(t,n,null)||e(n)||V(n))return!0;if(typeof n.querySelector==`function`)try{if(n.querySelector(`.aw-ui[hidden]`)!=null)return!0}catch{}return!1}function W(e){if(!e||typeof e.querySelector!=`function`)return null;try{return e.querySelector(`dialog.aw-flaghub-dialog`)}catch{return null}}function G(e,t){let n=W(e);if(!n)return t;try{let e=n;return!!(typeof e.open==`boolean`&&e.open||typeof n.hasAttribute==`function`&&n.hasAttribute(`open`))}catch{return t}}function K(e,t){if(typeof e.querySelector==`function`)try{if(e.querySelector(`dialog[open]:not(.aw-flaghub-dialog)`)!=null)return!0}catch{}if(typeof e.querySelectorAll==`function`)try{let n=e.querySelectorAll(`[aria-modal="true"]:not([hidden])`);for(let e=0;e<n.length;e++){let r=n[e];if(r&&(!t||r!==t&&!t.contains?.(r)))return!0}return!1}catch{}if(typeof e.querySelector==`function`)try{let n=e.querySelector(`[aria-modal="true"]:not([hidden])`);if(n&&(!t||n!==t))return!0}catch{}return!1}function q(e){if(!e||typeof e!=`object`)return!1;try{let t=e,n=t.nodeType===3&&t.parentElement&&typeof t.parentElement==`object`?t.parentElement:t;return typeof n.classList?.contains==`function`&&n.classList.contains(`aw-flaghub-search-input`)}catch{return!1}}function J(e,t){try{if(q(e.target))return!0;if(typeof e.composedPath==`function`){let t=e.composedPath();if(Array.isArray(t)){for(let e=0;e<t.length;e++)if(q(t[e]))return!0}}if(q(t.activeElement))return!0}catch{}return!1}function Y(e,t,n){try{typeof CustomEvent==`function`?e.dispatchEvent(new CustomEvent(t,{detail:n})):e.dispatchEvent({type:t,detail:n})}catch{}}function X(e){if(!Array.isArray(e))return[];let t=[];for(let n=0;n<e.length&&t.length<256;n++){let r=e[n];r&&typeof r==`object`&&!Array.isArray(r)&&Object.hasOwn(r,`name`)&&Object.hasOwn(r,`task`)&&Object.hasOwn(r,`turnsOn`)&&typeof r.name==`string`&&typeof r.task==`string`&&typeof r.turnsOn==`string`&&t.push({name:r.name,task:R(r.task),turnsOn:R(r.turnsOn)})}return t}function Z(e,n={}){let r=n&&typeof n==`object`&&!Array.isArray(n)?n:{},l=r.doc??(typeof document<`u`?document:void 0),u=r.win??(typeof window<`u`?window:void 0),d=X(r.availableFlags),h=!1,g=!1,_=null,v=r.entries??D,y=0,b=``,x=()=>{let e=b||`/`,t=u?.location?.origin,n=typeof t==`string`&&/^https?:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(t.trim())?t.trim().replace(/\/+$/,``):``;return n&&e.startsWith(`/`)&&!e.startsWith(`//`)?`${n}${e}`:e},S=L(l,()=>v??[],{getActiveCount:()=>y,getShareUrl:x,copyText:r.copyText,win:u}),C=()=>{h||(g=!1)};function T(){let e=W(l);e!==_&&(_&&typeof _.removeEventListener==`function`&&z(()=>_?.removeEventListener(`close`,C)),_=e,_&&typeof _.addEventListener==`function`&&z(()=>_?.addEventListener(`close`,C)))}r.availableFlags===void 0&&t(async()=>{let{allFlags:e}=await import(`./flags-CDBLZt8s.js`).then(e=>e.i);return{allFlags:e}},__vite__mapDeps([0,1,2,3])).then(({allFlags:e})=>{if(!h)try{let t=e();Array.isArray(t)&&(d=t.map(e=>({name:e.name,task:e.task,turnsOn:e.turnsOn}))),j()}catch{}},()=>{});function E(){let t=[],n=u?.location?.search;if(typeof n==`string`&&n.length>0)try{t=Array.from(a(n))}catch{t=[]}let r=e&&Array.isArray(e.flags)?e.flags:[];return p([...t,...r])}function A(){let t=E(),n=new Set(t),i=d.map(e=>({name:e.name,task:e.task,turnsOn:e.turnsOn,active:n.has(e.name)})),a=m(e,t,u?.location?{pathname:u.location.pathname??`/`,search:u.location.search??``,hash:u.location.hash??``}:void 0),o=r.entries??(d.length>0?w(d):D);return v=o,y=t.length,b=a,{active:!0,visible:g,activeFlags:t,availableFlags:i,entries:o,presets:r.presets??O,controls:r.controls??k,urlPreview:a}}function j(){let e=A();return l&&Y(l,s,e),T(),S.sync(),e}function M(t,n=!0){let a=p(t),s=n?[...a,o]:a,c=m(e,s,u?.location?{pathname:u.location.pathname??`/`,search:u.location.search??``,hash:u.location.hash??``}:void 0);return z(()=>i.event(`flag-hub.apply`,{count:p(s).length})),typeof r.navigate==`function`?z(()=>r.navigate?.(c)):u?.location&&`assign`in u.location&&typeof u.location.assign==`function`&&z(()=>u.location.assign(c)),c}function N(e){h||(g=!!e,g&&z(()=>i.event(`flag-hub.open`,{})),j())}let P=()=>{h||j()},F=e=>{if(h||!e)return;let t=e.detail;if(!t||typeof t!=`object`||Array.isArray(t)||!Object.hasOwn(t,`flags`)||!Array.isArray(t.flags))return;let n=Object.hasOwn(t,`keepHub`)&&typeof t.keepHub==`boolean`?t.keepHub:!0;M(t.flags,n)},I=e=>{if(h||!l||!e)return;T();let t=G(l,g);!t&&g&&(g=!1);let n=e.code===`Escape`||e.key===`Escape`;if(t&&n){if(e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||V(l)||K(l,_))return;if(J(e,l)){if(S.query.trim().length>0){e.preventDefault(),S.setQuery(``);return}e.preventDefault(),N(!1);return}if(H(e,l,_))return;e.preventDefault(),N(!1)}else U(e,l)||(e.preventDefault(),N(!t))};z(()=>l?.addEventListener(f,P)),z(()=>l?.addEventListener(c,F)),z(()=>u?.addEventListener(`keydown`,I,!0));let R;if(typeof e?.onRingChange==`function`)try{R=e.onRingChange(()=>{h||j()})}catch{R=void 0}return j(),{get open(){if(h)return!1;let e=G(l,g);return!e&&g&&(g=!1),e},setOpen:N,refresh:j,applyFlags:M,getActiveFlagsUrl:x,stop(){h||(h=!0,g=!1,_&&typeof _.removeEventListener==`function`&&z(()=>_?.removeEventListener(`close`,C)),_=null,z(()=>S.stop()),z(R),z(()=>l?.removeEventListener(f,P)),z(()=>l?.removeEventListener(c,F)),z(()=>u?.removeEventListener(`keydown`,I,!0)),l&&Y(l,s,{active:!1,visible:!1,activeFlags:[],availableFlags:[],urlPreview:``}))}}}export{Z as attachFlagHub};