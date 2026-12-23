// Stand-ins for the app's npm imports (icons, interface wording), so its document code loads without installing anything.
import fs from 'node:fs';
import path from 'node:path';
const J = path.dirname(new URL(import.meta.url).pathname);
const names = {};
for (const f of fs.readdirSync(J + '/src', { recursive: true })) {
  if (!f.endsWith('.ts')) continue;
  const s = fs.readFileSync(J + '/src/' + f, 'utf8');
  for (const m of s.matchAll(/import\s+(?!type)\{([^}]*)\}\s+from\s+'([^.'][^']*)'/g))
    for (let n of m[1].split(',')) {
      n = n.trim();
      if (n && !n.startsWith('type ')) (names[m[2]] ??= new Set()).add(n.split(' as ')[0].trim());
    }
}
const map = {};
let i = 0;
for (const [k, v] of Object.entries(names)) {
  if (k.startsWith('node:')) continue;
  const file = `${J}/stubs-${i++}.mjs`;
  const fluent = {
    FluentResource: 'class FluentResource{constructor(){this.body=[]}}',
    FluentBundle: 'class FluentBundle{addResource(){return []} hasMessage(){return false} getMessage(){return undefined} formatPattern(p){return String(p)}}',
  };
  fs.writeFileSync(file, [...v].map((n) => (fluent[n] ? `export ${fluent[n]};` : n==='strToU8'?'export const strToU8=(s)=>new TextEncoder().encode(s);':`export const ${n}=function(){return []};`)).join('\n'));
  map[k] = 'file://' + file;
}
fs.writeFileSync(J + '/hooks.mjs', `const M=${JSON.stringify(map)};
export async function resolve(s,c,n){
  if(M[s]) return {url:M[s],shortCircuit:true};
  if(/\\.(css|ftl|svg)(\\?.*)?$/.test(s)||/\\?(raw|url|worker)/.test(s)) return {url:'data:text/javascript,export default ""',shortCircuit:true};
  return n(s,c);
}`);
fs.writeFileSync(J + '/reg.mjs', "import {register} from 'node:module'; register('./hooks.mjs', import.meta.url);");
console.log(Object.keys(map).join(' '));
