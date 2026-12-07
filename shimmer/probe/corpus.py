"""Probe corpus: muninn site html + local markdown. Emits docs = [{id, title, sections:[(heading_path, text)]}]"""
import json
import os
import re

from bs4 import BeautifulSoup

ROOT='/home/user/muninn.austegard.com'
docs=[]
def html_doc(path, did):
    soup=BeautifulSoup(open(path,encoding='utf8',errors='ignore').read(),'lxml')
    for t in soup(['script','style','nav','footer','header','svg','noscript','template']): t.decompose()
    title=(soup.title.string if soup.title and soup.title.string else did).strip()
    title=re.sub(r'\s*[|—–-]\s*Muninn.*$','',title)
    main=soup.find('article') or soup.find('main') or soup.body
    if main is None: return None
    secs=[]; hp=[]; buf=[]
    def flush():
        txt=' '.join(buf).strip()
        if txt: secs.append((' > '.join(hp), txt))
        buf.clear()
    for el in main.find_all(['h1','h2','h3','p','li','pre','blockquote','td','th','figcaption']):
        if el.name in('h1','h2','h3'):
            flush(); lvl=int(el.name[1]); h=el.get_text(' ',strip=True)
            if lvl==1: hp[:]=[]
            elif lvl==2: hp[:]=[h]
            else: hp[:]=hp[:1]+[h]
        else:
            if el.find_parent(['li','blockquote','td','th']) and el.name in('p',): continue
            t=el.get_text(' ',strip=True)
            if t: buf.append(t)
    flush()
    return {'id':did,'title':title,'sections':secs}
for sub in ['blog','perch','scratch','references']:
    for dp,dn,fn in os.walk(os.path.join(ROOT,sub)):
        for f in fn:
            if f.endswith('.html') and not f.startswith('_'):
                p=os.path.join(dp,f); did=os.path.relpath(p,ROOT)[:-5]
                d=html_doc(p,did)
                if d and d['sections']: docs.append(d)
def md_doc(path, did):
    txt=open(path,encoding='utf8',errors='ignore').read()
    title=did; secs=[]; hp=[]; buf=[]
    def flush():
        t=' '.join(buf).strip()
        if t: secs.append((' > '.join(hp),t))
        buf.clear()
    incode=False
    for line in txt.split('\n'):
        if line.startswith('```'): incode=not incode; continue
        m=None if incode else re.match(r'^(#{1,3})\s+(.*)',line)
        if m:
            flush(); lvl=len(m.group(1)); h=m.group(2).strip()
            if lvl==1:
                if title==did: title=h
                hp[:]=[]
            elif lvl==2: hp[:]=[h]
            else: hp[:]=hp[:1]+[h]
        elif line.strip(): buf.append(line.strip())
    flush()
    return {'id':did,'title':title,'sections':secs}
for root in ['/home/user/experiments','/home/user/oaustegard.github.io','/home/user/claude-workspace/docs']:
    for dp,dn,fn in os.walk(root):
        dn[:]=[d for d in dn if d not in('.git','node_modules','data','results','cache')]
        for f in fn:
            if f.endswith('.md'):
                p=os.path.join(dp,f); d=md_doc(p, os.path.relpath(p,'/home/user'))
                if d['sections']: docs.append(d)
json.dump(docs,open('docs.json','w'))
print(len(docs), sum(len(d['sections']) for d in docs), sum(len(t) for d in docs for _,t in d['sections']))
import collections; print(collections.Counter(d['id'].split('/')[0] for d in docs))
