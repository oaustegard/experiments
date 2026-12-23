import sys,pathlib
G={'p1':'CARD HRS|Bea | 0630-1430 | D1|Ade | 2200-0600+1 | S9','p2':'CARD QYS|Dot | 0500-1300 | D1|Cal | 1400-2200 | L4','h1':'CARD HRN|Fay | 0715-1515 | S9|Gus | 1200-2000 | D1|Eli | 2100-0500+1 | L4','h2':'CARD HRS|Ivy | 0600-1400 | L4|Hal | 2300-0700+1 | S9'}
f=pathlib.Path(sys.argv[2],'card.txt')
if not f.exists(): print('no card.txt'); sys.exit(1)
got=[l.strip() for l in f.read_text().splitlines() if l.strip()]; import re
want=re.split(r'(?<! )\|(?! )',G[sys.argv[1]])
bad=[f'line {i+1}: wanted {w!r}, got {(got[i] if i<len(got) else None)!r}' for i,w in enumerate(want) if i>=len(got) or got[i]!=w]
print('\n'.join(bad)); sys.exit(bool(bad))
