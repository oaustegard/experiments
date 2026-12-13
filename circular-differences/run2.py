import random, math
from fractions import Fraction
from check import *
import numpy as np
R=16
# n=9 table (Section 12)
_,res=check_thm1(list(range(1,10)),10)
print("n9 M:",[res[r][0] for r in range(1,11)]); print("n9 N:",[res[r][1] for r in range(1,11)])
print("paper M: 40 78 156 304 608 1184 2368 4608 9216 17922 ; N: 1152 504 72 88 8 30 2 30 2 30")
# constructed lists from checks.txt / Sec 10
for lab,tg in [([496,249,49,1,0],[20]),([576,395,204,69,12,11,0],[6,14]),([15296,12082,8259,4727,2188,903,611,610,0],[8,10,14]),([90,61,60,38,30,1,0],[]),([444,443,347,233,199,147,0],[12])]:
    _,res=check_thm1(lab,22 if len(lab)<=7 else 16)
    Rr=max(res); pc=predicted_counts(lab,Rr)
    print(len(lab),"targets",tg,"brute N:",[res[r][1] for r in range(1,Rr+1)],"formula ok:",all(res[r][1]==pc[r] for r in res))
# Theorem 8: lp uniqueness p=2,3 ; count maximizers of sum|D^r a|^p
def lp_count(lab,p,R):
    A=allperms(lab); out=[]
    for r in range(1,R+1):
        v=(np.abs(Dr(A,r)).astype(object)**p).sum(axis=1) if p!=2 else (Dr(A,r)**2).sum(axis=1)
        M=v.max(); out.append(int((v==M).sum()))
    return out
for n in range(3,10):
    for lab in (list(range(1,n+1)), random.sample(range(100),n)):
        print("Thm8 n",n,"l2 counts",lp_count(lab,2,12),"l3",lp_count(lab,3,8))
