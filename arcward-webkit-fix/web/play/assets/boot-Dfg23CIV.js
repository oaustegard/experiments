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
import{H as e,Kn as t,U as n,W as r,rt as i}from"./frame-yield-Ci6ZZjFz.js";var a=`arcward.fieldguide.v1`,o=`arcward:field-guide`,s=`arcward:weather`,c=9.80665;function l(e,t=96){if(typeof e!=`string`)return``;let n=``;for(let t=0;t<e.length;t++){let r=e.charCodeAt(t);n+=r>=0&&r<=31||r>=127&&r<=159?` `:e[t]}let r=n.replace(/\s+/g,` `).trim();return r.length>t?r.slice(0,t).trimEnd():r}var u=Object.freeze([{id:`coastal-shelf`,title:`Coastal Shelf & Bathymetry`,category:`Habitat`,formula:`Beer-Lambert attenuation · I(d) = I₀ · exp(-k·d)`,summary:`Shallow littoral shelves scatter bright turquoise sunlight off sandy seabeds while deeper basins absorb red wavelengths first, shifting smoothly into deep cobalt.`},{id:`alpine-ridges`,title:`Alpine Ridges & Snow Sastrugi`,category:`Habitat`,formula:`Lapse cooling · ΔT ≈ -6.5 °C / km`,summary:`Exposed escarpments reveal layered sedimentary bedding and fracture crevices, while prevailing mountain winds sculpt high snowfields into elongated sastrugi ridges.`},{id:`high-cruise`,title:`High-Altitude Horizon Cruise`,category:`Atmosphere`,formula:`Concave horizon lift · Δh(x) = x² / (2R)`,summary:`Unlike a planet whose surface drops away, a spinning habitat curves upward with distance so distant seas, canopies, and cloud decks rise continuously into the sky.`},{id:`ringworld-horizon`,title:`Ringworld Spinward Horizon`,category:`Astrophysics`,formula:`v_rim = √(g₀ · R) · T = 2πR / v_rim`,summary:`Centrifugal spin holds oceans, air, and terrain pinned inside the hull while rim walls at ±W/2 contain the atmosphere against vacuum.`},{id:`oneill-gravity`,title:`O'Neill Centrifugal Gravity g(h)`,category:`Astrophysics`,formula:`g(h) = g₀ · clamp(1 - h / R, 0, 1)`,summary:`Climbing inward toward the central rotation axis lowers apparent weight linearly to 0g, extending glider L/D glide ratios and amplifying gentle Coriolis drift.`},{id:`oneill-mirrors`,title:`O'Neill 45° Solar Mirrors & Window Strips`,category:`Astrophysics`,formula:`bands = 6 · 3 × 60° land + 3 × 60° window strips`,summary:`Classic Island Three habitats alternate forested valley strips with panoramic glazed windows fed by external 45° mirrors that modulate day and night.`},{id:`archlight-eclipse`,title:`Shadow-Square Eclipses & Archlight`,category:`Atmosphere`,formula:`Arch irradiance + twilight Mie scatter`,summary:`When shadow squares transit the central star or twilight deepens, warm scattered light from the sunlit overhead arch illuminates nocturnal coasts and mesospheric veils.`},{id:`living-storm`,title:`Thermal Updrafts & Living Storms`,category:`Atmosphere`,formula:`Buoyant lift · v_TE = v_h + (v·dv/dt) / g_eff`,summary:`Sun-warmed valleys drive rising helical thermals for unpowered soaring, while converging pressure cells spawn squalls, rain curtains, and distance-delayed thunder.`}]),d=Object.freeze([{id:`coastline`,label:`Coastline Explorer`,hint:`Visit a coastal shelf below 15 m AGL`},{id:`highland-overlook`,label:`Highland Overlook`,hint:`Climb above 400 m elevation`},{id:`high-cruise`,label:`High-Altitude Cruise`,hint:`Soar or fly above 900 m AGL`},{id:`oneill-visit`,label:`O'Neill Cylinder Visit`,hint:`Explore a closed O'Neill cylinder`},{id:`axial-low-g`,label:`Axial Low-G Zone`,hint:`Ascend below 0.50 g inside a cylinder`},{id:`dusk-archlight`,label:`Dusk & Night Archlight`,hint:`Witness twilight or night skies`},{id:`living-storm`,label:`Living Storm Witness`,hint:`Encounter a watch or warning storm`}]),f=new Set(d.map(e=>e.id)),p=Object.freeze([{id:`ring-v1`,name:`Standard Ringworld`,geology:`Continental basins, tectonic ridge arcs, and wide oceanic channels.`,floraAndPhenomena:`Temperate forests, river valleys, shadow-square archlight & thermals.`,elevationZones:`Sea (0 m) · Forests (15–380 m) · Alpine snowline (> 420 m)`},{id:`oneill-habitat-v1`,name:`O'Neill Habitat · Option A`,geology:`Continuous 360° curved valley floor bounded by hemispherical end-cap foothills.`,floraAndPhenomena:`Axial rivers, terraced groves, Coriolis wind spirals & axial low-g soaring.`,elevationZones:`Rim floor (1.0 g) · Ridges (0.5–0.8 g) · Zero-G central axis (h ≈ R)`},{id:`oneill-banded-v1`,name:`O'Neill Banded · Option B`,geology:`Three 60° sculpted land valleys alternating with three 60° glazed window strips.`,floraAndPhenomena:`45° solar mirror beams, axial sunbeams, valley mist & opposite-strip glow.`,elevationZones:`Land valleys (1.0 g) · Window mullions · Central zero-g hub (0.0 g)`},{id:`archipelago-v1`,name:`Volcanic Archipelago`,geology:`Deep-cobalt global ocean (~78% water) with crescent atolls and caldera spires.`,floraAndPhenomena:`Coastal surf, shallow reef shoals, sea-traffic lanes & thermal seabirds.`,elevationZones:`Trenches (< -15 m) · Lagoons (-14..0 m) · Caldera peaks (50–650 m)`},{id:`canyon-rift-v1`,name:`Grand Canyon Rift`,geology:`Stratified arid red-rock mesa plateaus incised by sinuous braided chasm rivers.`,floraAndPhenomena:`Escarpment updrafts, convective dust devils & backlit sand-crest veils.`,elevationZones:`Chasm rivers (0–40 m) · Stepped benches (80–320 m) · Mesa rims (380–780 m)`},{id:`alpine-fjord-v1`,name:`Alpine Fjord`,geology:`Glaciated U-shaped coastal fjords, hanging cirque lakes & steep granite headwalls.`,floraAndPhenomena:`Alpine spindrift plumes, waterfalls, lenticular cap clouds & diamond dust.`,elevationZones:`Deep fjords (< -20 m) · Conifer ledges (15–300 m) · Snow peaks (> 420 m)`},{id:`terraced-garden-v1`,name:`Terraced Garden`,geology:`Pastoral stepped agricultural terraces, contour irrigation canals & stone walls.`,floraAndPhenomena:`Blossom petal drift, morning canopy mist, meadow fireflies & gentle breezes.`,elevationZones:`Canals (0–25 m) · Cultivated terraces (30–240 m) · Upper orchards (250–480 m)`},{id:`volcanic-caldera-v1`,name:`Volcanic Caldera`,geology:`Collapsed obsidian caldera rings enclosing turquoise crater lakes & basalt shelves.`,floraAndPhenomena:`Geothermal steam plumes, cinder-cone thermals, lenticular caps & glow.`,elevationZones:`Crater lakes (-18..0 m) · Obsidian shelves (20–340 m) · Caldera rims (420–900 m)`},{id:`coral-atoll-v1`,name:`Coral Atoll`,geology:`Sunlit shallow emerald lagoons ringed by barrier reef necklaces & outer trenches.`,floraAndPhenomena:`Water caustics, giant kelp forests, manta shoals, whale spouts & sun-glitter.`,elevationZones:`Outer abyss (< -25 m) · Reef shelves (-12..-0.5 m) · Sandy cays (1–35 m)`},{id:`desert-dunes-v1`,name:`Desert Dunes & Oasis`,geology:`Asymmetric wind-sculpted barchan & star dune ergs, sandstone yardangs & oases.`,floraAndPhenomena:`Convective dust devils, blowing sand veils, dry thermals & starlit nights.`,elevationZones:`Oasis pools (-3..5 m) · Dune crests (15–180 m) · Yardang mesas (200–450 m)`},{id:`glacial-icecap-v1`,name:`Glacial Icecap & Nunataks`,geology:`Sweeping polar ice-dome plateaus pierced by granite nunataks & fractured ice bays.`,floraAndPhenomena:`Tabular icebergs, diamond-dust sparkles, spindrift & nacreous wave clouds.`,elevationZones:`Ice bays (< -10 m) · Polar ice dome (80–520 m) · Granite nunataks (550–1,100 m)`},{id:`karst-towers-v1`,name:`Karst Towers`,geology:`Limestone karst spire clusters, winding emerald rivers & sunken misty sinkholes.`,floraAndPhenomena:`Canopy transpiration mist, cliffside echoes, valley thermals & dawn haze.`,elevationZones:`Emerald rivers (-12..0 m) · Sinkholes (0–60 m) · Limestone crowns (120–420 m)`},{id:`braided-delta-v1`,name:`Braided Delta`,geology:`Alluvial braided river-delta islands, distributary channels & oxbow lagoons.`,floraAndPhenomena:`Shallow caustics, sandy shoals, wetland bird flocks & warm delta updrafts.`,elevationZones:`Channels & oxbows (-6..0 m) · Sandbars (1–18 m) · Outer bluffs (25–140 m)`},{id:`fist-of-god-v1`,name:`Fist-of-God Impact Spire`,geology:`Colossal Ringworld underside-meteor impact spire encircled by terraced caldera walls and six glacial canyons.`,floraAndPhenomena:`High-altitude spindrift, glacial meltwater cascades, valley inversions & stratospheric vistas.`,elevationZones:`Caldera floor (-15..20 m) · Glacial canyons (60–420 m) · Impact spire (> 1,200 m)`},{id:`mesa-buttes-v1`,name:`Stratified Mesa Buttes`,geology:`Monument-Valley layered red-rock mesas, broad flat-topped sandstone buttes, dry arroyos & oasis basins.`,floraAndPhenomena:`Escarpment ridge thermals, wheeling canyon swifts, desert heat mirages & dust devils.`,elevationZones:`Oasis basins (0–25 m) · Arroyo flats (30–140 m) · Flat-topped mesas (220–560 m)`},{id:`basalt-columns-v1`,name:`Coastal Basalt Columns`,geology:`Stepped hexagonal columnar basalt headlands, vertical coastal sea-stacks & sheltered emerald coves.`,floraAndPhenomena:`Cliffside surf spray, sea-stack swift flocks, littoral caustics & brisk sea-breeze lift.`,elevationZones:`Emerald coves (-14..0 m) · Stepped causeways (2–45 m) · Columnar cliffs (60–340 m)`},{id:`salt-flats-v1`,name:`Mirror Salt Flats`,geology:`Vast polygonal hexagonal halite salar crust, shallow seasonal mirror-brine sheets & salt ridges.`,floraAndPhenomena:`Inferior sky-reflection heat mirages, solar ice-pillars, dry thermal columns & horizon glare.`,elevationZones:`Mirror brine (-0.3..0.2 m) · Polygonal crust (0.2–8 m) · Rim benches (15–160 m)`},{id:`cloud-forest-v1`,name:`Highland Cloud Forest`,geology:`Sheer flat-topped tepui mesas, misty cascading waterfalls & lush mossy emerald valley basins.`,floraAndPhenomena:`Valley radiation fog seas, backlit canopy shafts, fluttering butterflies & tropical thermals.`,elevationZones:`Mossy valleys (10–140 m) · Cloud shelves (160–420 m) · Tepui plateaus (480–950 m)`},{id:`badlands-hoodoos-v1`,name:`Painted Badlands & Hoodoos`,geology:`Eroded ochre siltstone fins, iron-banded sandstone hoodoo spires & sinuous dry wash labyrinths.`,floraAndPhenomena:`Canyon thermal columns, glowing sunset strata bands, aeolian dust plumes & desert swifts.`,elevationZones:`Dry washes (0–35 m) · Painted benches (40–240 m) · Hoodoo spires (260–540 m)`},{id:`glacial-lagoons-v1`,name:`Iceberg Glacial Lagoons`,geology:`Calving tidewater glacier fronts emptying into milky-turquoise moraine lagoons & dark basalt bars.`,floraAndPhenomena:`Drifting blue icebergs, katabatic glacial winds, spindrift veils & high-latitude sun pillars.`,elevationZones:`Glacial lagoons (-18..0 m) · Moraine bars (2–30 m) · Crevassed icefields (60–720 m)`},{id:`sea-stacks-v1`,name:`Sea-Stack Headland Coast`,geology:`Wave-carved coastal promontories, natural sea arches, crescent cove beaches & towering offshore monoliths.`,floraAndPhenomena:`Breaking cliff spray, soaring coastal seabirds, kelp shoals & onshore ridge-lift currents.`,elevationZones:`Coastal coves (-16..0 m) · Sea-arch terraces (4–55 m) · Offshore stacks (70–320 m)`},{id:`limestone-cenotes-v1`,name:`Limestone Cenotes & Sinkholes`,geology:`Collapsed karst limestone shelf punctured by deep sapphire cenote wells & flooded cave passages.`,floraAndPhenomena:`Subterranean sunbeam shafts, emerald lagoon caustics, humid canopy mist & cave-mouth swifts.`,elevationZones:`Submerged cenotes (-22..0 m) · Limestone rims (4–40 m) · Karst canopy shelf (45–210 m)`},{id:`mangrove-deltas-v1`,name:`Tidal Mangrove Deltas`,geology:`Labyrinthine intertidal silt channels, root-bound delta islets & broad brackish estuary flats.`,floraAndPhenomena:`Tidal dragonflies, humid estuary mist, evening firefly swarms & warm coastal sea breezes.`,elevationZones:`Tidal creeks (-5..0 m) · Mangrove islets (0.5–8 m) · Inner river levees (10–85 m)`},{id:`obsidian-steppes-v1`,name:`Obsidian Basalt Steppes`,geology:`Stepped volcanic glass terraces, fractured dark basalt escarpments & clear mineral rift lakes.`,floraAndPhenomena:`Crisp volcanic thermals, caldera glow horizons, wind ribbons & glassy specular reflections.`,elevationZones:`Rift lakes (-12..0 m) · Basalt benches (30–240 m) · Obsidian escarpments (260–680 m)`},{id:`bioluminescent-fjords-v1`,name:`Bioluminescent Fjords`,geology:`Glacier-carved dark gneiss sea cliffs, submerged deep-water troughs & glowing shoreline coves.`,floraAndPhenomena:`Nocturnal dinoflagellate surf glow, aurora reflections, sea-cave echo & cold katabatic winds.`,elevationZones:`Glowing inlets (-28..0 m) · Basalt ledges (10–140 m) · Ice-scoured ridges (150–640 m)`},{id:`redwood-calderas-v1`,name:`Redwood Calderas`,geology:`Ancient sunken volcanic caldera rim filled with deep humus benches, mist basins & basalt springs.`,floraAndPhenomena:`Towering coastal redwoods, drifting canopy mist, sunbeam cathedral shafts & humid forest chorus.`,elevationZones:`Caldera springs (-10..0 m) · Redwood benches (12–190 m) · Caldera rim walls (220–720 m)`}]),m=new Map(p.map(e=>[e.id,e]));function ee(e,t){let n=t.trim().toLowerCase();return n?e.filter(e=>`${e.id} ${e.name} ${e.geology} ${e.floraAndPhenomena} ${e.elevationZones}`.toLowerCase().includes(n)):e}function h(e){let t=l(e,64).toLowerCase(),n=t.length>0?t:`ring-v1`;return m.get(n)||{id:n,name:n.replace(/-v\d+$/,``).split(`-`).filter(Boolean).map(e=>`${e.slice(0,1).toUpperCase()}${e.slice(1)}`).join(` `)||n,geology:`Pluggable procedural terrain profile (${n}).`,floraAndPhenomena:`Adaptive biome cover, atmospheric optics, and elevation-driven weather.`,elevationZones:`Littoral (< 15 m) · Midlands (15–400 m) · Highlands (> 400 m)`}}function g(e){if(e?.ends!==`caps`)return`Ringworld`;let t=typeof e.radiusM==`number`&&Number.isFinite(e.radiusM)?e.radiusM:3200,n=typeof e.widthM==`number`&&Number.isFinite(e.widthM)?e.widthM:32e3;return t>=6e3||n>=42e3?`Rama`:`Island Three`}function _(e,n){if(e?.ends!==`caps`)return{kind:`continuous`,index:0,total:0,label:`Continuous Land`,isOptionB:!1};let r=typeof e.bands==`number`&&Number.isFinite(e.bands),i=typeof e.generator==`string`?e.generator.trim().toLowerCase():``,a=r?Math.floor(e.bands):i===`oneill-banded-v1`?6:1;if(a<2||!Number.isFinite(e.circumferenceM)||e.circumferenceM<=0)return{kind:`continuous`,index:0,total:0,label:`Continuous Land`,isOptionB:!1};let o=a%2==0?Math.min(12,a/2):Math.min(12,a),s=o*2,c=y(n,e.circumferenceM)/e.circumferenceM,l=t(Math.floor(c*s),s),u=Math.floor(l/2)+1,d=l%2==0?`land`:`window`;return{kind:d,index:u,total:o,label:d===`land`?`Land Strip ${u}/${o}`:`Window Strip ${u}/${o}`,isOptionB:!0}}function v(e){return!Number.isFinite(e)||e<=0?0:Math.min(1,e)}function y(e,n){if(!Number.isFinite(n)||n<=0)return 0;let r=n/64,i=Number.isFinite(e.ts0)&&Number.isFinite(r)&&r>0?t(e.ts0,r)*64:0,a=Number.isFinite(i)?t(i,n):0,o=a+(Number.isFinite(e.s)?t(e.s,n):0),s=t(Number.isFinite(o)?o:a,n);return s===0?0:s}function te(e){let{spec:t,pos:n}=e,r=Number.isFinite(n.h)?n.h:0,i=typeof e.groundH==`number`&&Number.isFinite(e.groundH)?Math.max(0,r-e.groundH):Math.max(0,r),a=t?.ends===`caps`,o=t&&Number.isFinite(t.gravityG)&&t.gravityG>=0?t.gravityG:1,s=t&&Number.isFinite(t.radiusM)&&t.radiusM>0?t.radiusM:1,u=a?v(1-Math.max(0,r)/s):1,d=Math.round(o*u*1e3)/1e3,f=t&&Number.isFinite(t.oceanFraction)?t.oceanFraction:.25,p=typeof e.daylight==`number`&&Number.isFinite(e.daylight)?v(e.daylight):.8,m=typeof e.stormSeverity==`string`?e.stormSeverity.toLowerCase():`calm`,ee=m===`watch`||m===`warning`||m===`gale`||m===`storm`,y=_(t,n),te=a&&y.isOptionB,ne=y.label,re=t?l(t.generator,64).toLowerCase():``,ie=re.length>0?re:`ring-v1`,ae=h(ie),oe=g(t),b=t&&Number.isFinite(t.circumferenceM)&&t.circumferenceM>0?t.circumferenceM:262144,se=t&&Number.isFinite(t.widthM)&&t.widthM>0?t.widthM:0,x=[],S={},C=[];if(f>.02&&i<15&&r<=25&&(x.push(`coastal-shelf`),S[`coastal-shelf`]=`Now at ${Math.round(i)} m AGL near littoral zone`,C.push(`coastline`)),r>400&&(x.push(`alpine-ridges`),S[`alpine-ridges`]=`Current elevation ${Math.round(r)} m above datum`,C.push(`highland-overlook`)),i>900&&(x.push(`high-cruise`),S[`high-cruise`]=`Cruising at ${Math.round(i)} m AGL`,C.push(`high-cruise`)),a){x.push(`oneill-gravity`);let e=(s*2/1e3).toFixed(1);S[`oneill-gravity`]=`Local g(h) = ${d.toFixed(2)} g · Interior 2R = ${e} km`,C.push(`oneill-visit`),d<.5&&C.push(`axial-low-g`),te&&(x.push(`oneill-mirrors`),S[`oneill-mirrors`]=`Currently over ${ne} (${y.total}L+${y.total}W · 45° solar mirrors)`)}else{x.push(`ringworld-horizon`);let e=Math.sqrt(o*c*s),n=t?(t.circumferenceM/1e3).toFixed(0):`—`;S[`ringworld-horizon`]=`Rim spin ≈ ${(e/1e3).toFixed(1)} km/s · C = ${n} km`}p<.35&&(x.push(`archlight-eclipse`),S[`archlight-eclipse`]=`Low solar daylight (${Math.round(p*100)}%)`,C.push(`dusk-archlight`)),ee&&(x.push(`living-storm`),S[`living-storm`]=`Active weather advisory: ${m}`,C.push(`living-storm`));let w=t?l(t.name,96):``;return{ringName:w.length>0?w:`Ringworld`,generatorId:ie,biomeProfile:ae,habitatClass:oe,isCylinder:a,radiusM:s,circumferenceM:b,widthM:se,gravityG0:o,altitudeM:Math.round(r*10)/10,aglM:Math.round(i*10)/10,effectiveGravityG:d,stripLabel:ne,stripInfo:y,activeEntryIds:x,liveNotes:S,triggeredMilestones:C}}function ne(e,t=[],n=[]){let r=[`# Arcward Field Note — ${e.ringName}`,`Habitat: ${e.habitatClass} | Generator: ${e.biomeProfile.name} (${e.generatorId})`,`Strip Sensor: ${e.stripInfo.label} | Local Gravity: ${e.effectiveGravityG.toFixed(2)} g | Altitude: ${Math.round(e.altitudeM)} m (${Math.round(e.aglM)} m AGL)`,`Geology: ${e.biomeProfile.geology}`,`Flora & Phenomena: ${e.biomeProfile.floraAndPhenomena}`,`Elevation Zones: ${e.biomeProfile.elevationZones}`],i=e.activeEntryIds.map(t=>{let n=u.find(e=>e.id===t),r=e.liveNotes[t];return n?r?`- ${n.title}: ${r}`:`- ${n.title}`:null}).filter(e=>e!==null);return i.length>0&&r.push(`Live Phenomena:`,...i),n.length>0&&r.push(`Live Field Observations:`,...n.map(e=>`- [${e.tier}] ${e.title}: ${e.summary}`)),r.push(`Discoveries: ${t.length}/${d.length} milestones`),r.join(`
`)}function re(e){let t=Array.isArray(e)?e:e&&typeof e==`object`&&Object.hasOwn(e,`discovered`)&&Array.isArray(e.discovered)?e.discovered:[],n=new Set;for(let e of t)typeof e==`string`&&f.has(e)&&n.add(e);return d.map(e=>e.id).filter(e=>n.has(e))}function ie(e){if(!e||typeof e.getItem!=`function`)return[];try{let t=e.getItem(a);return!t||t.length>16384?[]:re(JSON.parse(t))}catch{return[]}}function ae(e,t){if(!e||typeof e.setItem!=`function`)return!1;try{let n=re(t);return e.setItem(a,JSON.stringify({v:1,discovered:n})),!0}catch{return!1}}function oe(e){if(!e)return!1;try{if(e.body?.classList?.contains(`aw-clean`))return!0}catch{}return n(e)}var b={activeElement:null};function se(t,n,i){if(!t||t.defaultPrevented||t.repeat||t.isComposing||t.keyCode===229||!t.altKey||!t.shiftKey||t.ctrlKey||t.metaKey||t.code!==`Digit3`)return!1;let a=t,o=n;if(r(a,b)||n?.activeElement!=null&&r(n.activeElement,b)||oe(n))return!1;if(i!=null&&typeof n?.querySelectorAll==`function`)try{return!(Array.from(n.querySelectorAll(`dialog[open]`)).some(e=>e!==i)||Array.from(n.querySelectorAll(`[aria-modal="true"]:not([hidden])`)).some(e=>e!==i))}catch{}return!e(o)}function x(e,t,n){if(!e||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||e.code!==`Escape`||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||oe(t)||r(e,b)||t?.activeElement!=null&&r(t.activeElement,b))return!1;if(typeof t?.querySelectorAll==`function`)try{if(Array.from(t.querySelectorAll(`dialog[open]`)).some(e=>e!==n)||Array.from(t.querySelectorAll(`[aria-modal="true"]:not([hidden])`)).some(e=>e!==n))return!1}catch{}else if(typeof t?.querySelector==`function`)try{let e=t.querySelector(`[aria-modal="true"]:not([hidden])`);if(e!=null&&e!==n)return!1}catch{}return!0}var S=[`arcward:fauna-call`,`arcward:ecology`,`arcward:transit-relay-repaired`,`arcward:building-enclosure`,`arcward:dig-salvage-yield`,`arcward:craft-flight-envelope`,`arcward:system-space-render`];function C(e){return!e||typeof e!=`object`||Array.isArray(e)?null:e}function w(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function T(e,t){let n=w(e,t);return typeof n==`boolean`?n:null}function E(e,t){let n=w(e,t);return typeof n==`number`&&Number.isFinite(n)?n:null}function D(e,t=80){if(typeof e!=`string`)return null;let n=``;for(let t=0;t<e.length;t++){let r=e.charCodeAt(t);n+=r>=0&&r<=31||r>=127&&r<=159?` `:e[t]}let r=n.replace(/\s+/g,` `).trim();return r.length===0?null:r.length>t?r.slice(0,t).trimEnd():r}function O(e,t,n=80){return D(w(e,t),n)}function k(e){return e.replace(/[-_]+/g,` `).replace(/\s+/g,` `).trim().split(` `).filter(Boolean).map(e=>e.toLowerCase()===`oneill`?`O'Neill`:`${e[0]?.toUpperCase()??``}${e.slice(1)}`).join(` `)}function A(e){let t=(e%360+360)%360;return t<90?`spring-bloom`:t<180?`summer-peak`:t<270?`autumn-drift`:`winter-refuge`}function ce(e,t){let n=C(t);if(!n)return null;if(e===`arcward:fauna-call`){let e=O(n,`speciesName`)??O(n,`species`)??O(n,`speciesId`)??O(n,`label`),t=O(n,`callKind`)??O(n,`kind`)??O(n,`vocalisation`),r=E(n,`affectedCount`),i=O(n,`direction`);if(T(n,`cooledDown`)===!0&&!e||!e&&!t)return null;if(e){let n=k(e);return{action:`set`,highlight:{kind:`fauna`,tier:`M3`,title:`Wildlife Sighting · ${n}`,summary:t?`Detected live ${n} ${t} nearby.`:`Detected live ${n} vocalisation nearby.`}}}let a=k(t??`call`),o=i?` (${i})`:``,s=r!==null&&r>0?`${Math.round(r)} nearby wildlife responded${o}.`:`Wildlife ${a.toLowerCase()} call sounded${o}.`;return{action:`set`,highlight:{kind:`fauna`,tier:`M3`,title:`Wildlife Call · ${a}`,summary:s}}}if(e===`arcward:ecology`){let e=E(n,`seasonPhaseDeg`),t=O(n,`seasonQuarter`)??(e===null?null:A(e))??O(n,`season`)??O(n,`phase`),r=O(n,`seasonKind`),i=E(n,`migrationIntensity`)??0,a=O(n,`migrationSpeciesId`),o=O(n,`migrationHeadingLabel`),s=O(n,`migrationCorridor`)??O(n,`corridor`)??(T(n,`migrationActive`)===!0||i>=.15?a?`${a} migration${o?` ${o}`:``}`:`seasonal migration${o?` ${o}`:``}`:null),c=O(n,`biome`)??O(n,`zone`);return!t&&!r&&!s&&!c?null:{action:`set`,highlight:{kind:`ecology`,tier:`M3`,title:`Seasonal Ecology Cycle`,summary:`Active phase: ${[t?k(t):null,r&&r!==t?`${k(r)} cycle`:null,s?k(s):null,c?k(c):null].filter(Boolean).join(` · `)}.`}}}if(e===`arcward:transit-relay-repaired`){let e=O(n,`stationName`)??O(n,`stationId`)??O(n,`relayId`)??O(n,`label`),t=O(n,`stage`),r=t??`online`;return r.toLowerCase()===`damaged`||!e&&!t?null:{action:`set`,highlight:{kind:`transit`,tier:`M4`,title:`Transit Relay Online · ${e?k(e):`Transit Relay`}`,summary:`Regional corridor link restored (${r}).`}}}if(e===`arcward:building-enclosure`){if(T(n,`active`)===!1)return{action:`clear`,kind:`shelter`};let e=T(n,`sheltered`)??T(n,`enclosed`),t=E(n,`enclosureFactor`)??E(n,`enclosure`)??(e===null?null:+!!e),r=(E(n,`hearthWarmth`)??0)>=.25||T(n,`hearthActive`)===!0;if(t===null&&!r&&e===null)return null;let i=e===!0||(t??0)>=.4;if(!i&&!r)return{action:`clear`,kind:`shelter`};let a=Math.round(Math.max(0,Math.min(1,t??+!!i))*100),o=O(n,`material`),s=o?`${k(o)} `:``;return{action:`set`,highlight:{kind:`shelter`,tier:`M5`,title:r?`Pressurized Hearth Shelter`:`Enclosed Field Shelter`,summary:r?`${s}Thermal enclosure active (${a}% sealed · hearth warm).`.trim():`${s}Wind-shielded enclosure active (${a}% sealed).`.trim()}}}if(e===`arcward:dig-salvage-yield`){let e=O(n,`stratum`)??O(n,`resource`)??O(n,`material`)??O(n,`item`)??O(n,`yieldType`),t=E(n,`builderAlloy`)??0,r=E(n,`calcite`)??0,i=E(n,`basalt`)??0,a=E(n,`soil`)??0,o=E(n,`excavatedVolumeM3`)??0,s=E(n,`amount`)??E(n,`quantity`)??E(n,`count`)??0;if(!e&&!(t>0||r>0||i>0||a>0||o>0||s>0))return null;let c=e?k(e):`Subsurface Stratum`,l=[];return t>0&&l.push(`${Math.round(t)} Builder Alloy`),r>0&&l.push(`${Math.round(r)} Calcite`),i>0&&l.push(`${Math.round(i)} Basalt`),a>0&&l.push(`${Math.round(a)} Soil`),l.length===0&&s>0&&l.push(`${Math.round(s)} ${c}`),l.length===0&&o>0&&l.push(`${o.toFixed(1)} m³ excavated`),{action:`set`,highlight:{kind:`salvage`,tier:`M5`,title:`Strata Survey · ${c}`,summary:l.length>0?`Sampled ${l.join(`, `)}.`:`Excavated ${c} layer.`}}}if(e===`arcward:craft-flight-envelope`){let e=(O(n,`regime`)??``).toLowerCase(),t=T(n,`orbitalHandoffReady`)===!0;return e===`surface-aero`?{action:`clear`,kind:`flight`}:t||e===`orbital-handoff`?{action:`set`,highlight:{kind:`flight`,tier:`M6`,title:`Orbital Handoff Envelope`,summary:`Above atmospheric drag — ready for orbital transfer & rim launch.`}}:e===`exosphere-rcs`?{action:`set`,highlight:{kind:`flight`,tier:`M6`,title:`Exosphere RCS Flight`,summary:`Thin upper atmosphere — attitude and thrust controlled by cold-gas RCS.`}}:e===`stratosphere-blend`?{action:`set`,highlight:{kind:`flight`,tier:`M6`,title:`Stratosphere Aero/RCS Blend`,summary:`Transition layer blending aerodynamic lift with reaction thrusters.`}}:e===`oneill-axial-lowg`?{action:`set`,highlight:{kind:`flight`,tier:`M6`,title:`O'Neill Axial Low-G Corridor`,summary:`Central cylinder flight zone with minimal spin gravity and gentle Coriolis drift.`}}:null}if(e===`arcward:system-space-render`){let e=T(n,`active`),t=T(n,`visible`);return e===!0||t===!0||(E(n,`altitudeKm`)??0)>=40?{action:`set`,highlight:{kind:`space`,tier:`M6`,title:`System Space · ${k(O(n,`landmark`)??O(n,`target`)??O(n,`phase`)??`Ringworld Orbital View`)}`,summary:`Exterior orbital perspective active beyond the atmospheric rim.`}}:e===!1||t===!1?{action:`clear`,kind:`space`}:null}return null}var j={fauna:0,ecology:1,transit:2,shelter:3,salvage:4,flight:5,space:6};function le(e,t){let n=t.action===`set`?t.highlight.kind:t.kind,r=e.filter(e=>e.kind!==n);return t.action===`set`&&r.push(t.highlight),r.sort((e,t)=>(Object.hasOwn(j,e.kind)?j[e.kind]:99)-(Object.hasOwn(j,t.kind)?j[t.kind]:99)),r}var M=`aw-field-guide-style`,ue=500,N=new WeakMap,de=`
.aw-fg-host {
  position: fixed;
  top: 12px;
  left: 388px;
  z-index: 36;
  pointer-events: none;
  font: 500 12px/1.35 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  color: #f0f6ff;
}
@media (max-width: 1280px) {
  .aw-fg-host {
    top: 60px;
    left: 252px;
  }
}
@media (max-width: 820px) {
  .aw-fg-host {
    top: 368px;
    left: 14px;
  }
}
.aw-fg-pill {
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
.aw-fg-pill:hover,
.aw-fg-pill:focus-visible {
  background: rgba(18, 28, 44, 0.94);
  outline: 2px solid #93d5ff;
  outline-offset: 2px;
}
.aw-fg-dialog {
  box-sizing: border-box;
  width: min(560px, calc(100vw - 28px));
  max-height: min(82dvh, 680px);
  border: 1px solid rgba(176, 222, 255, 0.36);
  border-radius: 14px;
  background: rgba(10, 16, 26, 0.95);
  color: #f0f6ff;
  padding: 16px;
  box-shadow: 0 18px 46px rgba(0, 0, 0, 0.56);
  font: 500 13px/1.45 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  overflow-y: auto;
  overscroll-behavior: contain;
}
.aw-fg-dialog::backdrop {
  background: rgba(4, 8, 16, 0.62);
  backdrop-filter: blur(4px);
}
.aw-fg-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 10px;
}
.aw-fg-head-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}
.aw-fg-title {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
  color: #f4f9ff;
  overflow-wrap: anywhere;
}
.aw-fg-sub {
  margin: 2px 0 0;
  font-size: 11px;
  color: #b8d4f0;
  overflow-wrap: anywhere;
}
.aw-fg-btn {
  appearance: none;
  border: 1px solid rgba(190, 224, 255, 0.38);
  border-radius: 7px;
  background: rgba(255, 255, 255, 0.09);
  color: #f0f6ff;
  font: inherit;
  font-size: 12px;
  padding: 4px 10px;
  cursor: pointer;
}
.aw-fg-btn:hover,
.aw-fg-btn:focus-visible {
  background: rgba(255, 255, 255, 0.2);
  outline: 2px solid #93d5ff;
  outline-offset: 1px;
}
.aw-fg-copy-btn {
  background: #075985;
  border-color: #7dd3fc;
  color: #f8fafc;
  font-weight: 600;
}
.aw-fg-copy-btn:hover,
.aw-fg-copy-btn:focus-visible {
  background: #0369a1;
  border-color: #bae6fd;
}
.aw-fg-copy-status {
  margin: 0 0 8px;
  min-height: 16px;
  font-size: 11px;
  color: #bae6fd;
}
.aw-fg-search-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-bottom: 8px;
}
.aw-fg-search {
  box-sizing: border-box;
  flex: 1 1 180px;
  min-width: 0;
  min-height: 32px;
  padding: 4px 10px;
  border-radius: 7px;
  border: 1px solid rgba(176, 222, 255, 0.4);
  background: #0b1424;
  color: #f0f6ff;
  font: inherit;
  font-size: 12px;
}
.aw-fg-search::placeholder {
  color: #a8c4e0;
}
.aw-fg-search:focus-visible {
  outline: 2px solid #93d5ff;
  outline-offset: 2px;
}
.aw-fg-search-count {
  font-size: 11px;
  color: #b8d4f0;
  white-space: nowrap;
}
.aw-fg-empty {
  margin: 8px 0;
  font-size: 12px;
  color: #c8def5;
}
.aw-fg-search-clear[hidden],
.aw-fg-empty[hidden],
.aw-fg-sec-title[hidden] {
  display: none;
}
.aw-fg-sec-title {
  margin: 12px 0 6px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: #93d5ff;
}
.aw-fg-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.aw-fg-card {
  border: 1px solid rgba(176, 222, 255, 0.24);
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.05);
  padding: 9px 11px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.aw-fg-card[data-live="true"] {
  border-color: rgba(110, 231, 183, 0.65);
  background: rgba(16, 62, 52, 0.34);
}
.aw-fg-card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.aw-fg-card-name {
  font-weight: 600;
  color: #f4f9ff;
  overflow-wrap: anywhere;
}
.aw-fg-chip {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 999px;
  border: 1px solid rgba(176, 222, 255, 0.35);
  color: #c8def5;
  flex-shrink: 0;
}
.aw-fg-formula {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  color: #93d5ff;
  overflow-wrap: anywhere;
}
.aw-fg-note {
  font-size: 11px;
  color: #86efac;
  overflow-wrap: anywhere;
}
.aw-fg-body {
  margin: 0;
  font-size: 12px;
  color: #d9ebff;
  overflow-wrap: anywhere;
}
.aw-fg-check-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 12px;
}
.aw-fg-milestones {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 6px;
  margin-top: 6px;
}
.aw-fg-ms {
  border: 1px solid rgba(176, 222, 255, 0.22);
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.04);
  padding: 6px 8px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.aw-fg-ms[data-done="true"] {
  border-color: rgba(110, 231, 183, 0.55);
  background: rgba(16, 62, 52, 0.28);
}
.aw-fg-ms-title {
  font-size: 12px;
  font-weight: 600;
  color: #f4f9ff;
}
.aw-fg-ms-hint {
  font-size: 11px;
  color: #b8d4f0;
}
.aw-fg-banner {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  margin-bottom: 10px;
}
.aw-fg-badge {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  border-radius: 999px;
  padding: 2px 9px;
  font-size: 11px;
  font-weight: 600;
  border: 1px solid rgba(176, 222, 255, 0.4);
  background: #132238;
  color: #e2f1ff;
  overflow-wrap: anywhere;
}
.aw-fg-badge--land {
  background: #133126;
  border-color: rgba(74, 222, 128, 0.55);
  color: #dcfce7;
}
.aw-fg-badge--window {
  background: #0f2942;
  border-color: rgba(56, 189, 248, 0.6);
  color: #e0f2fe;
}
.aw-fg-tabs {
  display: flex;
  gap: 6px;
  margin-bottom: 10px;
  border-bottom: 1px solid rgba(176, 222, 255, 0.24);
  padding-bottom: 8px;
}
.aw-fg-tab {
  appearance: none;
  border: 1px solid rgba(176, 222, 255, 0.36);
  border-radius: 999px;
  background: #132033;
  color: #e2f1ff;
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  padding: 4px 12px;
  cursor: pointer;
}
.aw-fg-tab:focus-visible {
  outline: 2px solid #93d5ff;
  outline-offset: 2px;
}
.aw-fg-tab[aria-selected="true"] {
  background: #0369a1;
  border-color: #7dd3fc;
  color: #f8fafc;
}
.aw-fg-tabpanel[hidden] {
  display: none;
}
.aw-fg-kv-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 8px;
  margin-bottom: 10px;
}
.aw-fg-kv {
  border: 1px solid rgba(176, 222, 255, 0.24);
  border-radius: 8px;
  background: rgba(15, 25, 42, 0.85);
  padding: 7px 9px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.aw-fg-kv-k {
  font-size: 10px;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: #b8d4f0;
}
.aw-fg-kv-v {
  font-size: 13px;
  font-weight: 700;
  color: #f4f9ff;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
@media (max-width: 600px), (max-height: 560px) {
  .aw-fg-dialog {
    width: calc(100dvw - 16px);
    max-width: calc(100dvw - 16px);
    max-height: calc(100dvh - 140px);
    padding: 12px;
  }
  .aw-fg-head {
    flex-wrap: wrap;
    align-items: flex-start;
  }
  .aw-fg-pill,
  .aw-fg-btn,
  .aw-fg-tab,
  .aw-fg-search {
    min-height: 36px;
  }
}
:where(body:has(.aw-p-audio-captions:not([hidden])), body:has(.aw-toast.aw-show)) .aw-fg-dialog {
  max-height: min(76dvh, calc(100dvh - 168px));
}
@media (prefers-reduced-motion: reduce) {
  .aw-fg-dialog,
  .aw-fg-pill,
  .aw-fg-tab,
  .aw-fg-btn {
    transition: none;
  }
}
@media (forced-colors: active) {
  .aw-fg-dialog,
  .aw-fg-card,
  .aw-fg-kv,
  .aw-fg-ms {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border: 1px solid CanvasText;
  }
  .aw-fg-title,
  .aw-fg-sub,
  .aw-fg-copy-status,
  .aw-fg-search-count,
  .aw-fg-empty,
  .aw-fg-sec-title,
  .aw-fg-card-name,
  .aw-fg-formula,
  .aw-fg-note,
  .aw-fg-body,
  .aw-fg-ms-title,
  .aw-fg-ms-hint,
  .aw-fg-kv-k,
  .aw-fg-kv-v {
    color: inherit;
  }
  .aw-fg-badge,
  .aw-fg-chip {
    forced-color-adjust: auto;
    border: 1px solid ButtonText;
  }
  .aw-fg-pill,
  .aw-fg-pill:hover:not(:disabled),
  .aw-fg-btn,
  .aw-fg-btn:hover:not(:disabled),
  .aw-fg-copy-btn,
  .aw-fg-copy-btn:hover:not(:disabled),
  .aw-fg-tab,
  .aw-fg-tab:hover:not(:disabled) {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border: 1px solid ButtonText;
  }
  .aw-fg-pill:hover:not(:disabled),
  .aw-fg-btn:hover:not(:disabled),
  .aw-fg-copy-btn:hover:not(:disabled),
  .aw-fg-tab:hover:not(:disabled) {
    border-color: Highlight;
  }
  .aw-fg-pill:disabled,
  .aw-fg-pill:disabled:hover,
  .aw-fg-btn:disabled,
  .aw-fg-btn:disabled:hover,
  .aw-fg-copy-btn:disabled,
  .aw-fg-copy-btn:disabled:hover,
  .aw-fg-tab:disabled,
  .aw-fg-tab:disabled:hover {
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-fg-search {
    forced-color-adjust: auto;
    background: Field;
    color: FieldText;
    border: 1px solid FieldText;
  }
  .aw-fg-search::placeholder {
    color: GrayText;
  }
  .aw-fg-tab[aria-selected="true"],
  .aw-fg-tab[aria-selected="true"]:hover:not(:disabled),
  .aw-fg-tab[aria-selected="true"]:focus-visible {
    forced-color-adjust: auto;
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
  .aw-fg-pill:focus-visible,
  .aw-fg-btn:focus-visible,
  .aw-fg-copy-btn:focus-visible,
  .aw-fg-tab:focus-visible,
  .aw-fg-search:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
html.aw-clean .aw-fg-host,
body.aw-clean .aw-fg-host,
body:has(.aw-ui.aw-clean) .aw-fg-host,
.aw-clean .aw-fg-host,
html.aw-clean .aw-fg-dialog,
body.aw-clean .aw-fg-dialog,
body:has(.aw-ui.aw-clean) .aw-fg-dialog,
.aw-clean .aw-fg-dialog {
  display: none;
}
`;function P(e){if(typeof e==`function`)try{e()}catch{}}function fe(e){let t=N.get(e)??0;if(N.set(e,t+1),t===0&&e.head&&typeof e.createElement==`function`)try{if(!e.getElementById(M)){let t=e.createElement(`style`);t.id=M,t.textContent=de,e.head.appendChild(t)}}catch{}let n=!1;return()=>{if(n)return;n=!0;let t=N.get(e)??0;if(t<=1){N.delete(e);try{e.getElementById(M)?.remove()}catch{}}else N.set(e,t-1)}}function F(e,t,n){if(e&&typeof e.dispatchEvent==`function`)try{typeof CustomEvent==`function`?e.dispatchEvent(new CustomEvent(t,{detail:n})):e.dispatchEvent({type:t,detail:n})}catch{}}function pe(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=e,n=Object.hasOwn(t,`severity`)?l(t.severity,32):``;if(n.length>0)return n;let r=Object.hasOwn(t,`stormCellDistM`)?t.stormCellDistM:void 0,i=Object.hasOwn(t,`precipRate`)?t.precipRate:void 0,a=Object.hasOwn(t,`windSpeedMps`)?t.windSpeedMps:void 0,o=typeof r==`number`&&Number.isFinite(r),s=typeof i==`number`&&Number.isFinite(i),c=typeof a==`number`&&Number.isFinite(a);return!o&&!s&&!c?null:o&&r<8e3?`warning`:s&&i>=.35||c&&a>=14?`watch`:`calm`}function me(e){try{return e?.localStorage??(typeof localStorage<`u`?localStorage:null)}catch{return null}}function I(e){for(;e.firstChild;)e.removeChild(e.firstChild)}function L(e,n={}){let r=n.doc===void 0?typeof document<`u`?document:null:n.doc,a=n.win===void 0?typeof window<`u`?window:null:n.win,c=n.storage===void 0?me(a):n.storage,l=typeof n.sampleMs==`number`&&Number.isFinite(n.sampleMs)&&n.sampleMs>=0?n.sampleMs:ue,f=n.mountHud!==!1&&r!=null,m=!1,h=!1,g=`here`,_=``,v=`calm`,y,b=null,C=ie(c),w=[],T=new WeakSet,E=null,D=null,O=null,k=null,A=null,j=null,M=null,N=null,de=new Map,L=new Map,R=null,z=null,B=null,V=null,he=null,H=null,U=null,W=null,G=null,K=null,q=null,J=null,Y=null,X=null,Z=null,Q=null,ge=()=>{let r;try{r=e.readLiveView?.()}catch{r=void 0}let a=r?.pos??{ts0:0,s:0,u:0,h:0},o;if(typeof n.readGroundH==`function`)try{o=n.readGroundH(a)}catch{o=void 0}let s;if(typeof n.readDaylight==`function`)try{s=n.readDaylight()}catch{s=void 0}else if(e.spec)try{let n=e.readCurrentView?.()?.timeS;if(typeof n==`number`&&Number.isFinite(n)){let r=t(i(e.spec,a,n),1);s=.5-.5*Math.cos(2*Math.PI*r)}}catch{s=void 0}return te({spec:e.spec,pos:a,groundH:o,daylight:s,stormSeverity:v})},$=ge(),_e=e=>{let t=C.length,n=re([...C,...e]);return n.length!==t&&(C=n,ae(c,C),!0)},ve=(e,t,n)=>{if(!r)return;let i=u.find(e=>e.id===t);if(!i)return;let a=r.createElement(`article`);a.className=`aw-fg-card`,a.dataset.live=String(n);let o=r.createElement(`div`);o.className=`aw-fg-card-top`;let s=r.createElement(`span`);s.className=`aw-fg-card-name`,s.textContent=i.title;let c=r.createElement(`span`);c.className=`aw-fg-chip`,c.textContent=n?`Live · ${i.category}`:i.category,o.appendChild(s),o.appendChild(c);let l=r.createElement(`div`);l.className=`aw-fg-formula`,l.textContent=i.formula;let d=r.createElement(`p`);d.className=`aw-fg-body`,d.textContent=i.summary,a.appendChild(o),a.appendChild(l);let f=$.liveNotes[i.id];if(f){let e=r.createElement(`div`);e.className=`aw-fg-note`,e.textContent=f,a.appendChild(e)}a.appendChild(d),e.appendChild(a)},ye=(e,t,n)=>{if(!r)return;let i=r.createElement(`article`);i.className=`aw-fg-card`,i.dataset.live=String(n),n&&i.setAttribute(`data-fg-active-biome`,`true`),i.setAttribute(`data-biome-id`,t.id);let a=r.createElement(`div`);a.className=`aw-fg-card-top`;let o=r.createElement(`span`);o.className=`aw-fg-card-name`,o.textContent=t.name;let s=r.createElement(`span`);s.className=`aw-fg-chip`,s.textContent=n?`Active · ${t.id}`:t.id,a.appendChild(o),a.appendChild(s);let c=r.createElement(`p`);c.className=`aw-fg-body`,c.textContent=`Geology: ${t.geology}`;let l=r.createElement(`p`);l.className=`aw-fg-body`,l.textContent=`Flora & Phenomena: ${t.floraAndPhenomena}`;let u=r.createElement(`div`);u.className=`aw-fg-formula`,u.textContent=t.elevationZones,i.appendChild(a),i.appendChild(c),i.appendChild(l),i.appendChild(u),e.appendChild(i)},be=e=>!Number.isFinite(e)||e<=0?`—`:e>=1e9?`${(e/1e9).toFixed(2)} Gm`:e>=1e4?`${(e/1e3).toFixed(1)} km`:e>=1e3?`${(e/1e3).toFixed(2)} km`:`${Math.round(e)} m`,xe=()=>{for(let[e,t]of de){let n=g===e;t.setAttribute(`aria-selected`,String(n)),t.tabIndex=n?0:-1}for(let[e,t]of L)t.hidden=g!==e},Se=e=>{m||(g=e===`biomes`||e===`habitat`?e:`here`,xe())},Ce=()=>ne($,C,w),we=async()=>{if(m)return!1;let e=Ce(),t=e=>{!m&&A&&(A.textContent=e)};if(typeof n.copyText==`function`)try{return await n.copyText(e),t(`Copied field note for ${$.ringName}.`),!0}catch{return t(`Could not copy field note.`),!1}let i=a?.navigator??(typeof navigator<`u`?navigator:void 0);if(i?.clipboard&&typeof i.clipboard.writeText==`function`)try{return await i.clipboard.writeText(e),t(`Copied field note for ${$.ringName}.`),!0}catch{}if(r&&typeof r.createElement==`function`&&typeof r.execCommand==`function`){let n=r.createElement(`textarea`);n.value=e,n.setAttribute(`readonly`,`true`),n.style.position=`fixed`,n.style.opacity=`0`,(r.body??r.documentElement)?.appendChild(n);try{n.select();let e=r.execCommand(`copy`);return t(e?`Copied field note for ${$.ringName}.`:`Could not copy field note.`),e}catch{return t(`Could not copy field note.`),!1}finally{n.remove()}}return t(`Clipboard unavailable.`),!1},Te=()=>{if(!Y||!X)return;let e=p.some(e=>e.id===$.biomeProfile.id)?p:[$.biomeProfile,...p],t=_.trim(),n=ee(e,_),i=n.some(e=>e.id===$.biomeProfile.id),a=n.filter(e=>e.id!==$.biomeProfile.id);U&&r?.activeElement!==U&&U.value!==_&&(U.value=_),W&&(W.hidden=t.length===0),G&&(G.textContent=t.length===0?`${e.length} biome profiles`:`${n.length} of ${e.length} matching`),K&&(K.hidden=n.length>0),q&&(q.hidden=!i),J&&(J.hidden=a.length===0),I(Y),i&&ye(Y,$.biomeProfile,!0),I(X);for(let e of a)ye(X,e,!1)},Ee=e=>{m||(_=typeof e==`string`?e:``,Te())},De=()=>{if(m||!D||(D.setAttribute(`aria-expanded`,String(h)),D.textContent=`Field Guide · ${C.length}/${d.length} (Alt+Shift+3)`,!h||!k||!B||!V||!he||!H||!r))return;xe(),k.textContent=$.isCylinder?`${$.ringName} · ${$.habitatClass} (${$.effectiveGravityG.toFixed(2)} g · ${$.stripLabel})`:`${$.ringName} · Open ${$.habitatClass} (AGL ${Math.round($.aglM)} m)`,j&&(j.textContent=$.habitatClass),M&&(M.textContent=`${$.biomeProfile.name} (${$.generatorId})`),N&&(N.textContent=$.stripInfo.label,N.className=$.stripInfo.kind===`land`?`aw-fg-badge aw-fg-badge--land`:$.stripInfo.kind===`window`?`aw-fg-badge aw-fg-badge--window`:`aw-fg-badge`),I(B);let e=new Set($.activeEntryIds);for(let e of $.activeEntryIds)ve(B,e,!0);if(R&&z){let e=w.length>0;R.hidden=!e,z.hidden=!e,I(z);for(let e of w){let t=r.createElement(`article`);t.className=`aw-fg-card`,t.dataset.live=`true`,t.setAttribute(`data-fg-discovery-kind`,e.kind);let n=r.createElement(`div`);n.className=`aw-fg-card-top`;let i=r.createElement(`span`);i.className=`aw-fg-card-name`,i.textContent=e.title;let a=r.createElement(`span`);a.className=`aw-fg-chip`,a.textContent=e.tier,n.appendChild(i),n.appendChild(a);let o=r.createElement(`p`);o.className=`aw-fg-body`,o.textContent=e.summary,t.appendChild(n),t.appendChild(o),z.appendChild(t)}}he.textContent=`Auto-Discovery Checklist (${C.length}/${d.length})`,I(H);let t=new Set(C);for(let e of d){let n=t.has(e.id),i=r.createElement(`div`);i.className=`aw-fg-ms`,i.dataset.done=String(n);let a=r.createElement(`span`);a.className=`aw-fg-ms-title`,a.textContent=`${n?`✓`:`○`} ${e.label}`;let o=r.createElement(`span`);o.className=`aw-fg-ms-hint`,o.textContent=e.hint,i.appendChild(a),i.appendChild(o),H.appendChild(i)}I(V);for(let t of u)e.has(t.id)||ve(V,t.id,!1);if(Te(),Z&&Q){I(Z);let t=[[`Habitat Class`,$.habitatClass],[`Strip Sensor`,$.stripInfo.label],[`Local Gravity g(h)`,`${$.effectiveGravityG.toFixed(2)} g`],[`Radius R`,be($.radiusM)],[`Circumference C`,be($.circumferenceM)],[`Width / Length`,be($.widthM)]];$.stripInfo.isOptionB&&t.push([`Solar Mirrors`,`${$.stripInfo.total}L+${$.stripInfo.total}W · 45° mirror banks`]);for(let[e,n]of t){let t=r.createElement(`div`);t.className=`aw-fg-kv`;let i=r.createElement(`span`);i.className=`aw-fg-kv-k`,i.textContent=e;let a=r.createElement(`span`);a.className=`aw-fg-kv-v`,a.textContent=n,t.appendChild(i),t.appendChild(a),Z.appendChild(t)}I(Q);for(let t of u)(t.category===`Astrophysics`||t.category===`Habitat`)&&ve(Q,t.id,e.has(t.id))}},Oe=()=>(m||($=ge(),_e($.triggeredMilestones),De(),F(r,o,{open:h,context:$,discovered:C})),$),ke=e=>{if(m)return;let t=!!e;if(t!==h){if(h=t,O){if(h){O.setAttribute(`aria-modal`,`true`);try{typeof O.showModal==`function`?O.open||O.showModal():O.setAttribute(`open`,``)}catch{O.setAttribute(`open`,``)}}else{O.removeAttribute(`aria-modal`);try{typeof O.close==`function`&&O.open?O.close():O.removeAttribute(`open`)}catch{O.removeAttribute(`open`)}oe(r)||D?.focus?.()}}De(),F(r,o,{open:h,context:$,discovered:C})}},Ae=()=>(ke(!h),h),je=()=>{m||(C=[],ae(c,C),De(),F(r,o,{open:h,context:$,discovered:C}))},Me=e=>{if(e.target!==O||!O)return;let t=e;if(typeof O.getBoundingClientRect==`function`&&typeof t.clientX==`number`&&typeof t.clientY==`number`&&(t.clientX!==0||t.clientY!==0)){let e=O.getBoundingClientRect();if(e.width>0&&e.height>0&&t.clientX>=e.left&&t.clientX<=e.right&&t.clientY>=e.top&&t.clientY<=e.bottom)return}ke(!1)},Ne=e=>{e.preventDefault(),ke(!1)},Pe=()=>{O?.removeAttribute(`aria-modal`),!m&&h&&(h=!1,De(),F(r,o,{open:h,context:$,discovered:C}),oe(r)||D?.focus?.())},Fe=e=>{let t=e;t.code===`Escape`||t.altKey&&t.shiftKey&&!t.ctrlKey&&!t.metaKey&&t.code===`Digit3`||e.stopPropagation?.()};if(f&&r&&typeof r.createElement==`function`){b=fe(r),E=r.createElement(`div`),E.className=`aw-fg-host`,D=r.createElement(`button`),D.type=`button`,D.className=`aw-fg-pill`,D.setAttribute(`aria-expanded`,`false`),D.setAttribute(`aria-haspopup`,`dialog`),D.addEventListener(`click`,()=>Ae()),E.appendChild(D),O=r.createElement(`dialog`),O.className=`aw-fg-dialog`,O.setAttribute(`aria-label`,`Naturalist and Astrophysics Field Guide`),O.addEventListener(`click`,Me),O.addEventListener(`cancel`,Ne),O.addEventListener(`close`,Pe),O.addEventListener(`keydown`,Fe);let e=r.createElement(`div`);e.className=`aw-fg-head`;let t=r.createElement(`div`),n=r.createElement(`h2`);n.className=`aw-fg-title`,n.textContent=`Naturalist & Astrophysics Field Guide`,k=r.createElement(`p`),k.className=`aw-fg-sub`,t.appendChild(n),t.appendChild(k);let i=r.createElement(`div`);i.className=`aw-fg-head-actions`;let a=r.createElement(`button`);a.type=`button`,a.className=`aw-fg-btn aw-fg-copy-btn`,a.setAttribute(`data-action`,`copy-field-note`),a.textContent=`Copy Field Note`,a.addEventListener(`click`,()=>{we()});let o=r.createElement(`button`);o.type=`button`,o.className=`aw-fg-btn`,o.textContent=`Close`,o.addEventListener(`click`,()=>ke(!1)),i.appendChild(a),i.appendChild(o),e.appendChild(t),e.appendChild(i),A=r.createElement(`p`),A.className=`aw-fg-copy-status`,A.setAttribute(`role`,`status`),A.setAttribute(`aria-live`,`polite`),A.setAttribute(`data-fg-copy-status`,`1`);let s=r.createElement(`div`);s.className=`aw-fg-banner`,s.setAttribute(`data-fg-banner`,`1`),j=r.createElement(`span`),j.className=`aw-fg-badge`,j.setAttribute(`data-fg-habitat-class`,`1`),M=r.createElement(`span`),M.className=`aw-fg-badge`,M.setAttribute(`data-fg-generator`,`1`),N=r.createElement(`span`),N.className=`aw-fg-badge`,N.setAttribute(`data-fg-strip-badge`,`1`),s.appendChild(j),s.appendChild(M),s.appendChild(N);let c=[{id:`here`,label:`Here`},{id:`biomes`,label:`Biomes`},{id:`habitat`,label:`Habitat`}],l=r.createElement(`div`);l.className=`aw-fg-tabs`,l.setAttribute(`role`,`tablist`),l.setAttribute(`aria-label`,`Field Guide sections`),de=new Map,L=new Map;for(let e=0;e<c.length;e++){let t=c[e],n=r.createElement(`button`);n.type=`button`,n.className=`aw-fg-tab`,n.id=`aw-fg-tab-${t.id}`,n.setAttribute(`role`,`tab`),n.setAttribute(`data-tab`,t.id),n.setAttribute(`aria-controls`,`aw-fg-panel-${t.id}`),n.setAttribute(`aria-selected`,String(g===t.id)),n.tabIndex=g===t.id?0:-1,n.textContent=t.label,n.addEventListener(`click`,()=>Se(t.id)),n.addEventListener(`keydown`,t=>{let n=t;if(n.defaultPrevented||n.isComposing||n.keyCode===229||n.altKey||n.ctrlKey||n.metaKey||n.shiftKey||n.code!==`ArrowRight`&&n.code!==`ArrowLeft`)return;n.preventDefault(),n.stopPropagation();let r=n.code===`ArrowRight`?1:-1,i=(e+r+c.length)%c.length,a=c[i];a&&(Se(a.id),de.get(a.id)?.focus?.())}),de.set(t.id,n),l.appendChild(n)}let u=r.createElement(`div`);u.className=`aw-fg-tabpanel`,u.id=`aw-fg-panel-here`,u.setAttribute(`role`,`tabpanel`),u.setAttribute(`aria-labelledby`,`aw-fg-tab-here`),u.setAttribute(`data-tabpanel`,`here`),R=r.createElement(`h3`),R.className=`aw-fg-sec-title`,R.textContent=`Live Field Observations (M3–M6)`,R.hidden=!0,z=r.createElement(`div`),z.className=`aw-fg-list`,z.setAttribute(`data-fg-live-discoveries`,`true`),z.hidden=!0;let d=r.createElement(`h3`);d.className=`aw-fg-sec-title`,d.textContent=`Live Around You`,B=r.createElement(`div`),B.className=`aw-fg-list`;let f=r.createElement(`div`);f.className=`aw-fg-check-head`,he=r.createElement(`h3`),he.className=`aw-fg-sec-title`;let m=r.createElement(`button`);m.type=`button`,m.className=`aw-fg-btn`,m.textContent=`Reset`,m.addEventListener(`click`,()=>je()),f.appendChild(he),f.appendChild(m),H=r.createElement(`div`),H.className=`aw-fg-milestones`;let ee=r.createElement(`h3`);ee.className=`aw-fg-sec-title`,ee.textContent=`Field Reference`,V=r.createElement(`div`),V.className=`aw-fg-list`,u.appendChild(R),u.appendChild(z),u.appendChild(d),u.appendChild(B),u.appendChild(f),u.appendChild(H),u.appendChild(ee),u.appendChild(V),L.set(`here`,u);let h=r.createElement(`div`);h.className=`aw-fg-tabpanel`,h.id=`aw-fg-panel-biomes`,h.setAttribute(`role`,`tabpanel`),h.setAttribute(`aria-labelledby`,`aw-fg-tab-biomes`),h.setAttribute(`data-tabpanel`,`biomes`),h.hidden=!0;let _=r.createElement(`div`);_.className=`aw-fg-search-row`,U=r.createElement(`input`),U.type=`search`,U.className=`aw-fg-search`,U.setAttribute(`role`,`searchbox`),U.setAttribute(`aria-label`,`Search biome ecology profiles`),U.placeholder=`Search ${p.length} biome profiles (e.g. mangrove, obsidian, cenote, tepui)…`,U.addEventListener(`input`,()=>{Ee(U?.value??``)}),W=r.createElement(`button`),W.type=`button`,W.className=`aw-fg-btn aw-fg-search-clear`,W.setAttribute(`data-action`,`clear-biome-search`),W.textContent=`Clear`,W.hidden=!0,W.addEventListener(`click`,()=>{Ee(``),U?.focus?.()}),G=r.createElement(`span`),G.className=`aw-fg-search-count`,G.setAttribute(`aria-live`,`polite`),G.setAttribute(`data-fg-biome-count`,`1`),_.appendChild(U),_.appendChild(W),_.appendChild(G),K=r.createElement(`p`),K.className=`aw-fg-empty`,K.setAttribute(`data-fg-biome-empty`,`true`),K.textContent=`No biome ecology profiles match your search.`,K.hidden=!0,q=r.createElement(`h3`),q.className=`aw-fg-sec-title`,q.textContent=`Active World-Generator Ecology`,Y=r.createElement(`div`),Y.className=`aw-fg-list`,J=r.createElement(`h3`),J.className=`aw-fg-sec-title`,J.textContent=`All Pluggable World Generators`,X=r.createElement(`div`),X.className=`aw-fg-list`,h.appendChild(_),h.appendChild(K),h.appendChild(q),h.appendChild(Y),h.appendChild(J),h.appendChild(X),L.set(`biomes`,h);let v=r.createElement(`div`);v.className=`aw-fg-tabpanel`,v.id=`aw-fg-panel-habitat`,v.setAttribute(`role`,`tabpanel`),v.setAttribute(`aria-labelledby`,`aw-fg-tab-habitat`),v.setAttribute(`data-tabpanel`,`habitat`),v.hidden=!0;let y=r.createElement(`h3`);y.className=`aw-fg-sec-title`,y.textContent=`Active Habitat Geometry & Strip Sensor`,Z=r.createElement(`div`),Z.className=`aw-fg-kv-grid`;let te=r.createElement(`h3`);te.className=`aw-fg-sec-title`,te.textContent=`Habitat & Astrophysics Notes`,Q=r.createElement(`div`),Q.className=`aw-fg-list`,v.appendChild(y),v.appendChild(Z),v.appendChild(te),v.appendChild(Q),L.set(`habitat`,v),O.appendChild(e),O.appendChild(A),O.appendChild(s),O.appendChild(l),O.appendChild(u),O.appendChild(h),O.appendChild(v);let ne=r.body??r.documentElement;ne?.appendChild(E),ne?.appendChild(O)}let Ie=e=>{if(m)return;let t=e;if(t.code===`Escape`&&h){if(!x(t,r,O))return;t.preventDefault?.(),t.stopPropagation?.(),ke(!1)}else se(t,r,O)&&(t.preventDefault?.(),Ae())};a?.addEventListener?.(`keydown`,Ie,!0);let Le=e=>{if(m)return;let t=pe(e.detail);t!==null&&(v=t,Oe())};a?.addEventListener?.(s,Le),r?.addEventListener?.(s,Le);let Re=e=>{if(m)return;let t=e;t.storageArea!=null&&c!=null&&t.storageArea!==c||t.key!==null&&t.key!==`arcward.fieldguide.v1`||(C=ie(c),De(),F(r,o,{open:h,context:$,discovered:C}))};a?.addEventListener?.(`storage`,Re);let ze=e=>{if(m||!e||T.has(e))return;T.add(e);let t=ce(e.type,e.detail);t&&(w=le(w,t),De(),F(r,o,{open:h,context:$,discovered:C,liveDiscoveries:w}))};for(let e of S)r?.addEventListener?.(e,ze,{passive:!0}),a?.addEventListener?.(e,ze,{passive:!0});let Be=e.onRingChange?.(()=>{m||(w=[],Oe())});return _e($.triggeredMilestones),De(),F(r,o,{open:h,context:$,discovered:C}),l>0&&(y=setInterval(()=>{m||Oe()},l)),{get open(){return h&&!m},setOpen:ke,toggleOpen:Ae,getTab:()=>g,setTab:Se,getBiomeSearch:()=>_,setBiomeSearch:Ee,getFieldNoteText:Ce,copyFieldNote:we,sampleNow:Oe,getContext:()=>$,getLiveDiscoveries:()=>[...w],getDiscovered:()=>[...C],resetDiscoveries:je,stop(){if(!m){m=!0,h=!1,_=``,w=[],y!==void 0&&(clearInterval(y),y=void 0),P(Be);for(let e of S)P(()=>r?.removeEventListener?.(e,ze)),P(()=>a?.removeEventListener?.(e,ze));P(()=>a?.removeEventListener?.(`keydown`,Ie,!0)),P(()=>a?.removeEventListener?.(`storage`,Re)),P(()=>a?.removeEventListener?.(s,Le)),P(()=>r?.removeEventListener?.(s,Le)),P(()=>O?.removeEventListener?.(`click`,Me)),P(()=>O?.removeEventListener?.(`cancel`,Ne)),P(()=>O?.removeEventListener?.(`close`,Pe)),P(()=>O?.removeEventListener?.(`keydown`,Fe)),P(()=>{O?.open&&typeof O.close==`function`&&O.close()}),P(()=>O?.remove?.()),P(()=>E?.remove?.()),O=null,E=null,D=null,k=null,A=null,j=null,M=null,N=null,de.clear(),L.clear(),R=null,z=null,B=null,V=null,he=null,H=null,U=null,W=null,G=null,K=null,q=null,J=null,Y=null,X=null,Z=null,Q=null,P(b),b=null}}}}export{L as attachFieldGuide};