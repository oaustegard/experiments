import random, sys
from check import *
random.seed(7)
R=12
fams=[]
for n in range(3,11):
    fams.append(("consec",list(range(1,n+1))))
    fams.append(("rand-distinct",random.sample(range(0,1000),n)))
    fams.append(("rand-ties",[random.randint(0,4) for _ in range(n)]))
    fams.append(("skewed",[i**3 for i in range(n)]))
tot_bad=0; cnt_mismatch=[]
for name,lab in fams:
    n=len(lab)
    bad,res=check_thm1(lab,R)
    tot_bad+=bad
    # star attains max l1?
    star_ok=all(res[r][0]==res[r][2] for r in res)
    line=f"{name:14s} n={n:2d} thm1_violations={bad} star_attains_l1max={star_ok}"
    if len(set(lab))==n:
        pc=predicted_counts(lab,R)
        mism=[(r,res[r][1],pc[r]) for r in res if res[r][1]!=pc[r]]
        line+=f" count_mismatch={mism}"
        if mism: cnt_mismatch.append((name,lab,mism))
    print(line, flush=True)
print("TOTAL thm1 violations",tot_bad,"count mismatches",cnt_mismatch)
