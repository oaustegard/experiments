// wgsl-compat.js: rewrite one WGSL construct that WebKit's WebGPU rejects and Chromium accepts.
//
// Bevy 0.20's PBR shaders bind texture and sampler globals to local constants:
//     let texture = pbr_bindings::base_color_texture;
//     let sampler_ = pbr_bindings::base_color_sampler;
//     ... textureSampleBias(texture, sampler_, uv, bias) ...
// WebKit (Safari, and every browser on iOS) fails the module with
// "'texture_2d<f32>' cannot be used as the type of a 'let'". This wraps createShaderModule,
// deletes each such `let` (leaving the line blank so line numbers hold) and puts the global's
// name in place of the local for the rest of that block. The result means the same thing.
// Load it after gpu-diag.js, so the diagnostics see and report on the rewritten source.
(function () {
  "use strict";
  if (typeof GPUDevice === "undefined" || !GPUDevice.prototype.createShaderModule) return;
  if (new URLSearchParams(location.search).has("nocompat")) return;   // to see the unmodified shaders
  const say = (msg, attrs) => (window.relay && window.relay.log ? window.relay.log(msg, attrs) : console.info(msg, attrs));

  function rewrite(code) {
    const handles = new Set();
    for (const m of code.matchAll(/\bvar\s+(\w+)\s*:\s*(?:texture_\w+|sampler(?:_comparison)?)\b/g)) handles.add(m[1]);
    if (!handles.size) return { code, n: 0 };
    const letRe = /^(\s*)let\s+(\w+)\s*(?::[^=]+)?=\s*(\w+)\s*;\s*(\/\/.*)?$/;
    const declRe = /\b(?:let|var|const)\s+(\w+)/g;
    const scopes = [new Map()];
    const lookup = (name) => {
      for (let i = scopes.length - 1; i >= 0; i--) if (scopes[i].has(name)) return scopes[i].get(name);
      return undefined;
    };
    let n = 0;
    const out = code.split("\n").map((line) => {
      const bare = line.replace(/\/\/.*$/, "");
      const m = bare.match(letRe);
      if (m) {
        const target = handles.has(m[3]) ? m[3] : lookup(m[3]);
        if (target) { scopes[scopes.length - 1].set(m[2], target); n++; return ""; }
      }
      // Substitute known aliases, then note any new declaration that shadows one.
      // Skip a name being declared (after let/var/const) and a struct field (after a dot).
      const text = line.replace(/(?<!\b(?:let|var|const)\s+)(?<!\.\s*)\b[A-Za-z_]\w*\b/g, (id) => lookup(id) || id);
      for (const d of bare.matchAll(declRe)) if (lookup(d[1])) scopes[scopes.length - 1].set(d[1], null);
      for (const ch of bare) {
        if (ch === "{") scopes.push(new Map());
        else if (ch === "}" && scopes.length > 1) scopes.pop();
      }
      return text;
    });
    return { code: out.join("\n"), n };
  }

  const inner = GPUDevice.prototype.createShaderModule;
  let total = 0, modules = 0;
  GPUDevice.prototype.createShaderModule = function (desc) {
    if (desc && typeof desc.code === "string") {
      const r = rewrite(desc.code);
      if (r.n) {
        total += r.n; modules++;
        if (modules <= 3) say("wgsl-compat rewrote handle lets", { module: desc.label || "", lets: r.n, totalLets: total });
        desc = Object.assign({}, desc, { code: r.code });
      }
    }
    return inner.call(this, desc);
  };
  window.__wgslCompatRewrite = rewrite;
})();
