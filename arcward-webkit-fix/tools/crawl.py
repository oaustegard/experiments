import re, sys, os, subprocess, urllib.parse
BASE="https://arcward.app"
out=sys.argv[1]
seen=set(); queue=["/","/manifest.webmanifest","/icon.svg","/sw.js","/service-worker.js","/robots.txt","/build.json","/version.json"]
pat=re.compile(r'''["'`(]((?:\.{1,2}/|/)[A-Za-z0-9_\-./]+\.(?:js|mjs|css|wasm|json|wgsl|svg|png|webp|jpg|glb|gltf|bin|ktx2|woff2?|ogg|mp3|wav|webmanifest|html|txt|dat|map))["'`)]''')
pat2=re.compile(r'''["'`](assets/[A-Za-z0-9_\-./]+\.[a-z0-9]+)["'`]''')
while queue:
    p=queue.pop(0)
    if p in seen: continue
    seen.add(p)
    local=os.path.join(out, "index.html" if p=="/" else p.lstrip("/"))
    os.makedirs(os.path.dirname(local), exist_ok=True)
    r=subprocess.run(["curl","-sSL","-o",local,"-w","%{http_code} %{content_type}",BASE+p],capture_output=True,text=True)
    code,ct=(r.stdout.split(" ",1)+[""])[:2]
    if code!="200" or ("text/html" in ct and p!="/" and not p.endswith(".html")):
        os.remove(local) if os.path.exists(local) else None
        print("MISS",code,p); continue
    print("OK",code,p,os.path.getsize(local))
    if any(p.endswith(e) for e in (".js",".mjs",".css",".html",".json",".webmanifest")) or p=="/":
        txt=open(local,errors="ignore").read()
        d=os.path.dirname(p) if p!="/" else "/"
        for m in pat.findall(txt)+["/"+x for x in pat2.findall(txt)]:
            u=urllib.parse.urljoin(BASE+(p if p!="/" else "/"), m)
            u=urllib.parse.urlparse(u).path
            if u not in seen: queue.append(u)
