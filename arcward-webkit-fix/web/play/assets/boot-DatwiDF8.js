;(()=>{const G=globalThis;if(G.__awfix)return;G.__awfix=1;let bc=null;try{bc=new BroadcastChannel("awfix")}catch(e){}
const send=o=>{try{bc&&bc.postMessage(o)}catch(e){}};
if(typeof GPUDevice!=="undefined"){const P=GPUDevice.prototype;const sm=P.createShaderModule;
P.createShaderModule=function(d){const m=sm.call(this,d);try{m.getCompilationInfo().then(ci=>{const e=ci.messages.filter(x=>x.type==="error");send({k:"shader",label:d&&d.label,ok:!e.length,err:e.map(x=>"L"+x.lineNum+": "+x.message).join("; ")})},()=>{})}catch(e){}return m};
for(const n of["createComputePipelineAsync","createRenderPipelineAsync"]){const f=P[n];if(f)P[n]=function(d){return f.call(this,d).then(p=>{send({k:"pipe",label:d&&d.label,ok:true});return p},e=>{send({k:"pipe",label:d&&d.label,ok:false,err:String(e&&e.message||e)});throw e})}}
const rd=GPUAdapter.prototype.requestDevice;GPUAdapter.prototype.requestDevice=function(d){return rd.call(this,d).then(dev=>{try{send({k:"device",features:[...dev.features]});dev.addEventListener("uncapturederror",e=>send({k:"uncaptured",msg:String(e.error&&e.error.message).slice(0,600)}));dev.lost.then(i=>send({k:"lost",reason:i.reason,msg:i.message}))}catch(e){}return dev})}}
if(typeof document==="undefined"&&typeof console!=="undefined"){for(const lv of["error","warn"]){const o=console[lv];if(typeof o!=="function")continue;console[lv]=function(...a){send({k:"console",lv,msg:a.map(x=>x instanceof Error?x.name+": "+x.message:typeof x==="string"?x:(()=>{try{return JSON.stringify(x)}catch(e){return String(x)}})()).join(" ").slice(0,1500)});return o.apply(this,a)}}}
})();
import{H as e,Kn as t,Nt as n,W as r,qn as i,st as a,un as o,x as s,zt as c}from"./frame-yield-Ci6ZZjFz.js";function l(e){let t=!1,n=n=>{if(!t&&e)try{e.postMessage(n)}catch{t=!0}};return{send(e,t,r,i){n({type:`setSlipstream`,ringKey:e,nodes:t,craft:r,active:i?.active??!0,...i?.reducedMotion===void 0?{}:{reducedMotion:i.reducedMotion}})},setReducedMotion(e){n({type:`setReducedMotion`,reducedMotion:e})},clear(e){n({type:`clear`,...e?{ringKey:e}:{}})},close(){if(!t){t=!0;try{e?.close()}catch{}}}}}var u=1.5;function d(e){return e===0?0:e}function f(e,n){if(!e||typeof e!=`object`||Array.isArray(e)||!Number.isFinite(n)||n<=0)return 0;let r=Number.isFinite(e.ts0)?Math.trunc(e.ts0):0,i=Number.isFinite(e.s)?e.s:0,a=n/64,o=Number.isInteger(a)?t(r,a)*64:t(r,n)*64,s=Number.isFinite(o)?t(o,n):0,c=s+(Number.isFinite(i)?t(i,n):0);return d(t(Number.isFinite(c)?c:s,n))}function p(e,r,a){if(!e||typeof e!=`object`||Array.isArray(e)||!r||typeof r!=`object`||Array.isArray(r)||!a||typeof a!=`object`||Array.isArray(a)||!a.mounted||!Number.isFinite(e.circumferenceM)||e.circumferenceM<=0||!Number.isFinite(e.widthM)||e.widthM<=0||!Number.isFinite(r.ts0)||!Number.isFinite(r.s)||!Number.isFinite(r.u)||!Number.isFinite(r.h))return{craft:{tier:`none`,speedMps:0,boostActive:!1},nodes:[],machActive:!1,speedMps:0};let o=a.tier===`suit`||a.tier===`flycycle`||a.tier===`ship`?a.tier:`none`,s=Number.isFinite(a.velS)?a.velS:0,l=Number.isFinite(a.velU)?a.velU:0,p=Number.isFinite(a.velH)?a.velH:0,m=Number.isFinite(a.speedMps)?a.speedMps:n(s,n(l,p)),h=d(c(m,0,12e3)),g=!!a.boostActive;if(o===`none`||h<1.5||(Number.isFinite(e.atmosphere?.density)?e.atmosphere.density:0)<=.005&&!g)return{craft:{tier:o,speedMps:h,boostActive:!1},nodes:[],machActive:!1,speedMps:h};let _=e.circumferenceM,v=e.widthM*.5,y=f(r,_),b=c(r.u,-v,v),x=n(s,n(l,p)),S=x>.1?1/x:1,C=x>.1?s*S:1,w=x>.1?l*S:0,T=x>.1?p*S:0,E=d(c(Number.isFinite(a.rollRad)?a.rollRad:0,-1.3,1.3)),D=o===`ship`?9.5:o===`flycycle`?4.2:1.4,O=c(18+h*.16,18,120),k=d(c((h-u)/140+(g?.55:.25),.2,1.35)),A=g?d(c(.6+h/400,.6,1.35)):0,j=[],M=[12,48,96,154];for(let e=0;e<M.length;e++){let n=M[e]??12,a=t(y-C*n,_),o=c(b-w*n,-v,v),s=d(c(r.h-T*n,-200,12e4)),l=1-e*.18;j.push({pos:i(a,_,o,s),velS:d(C*h),velU:d(w*h),velH:d(T*h),rollRad:E,widthM:D,lengthM:O*l,intensity:d(c(k*l,.1,1.4)),boostFactor:e<=1?A:0})}return{craft:{tier:o,speedMps:h,boostActive:g},nodes:j,machActive:g&&h>=45,speedMps:h}}var m=`aw-craft-slipstream-styles`,h=new WeakMap,g=`
.aw-cs-hud {
  position: fixed;
  top: 60px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 9;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  max-width: calc(100dvw - 20px);
  box-sizing: border-box;
  padding: 5px 12px;
  border-radius: 999px;
  border: 1px solid rgba(90, 224, 255, 0.40);
  background: rgba(10, 16, 26, 0.84);
  color: #e8f8ff;
  font: 500 12px/1.35 system-ui, -apple-system, sans-serif;
  pointer-events: auto;
  transition: opacity 160ms ease;
}
.aw-cs-hud[data-mach="true"] {
  border-color: rgba(255, 200, 84, 0.82);
}
.aw-cs-btn {
  appearance: none;
  border: 1px solid rgba(255, 255, 255, 0.28);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  color: inherit;
  font: inherit;
  padding: 2px 8px;
  cursor: pointer;
}
.aw-cs-btn:focus-visible {
  outline: 2px solid #5ae0ff;
  outline-offset: 2px;
}
html.aw-clean .aw-cs-hud,
body.aw-clean .aw-cs-hud,
.aw-clean .aw-cs-hud,
.aw-ui.aw-clean .aw-cs-hud,
body:has(.aw-ui.aw-clean) .aw-cs-hud {
  display: none;
}
@media (max-width: 680px) {
  .aw-cs-hud {
    max-width: calc(100dvw - 16px);
    padding: 4px 10px;
  }
  .aw-cs-btn {
    min-height: 36px;
    padding: 4px 10px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .aw-cs-hud {
    transition: none;
  }
}
@media (forced-colors: active) {
  .aw-cs-hud {
    forced-color-adjust: auto;
    border: 2px solid CanvasText;
    background: Canvas;
    color: CanvasText;
  }
  .aw-cs-btn {
    border: 1px solid ButtonText;
    background: ButtonFace;
    color: ButtonText;
  }
  .aw-cs-btn:focus-visible {
    outline: 2px solid Highlight;
  }
}
`;function _(e){let t=e.getElementById(m);t||(t=e.createElement(`style`),t.id=m,t.textContent=g,(e.head??e.documentElement)?.appendChild(t)),h.set(e,(h.get(e)??0)+1);let n=!1;return()=>{if(n)return;n=!0;let t=Math.max(0,(h.get(e)??1)-1);if(t===0){h.delete(e);try{e.getElementById(m)?.remove()}catch{}}else h.set(e,t)}}function v(e){try{if(e.documentElement?.classList?.contains(`aw-clean`))return!0}catch{}try{if(e.body?.classList?.contains(`aw-clean`))return!0}catch{}if(typeof e.querySelector!=`function`)return!1;try{return e.querySelector(`.aw-ui.aw-clean`)!=null||e.querySelector(`.aw-clean`)!=null}catch{return!1}}function y(t,n){if(!t||!n||t.isComposing||t.keyCode===229||t.defaultPrevented||t.repeat||t.code!==`KeyS`||!t.altKey||!t.shiftKey||t.ctrlKey||t.metaKey||v(n))return!0;try{if(e(n))return!0}catch{}if(typeof n.querySelector==`function`)try{if(n.querySelector(`[aria-modal="true"]:not([hidden])`)!=null)return!0}catch{}if(typeof t.composedPath==`function`)try{let e=t.composedPath();if(Array.isArray(e)){for(let t of e)if(r(t))return!0}}catch{}return!!(r(t.target)||r(n.activeElement))}function b(e,t={}){let n=t&&typeof t==`object`&&!Array.isArray(t)?t:{},r=n.doc??globalThis.document,i=n.win??globalThis.window,c=n.renderSender??(n.renderPort?l(n.renderPort):null);if(!r||typeof r.createElement!=`function`)return{get visible(){return!1},setVisible(){},toggleVisible(){},refreshNow(){},stop(){try{c?.close()}catch{}}};let u=!1,d=!0,f=!1,m=null,h=``,g=!1,v=-1e3,b=null,x,S=null,C=()=>{try{return!!r?.hidden}catch{return!1}},w=_(r),T=r.createElement(`div`);T.className=`aw-cs-hud`,T.setAttribute(`data-panel`,`craft-slipstream`);let E=r.createElement(`span`);E.setAttribute(`role`,`status`),E.setAttribute(`aria-live`,`polite`);let D=r.createElement(`button`);D.type=`button`,D.className=`aw-cs-btn`,D.setAttribute(`aria-pressed`,`true`),D.textContent=`Slipstream ON (Alt+Shift+S)`,T.appendChild(E),T.appendChild(D),r.body?.appendChild(T);let O=(e,t)=>{E.textContent!==e&&(E.textContent=e);let n=t?`true`:`false`;T.dataset.mach!==n&&(T.dataset.mach=n);let r=d?`true`:`false`;D.getAttribute(`aria-pressed`)!==r&&D.setAttribute(`aria-pressed`,r);let i=d?`Slipstream ON (Alt+Shift+S)`:`Slipstream OFF (Alt+Shift+S)`;D.textContent!==i&&(D.textContent=i)},k=()=>{if(u||!m||!h)return;let t=e.readCurrentView?.()?.pos??{ts0:0,s:0,u:0,h:45},n=s(e),r=p(m,t,n);c?.send(h,d?r.nodes:[],r.craft,{active:d,reducedMotion:f}),r.machActive!==g&&(g=r.machActive,o.event(`render.craft_slipstream.mach`,{mach:r.machActive,tier:r.craft.tier,speedMps:Math.round(r.speedMps)})),d?r.nodes.length===0?O(`Slipstream · idle`,!1):r.machActive?O(`Mach Shock · ${r.craft.tier.toUpperCase()} · ${Math.round(r.speedMps)} m/s`,!0):O(`Slipstream · ${r.craft.tier.toUpperCase()} · ${Math.round(r.speedMps)} m/s`,!1):O(`Slipstream hidden`,!1)},A=e=>{u||(m=e,h=a(e),g=!1,v=-1e3,k())},j=()=>{let e=b;if(b=null,e!==null&&typeof i?.cancelAnimationFrame==`function`)try{i.cancelAnimationFrame(e)}catch{}},M=e=>{if(u)return;let t=!!e;if(d!==t){d=t;try{o.event(`render.craft_slipstream.toggle`,{visible:d})}catch{}k(),d&&!C()?z():j()}},N=()=>{u||M(!d)},P=new Set([`Space`,`Enter`,`KeyW`,`KeyA`,`KeyS`,`KeyD`,`ArrowUp`,`ArrowDown`,`ArrowLeft`,`ArrowRight`]),F=e=>{u||(!e.target||typeof T.contains!=`function`||T.contains(e.target))&&(y(e,r)?P.has(e.code)&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&e.stopPropagation():(e.stopPropagation(),e.preventDefault(),N()))};T.addEventListener(`keydown`,F),D.addEventListener(`click`,N);let I=e=>{u||y(e,r)||(e.preventDefault(),N())};if(i?.addEventListener(`keydown`,I),typeof i?.matchMedia==`function`)try{S=i.matchMedia(`(prefers-reduced-motion: reduce)`),f=!!S.matches}catch{S=null}let L=e=>{u||(f=!!e.matches,c?.setReducedMotion(f))};S?.addEventListener?.(`change`,L);let R=e=>{if(b=null,u||!d||C())return;let t=Number.isFinite(e)?e:0;m&&t-v>=100&&(v=t,k()),z()},z=()=>{if(!(u||!d||C()||b!==null)&&typeof i?.requestAnimationFrame==`function`)try{b=i.requestAnimationFrame(R)}catch{b=null}},B=()=>{u||(C()?j():d&&(v=-1e3,k(),z()))};try{r.addEventListener?.(`visibilitychange`,B)}catch{}e?.spec?A(e.spec):O(`Slipstream ready...`,!1);try{x=e?.onRingChange?.(e=>{!u&&e?.spec&&A(e.spec)})}catch{x=void 0}return z(),{get visible(){return d},setVisible:M,toggleVisible:N,refreshNow(){u||k()},stop(){if(!u){u=!0,j();for(let e of[()=>x?.(),()=>i?.removeEventListener(`keydown`,I),()=>r.removeEventListener?.(`visibilitychange`,B),()=>T.removeEventListener(`keydown`,F),()=>S?.removeEventListener?.(`change`,L),()=>D.removeEventListener(`click`,N),()=>c?.clear(h||void 0),()=>c?.close(),()=>T.remove(),()=>w()])try{e()}catch{}}}}}export{b as attachCraftSlipstream};