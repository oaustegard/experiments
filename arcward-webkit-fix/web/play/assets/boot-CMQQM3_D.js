;(()=>{const G=globalThis;if(G.__awfix)return;G.__awfix=1;let bc=null;try{bc=new BroadcastChannel("awfix")}catch(e){}
const send=o=>{try{bc&&bc.postMessage(o)}catch(e){}};
if(typeof GPUDevice!=="undefined"){const P=GPUDevice.prototype;const sm=P.createShaderModule;
P.createShaderModule=function(d){const m=sm.call(this,d);try{m.getCompilationInfo().then(ci=>{const e=ci.messages.filter(x=>x.type==="error");send({k:"shader",label:d&&d.label,ok:!e.length,err:e.map(x=>"L"+x.lineNum+": "+x.message).join("; ")})},()=>{})}catch(e){}return m};
for(const n of["createComputePipelineAsync","createRenderPipelineAsync"]){const f=P[n];if(f)P[n]=function(d){return f.call(this,d).then(p=>{send({k:"pipe",label:d&&d.label,ok:true});return p},e=>{send({k:"pipe",label:d&&d.label,ok:false,err:String(e&&e.message||e)});throw e})}}
const rd=GPUAdapter.prototype.requestDevice;GPUAdapter.prototype.requestDevice=function(d){return rd.call(this,d).then(dev=>{try{send({k:"device",features:[...dev.features]});dev.addEventListener("uncapturederror",e=>send({k:"uncaptured",msg:String(e.error&&e.error.message).slice(0,600)}));dev.lost.then(i=>send({k:"lost",reason:i.reason,msg:i.message}))}catch(e){}return dev})}}
if(typeof document==="undefined"&&typeof console!=="undefined"){for(const lv of["error","warn"]){const o=console[lv];if(typeof o!=="function")continue;console[lv]=function(...a){send({k:"console",lv,msg:a.map(x=>x instanceof Error?x.name+": "+x.message:typeof x==="string"?x:(()=>{try{return JSON.stringify(x)}catch(e){return String(x)}})()).join(" ").slice(0,1500)});return o.apply(this,a)}}}
})();
import{H as e,W as t,un as n}from"./frame-yield-Ci6ZZjFz.js";import{C as r,F as i,I as a,P as o,b as s,vt as c,xt as l,y as u,yt as d}from"./src-BAAQ4ZW8.js";function f(e=`walk`){return{mode:e,gliding:!1,craftTier:null,caveActive:!1,caveEnclosure:0,weatherActive:!1,weatherPrecipKind:`none`,weatherPrecipRate:0,weatherFrontPhase:`clear`,weatherStormCellDistM:1e5,weatherWindSpeedMps:0,peekAll:!1}}function p(e){return e!==null&&e!==`none`}function m(e){return!e||typeof e!=`object`||Array.isArray(e)?!1:e.mode===`fly`||e.gliding===!0||e.craftTier===`flycycle`||e.craftTier===`ship`}function h(e){return!e||typeof e!=`object`||Array.isArray(e)?!1:e.caveActive===!0&&Number.isFinite(e.caveEnclosure)&&e.caveEnclosure>.25}function g(e){return!e||typeof e!=`object`||Array.isArray(e)||!e.weatherActive||e.weatherFrontPhase===`vacuum`?!1:!!(e.weatherPrecipKind!==`none`&&Number.isFinite(e.weatherPrecipRate)&&e.weatherPrecipRate>.02||e.weatherFrontPhase===`squall`||e.weatherFrontPhase===`approaching`||Number.isFinite(e.weatherStormCellDistM)&&e.weatherStormCellDistM<=25e3||Number.isFinite(e.weatherWindSpeedMps)&&e.weatherWindSpeedMps>=14)}function _(e){if(!e||typeof e!=`object`||Array.isArray(e))return{thermals:!1,"caves-hud":!1,"weather-hud":!1,craft:!1,"flight-deck":!1};if(e.peekAll)return{thermals:!0,"caves-hud":!0,"weather-hud":!0,craft:!0,"flight-deck":!0};let t=p(e.craftTier);return{thermals:m(e),"caves-hud":h(e),"weather-hud":g(e),craft:t,"flight-deck":t}}function v(e){if(!e||typeof e!=`object`)return!1;try{if(e.documentElement?.classList?.contains(`aw-clean`))return!0}catch{}try{if(e.body?.classList?.contains(`aw-clean`))return!0}catch{}if(typeof e.querySelector==`function`)try{if(e.querySelector(`.aw-ui.aw-clean`)!=null||e.querySelector(`.aw-clean`)!=null)return!0}catch{}return!1}function y(t){if(!t)return!1;if(e(t))return!0;if(typeof t.querySelector==`function`)try{return t.querySelector(`[aria-modal="true"]:not([hidden])`)!=null}catch{return!1}return!1}function b(e,n=typeof document<`u`?document:void 0){if(!e||typeof e!=`object`||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||!e.altKey||!e.shiftKey||e.ctrlKey||e.metaKey||e.code!==`KeyK`||v(n)||y(n))return!1;let r;if(typeof e.composedPath==`function`)try{let t=e.composedPath();Array.isArray(t)&&t.length>0&&(r=t[0])}catch{r=void 0}return!(t(r??e.target)||r&&r!==e.target&&t(e.target)||n&&t(n.activeElement))}var x=`aw-contextual-hud-style`,S=`aw-chud-peek-pill`,C={active:`data-chud-active`,peek:`data-chud-peek`,thermals:`data-chud-thermals`,"caves-hud":`data-chud-caves`,"weather-hud":`data-chud-weather`,craft:`data-chud-craft`,"flight-deck":`data-chud-flight-deck`},w=`
html[data-chud-active="true"] [data-panel="thermals"],
html[data-chud-active="true"] [data-panel="caves-hud"],
html[data-chud-active="true"] [data-panel="weather-hud"],
html[data-chud-active="true"] [data-panel="craft"],
html[data-chud-active="true"] .aw-flight-deck {
  transition: opacity 220ms ease, transform 220ms ease, visibility 0s linear 0s;
}
html[data-chud-active="true"][data-chud-thermals="hide"] [data-panel="thermals"]:not([hidden]),
html[data-chud-active="true"][data-chud-caves="hide"] [data-panel="caves-hud"]:not([hidden]),
html[data-chud-active="true"][data-chud-weather="hide"] [data-panel="weather-hud"]:not([hidden]),
html[data-chud-active="true"][data-chud-craft="hide"] [data-panel="craft"]:not([hidden]) {
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  transform: translateY(4px);
  max-height: 0;
  margin-top: 0;
  margin-bottom: 0;
  padding-top: 0;
  padding-bottom: 0;
  border-top-width: 0;
  border-bottom-width: 0;
  overflow: hidden;
  transition: opacity 220ms ease, transform 220ms ease, visibility 0s linear 220ms;
}
html[data-chud-active="true"][data-chud-flight-deck="hide"] .aw-flight-deck:not([hidden]) {
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  transition: opacity 220ms ease, visibility 0s linear 220ms;
}
.aw-chud-peek-pill {
  box-sizing: border-box;
  position: fixed;
  top: 60px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 22;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  max-width: calc(100vw - 24px);
  min-height: 28px;
  padding: 4px 12px;
  border-radius: 999px;
  border: 1px solid rgba(255, 200, 114, 0.58);
  background: rgba(10, 15, 24, 0.92);
  color: #f3f6fb;
  font: 600 12px/1.25 system-ui, -apple-system, "Segoe UI", sans-serif;
  letter-spacing: 0.02em;
  overflow-wrap: anywhere;
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.42);
  backdrop-filter: blur(10px);
  cursor: pointer;
  pointer-events: auto;
}
.aw-chud-peek-pill[hidden] {
  display: none;
}
.aw-chud-peek-pill:focus-visible {
  outline: 2px solid #ffc872;
  outline-offset: 2px;
}
@media (max-width: 600px) {
  .aw-chud-peek-pill {
    min-height: 36px;
    padding: 6px 14px;
  }
}
html.aw-clean .aw-chud-peek-pill,
body.aw-clean .aw-chud-peek-pill,
.aw-ui.aw-clean .aw-chud-peek-pill,
.aw-clean .aw-chud-peek-pill,
body:has(.aw-ui.aw-clean) .aw-chud-peek-pill {
  display: none;
}
@media (prefers-reduced-motion: reduce) {
  html[data-chud-active="true"] [data-panel="thermals"],
  html[data-chud-active="true"] [data-panel="caves-hud"],
  html[data-chud-active="true"] [data-panel="weather-hud"],
  html[data-chud-active="true"] [data-panel="craft"],
  html[data-chud-active="true"] .aw-flight-deck {
    transition: none;
  }
  html[data-chud-active="true"][data-chud-thermals="hide"] [data-panel="thermals"]:not([hidden]),
  html[data-chud-active="true"][data-chud-caves="hide"] [data-panel="caves-hud"]:not([hidden]),
  html[data-chud-active="true"][data-chud-weather="hide"] [data-panel="weather-hud"]:not([hidden]),
  html[data-chud-active="true"][data-chud-craft="hide"] [data-panel="craft"]:not([hidden]) {
    transform: none;
    transition: none;
  }
  html[data-chud-active="true"][data-chud-flight-deck="hide"] .aw-flight-deck:not([hidden]) {
    transition: none;
  }
}
@media (forced-colors: active) {
  .aw-chud-peek-pill {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border-color: ButtonText;
  }
  .aw-chud-peek-pill:focus-visible {
    outline: 2px solid Highlight;
    border-color: Highlight;
  }
}
`,T=new WeakMap;function E(e){if(!e||typeof e.createElement!=`function`)return()=>{};let t=!1;try{let n=T.get(e)??0;if(T.set(e,n+1),t=!0,!(typeof e.getElementById==`function`&&e.getElementById(`aw-contextual-hud-style`))&&e.head&&typeof e.head.appendChild==`function`){let t=e.createElement(`style`);t.id=x,t.textContent=w,e.head.appendChild(t)}}catch{}return()=>{if(t){t=!1;try{let t=Math.max(0,(T.get(e)??1)-1);t===0?(T.delete(e),e.getElementById?.(x)?.remove?.()):T.set(e,t)}catch{}}}}function D(e){if(typeof e==`function`)try{e()}catch{}}function O(e,t,n){e&&typeof e.setAttribute==`function`&&(typeof e.getAttribute!=`function`||e.getAttribute(t)!==n)&&e.setAttribute(t,n)}function k(e,t){e&&typeof e.removeAttribute==`function`&&e.removeAttribute(t)}function A(e,t={}){let p=t&&typeof t==`object`&&!Array.isArray(t)?t:{},m=p.doc??(typeof document<`u`?document:void 0),h=p.win??(typeof window<`u`?window:void 0),g=m?.documentElement,v=!1,y=`walk`;try{let t=e?.readCurrentView?.();(t?.mode===`fly`||t?.mode===`walk`)&&(y=t.mode)}catch{y=`walk`}let x=f(y),w=_(x),T=E(m),A=null;if(m&&typeof m.createElement==`function`&&m.body&&typeof m.body.appendChild==`function`)try{let e=m.createElement(`button`);e.type=`button`,e.className=S,e.hidden=!0,e.setAttribute(`aria-pressed`,`false`),e.setAttribute(`aria-label`,`Exit HUD peek all mode (Alt+Shift+K)`),e.textContent=`HUD Peek · Alt+Shift+K`,m.body.appendChild(e),A=e}catch{A=null}let j=()=>{if(!v&&(w=_(x),O(g,C.active,`true`),O(g,C.peek,x.peekAll?`true`:`false`),O(g,C.thermals,w.thermals?`show`:`hide`),O(g,C[`caves-hud`],w[`caves-hud`]?`show`:`hide`),O(g,C[`weather-hud`],w[`weather-hud`]?`show`:`hide`),O(g,C.craft,w.craft?`show`:`hide`),O(g,C[`flight-deck`],w[`flight-deck`]?`show`:`hide`),A)){let e=!x.peekAll;A.hidden!==e&&(A.hidden=e);let t=x.peekAll?`true`:`false`;(typeof A.getAttribute!=`function`||A.getAttribute(`aria-pressed`)!==t)&&A.setAttribute(`aria-pressed`,t)}},M=e=>{if(v)return;let t={...x,...e};(t.mode!==x.mode||t.gliding!==x.gliding||t.craftTier!==x.craftTier||t.caveActive!==x.caveActive||t.caveEnclosure!==x.caveEnclosure||t.weatherActive!==x.weatherActive||t.weatherPrecipKind!==x.weatherPrecipKind||t.weatherPrecipRate!==x.weatherPrecipRate||t.weatherFrontPhase!==x.weatherFrontPhase||t.weatherStormCellDistM!==x.weatherStormCellDistM||t.weatherWindSpeedMps!==x.weatherWindSpeedMps||t.peekAll!==x.peekAll)&&(x=t,j())},N=e=>{if(v)return!1;let t=e??!x.peekAll;return t!==x.peekAll&&(M({peekAll:t}),D(()=>n.event(`contextual_hud.peek`,{peekAll:t}))),x.peekAll},P=()=>{v||N(!1)};A?.addEventListener(`click`,P);let F=e=>{if(v)return;let t=a(e.detail);t&&M({gliding:t.active&&!!t.gliding})},I=e=>{if(v)return;let t=l(e.detail);t&&M({caveActive:t.active,caveEnclosure:t.active?t.enclosure:0})},L=e=>{if(v)return;let t=r(e.detail);t&&(t.active?M({weatherActive:!0,weatherPrecipKind:t.precipKind,weatherPrecipRate:t.precipRate,weatherFrontPhase:t.frontPhase,weatherStormCellDistM:t.stormCellDistM,weatherWindSpeedMps:t.windSpeedMps}):M({weatherActive:!1,weatherPrecipKind:`none`,weatherPrecipRate:0,weatherFrontPhase:`clear`,weatherStormCellDistM:1e5,weatherWindSpeedMps:0}))},R=e=>{if(v)return;let t=e;b(t,m)&&(t.preventDefault?.(),N())};if(m?.addEventListener(o,F),m?.addEventListener(c,I),m?.addEventListener(u,L),h?.addEventListener(`keydown`,R),m&&typeof m.dispatchEvent==`function`&&typeof CustomEvent==`function`)for(let e of[i,d,s])try{m.dispatchEvent(new CustomEvent(e))}catch{}let z;try{z=e?.sim?.on(`view`,e=>{!v&&e&&typeof e==`object`&&!Array.isArray(e)&&Object.hasOwn(e,`mode`)&&(e.mode===`walk`||e.mode===`fly`)&&M({mode:e.mode})})}catch{z=void 0}let B;try{B=e?.sim?.on(`craft`,e=>{!v&&e&&typeof e==`object`&&!Array.isArray(e)&&Object.hasOwn(e,`tier`)&&(e.tier===`none`||e.tier===`suit`||e.tier===`flycycle`||e.tier===`ship`)&&M({craftTier:e.tier})})}catch{B=void 0}let V;try{V=e?.onRingChange?.(e=>{if(v)return;let t=e?.mode===`fly`||e?.mode===`walk`?e.mode:x.mode;M({mode:t,gliding:!1,caveActive:!1,caveEnclosure:0,weatherActive:!1,weatherPrecipKind:`none`,weatherPrecipRate:0,weatherFrontPhase:`clear`,weatherStormCellDistM:1e5,weatherWindSpeedMps:0})})}catch{V=void 0}return j(),D(()=>n.event(`contextual_hud.attached`,{mode:x.mode})),{getState(){return x},getVisibility(){return w},setPeekAll:N,stop(){if(!v){v=!0,D(z),D(B),D(V),D(()=>m?.removeEventListener(o,F)),D(()=>m?.removeEventListener(c,I)),D(()=>m?.removeEventListener(u,L)),D(()=>h?.removeEventListener(`keydown`,R)),D(()=>A?.removeEventListener(`click`,P)),D(()=>A?.remove()),A=null,T();for(let e of Object.values(C))D(()=>k(g,e))}}}}export{A as attachContextualHud};