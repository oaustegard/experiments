import json,os,re
S=os.path.dirname(os.path.abspath(__file__))+'/'
G=json.load(open(S+'hard.json'))
M=[('model','rows counted from header',lambda s:re.sub(r'([BCDE])(\d)',lambda m:m[1]+str(int(m[2])+1),s)),
('model','tax hardcoded',lambda s:s.replace('*B7/100','*0.085')),('model','total typed in',lambda s:s.replace('=SUM(E1:E3)','6421')),
('rota','overnight as 22:00-06:00 (app may accept)',lambda s:s.replace(' to 2027-03-06 06:00','-06:00')),
('rota','no zone',lambda s:s.replace('zone: Europe/Lisbon\n','')),('rota','12-hour clock',lambda s:s.replace('09:15-09:45','9:15 am to 9:45 am')),('rota','no legend',lambda s:s.replace('red: On call\n','')),
('lanes','yes edge left out',lambda s:s.replace('~ Form complete? -> Book interview: yes','')),('lanes','branches not indented',lambda s:s.replace('  - ','- ')),
('venn','bare ampersand',lambda s:s.replace('\\&','&')),('venn','comma in number',lambda s:s.replace('12000','12,000')),
('deck','bullets beside org chart',lambda s:s.replace('> Mina','- Mina')),('deck','notes before chart',lambda s:s.replace('> Mina retires in June\n','').replace('## People\n','## People\n\n> Mina retires in June\n')),('deck','QR left on',lambda s:s.replace('qr: no\n','')),('deck','arrow not line',lambda s:s.replace(' -- ',' -> ')),
('draw','joins counted from 1',lambda s:re.sub(r'k \| (\d) \| (\d)',lambda m:f'k | {int(m[1])+1} | {int(m[2])+1}',s)),('draw','pixel units',lambda s:re.sub(r'([ocd]) \| (\d+) \| (\d+) \| 15 \| 10',lambda m:f'{m[1]} | {int(m[2])*8} | {int(m[3])*8} | 120 | 80',s))]
out=[]
for t,w,f in M:
    g=G['test/'+t]['gold']; d=f(g); print('' if d!=g else 'NO CHANGE '+w,end=''); out.append(dict(id=f'{t}: {w}',split='test',task=t,doc=d))
json.dump(out,open(S+'neg.json','w'))
