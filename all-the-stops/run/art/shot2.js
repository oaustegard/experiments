const {chromium}=require('playwright'),http=require('http'),fs=require('fs'),p=require('path');const root=p.resolve(__dirname,'../..');
(async()=>{const s=http.createServer((q,r)=>{const f=q.url==='/'?__dirname+'/t2.html':p.join(root,q.url);if(!fs.existsSync(f)){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':f.endsWith('.js')?'text/javascript':'text/html'});r.end(fs.readFileSync(f))}).listen(0);
const b=await chromium.launch(),g=await b.newPage();g.on('pageerror',e=>console.log('ERR',e.stack));g.on('console',m=>m.type()==='error'&&console.log(m.text()));
await g.goto('http://localhost:'+s.address().port+'/');await g.waitForFunction('window.R',null,{timeout:30000}).catch(e=>console.log('timeout'));
const R=await g.evaluate('window.R');if(R){console.log(JSON.stringify(R.T));for(const k in R.out)fs.writeFileSync(__dirname+'/out2/'+k+'.png',Buffer.from(R.out[k].split(',')[1],'base64'))}await b.close();s.close()})()
