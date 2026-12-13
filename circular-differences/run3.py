import random, math, itertools
from fractions import Fraction
import numpy as np
from mpmath import mp, mpf, cos, sin, pi
from check import *
mp.dps=80
# Curvature table, Thm 7, Prop 6
for n in range(3,11):
    A=allperms(list(range(1,n+1))); K=np.abs(Dr(A,2)).sum(axis=1)
    mx,mn=K.max(),K.min(); m=n//2
    if n%2==0: pmx,pcnt=n*n,math.factorial(m-1)*math.factorial(m)
    else: pmx,pcnt=n*n-3,2*(2*m-1)*math.factorial(m-1)**2
    pmin=6 if n==3 else 8; pmincnt=4 if n==4 else 2
    minrows=A[K==mn]
    print(f"n={n} maxK={mx}/{pmx} cnt={(K==mx).sum()}/{pcnt} minK={mn}/{pmin} cnt={(K==mn).sum()}/{pmincnt}", "min tours:",[list(r) for r in minrows][:2])
# Prop 6 random distinct labels: max K formula
for _ in range(200):
    n=random.choice([5,7,9]); lab=random.sample(range(1000),n); x=sorted(lab,reverse=True); m=(n-1)//2
    B=sum(x[i]-x[n-1-i] for i in range(m)); d=min(x[m-1]-x[m],x[m]-x[m+1])
    K=np.abs(Dr(allperms(lab),2)).sum(axis=1)
    assert K.max()==4*B-2*d,(lab,K.max(),4*B-2*d)
print("Prop6 odd formula ok on 200 random lists")
# Cor 5, first correction, Thm 10 via H iteration
def Mr_H(n,r):
    s=profile(list(range(1,n+1))); H=Hmat(n); q=r//2
    for _ in range(q): s=H.dot(s)
    if n%2==0: v=2*s[n//2-1]
    else:
        m=(n-1)//2; v= 2*max(s[m-1],s[m]) if r%2==0 else 2*(s[m-1]+s[m])
    return Fraction(int(v),n) if n%2 else None
bad=[]
for n in range(3,32,2):
    m=(n-1)//2
    for r in range(1,101):
        v=Mr_H(n,r); q,e=divmod(r,2)
        if r//2<=m:
            c=Fraction(2)**(r-2)*(n*n-1-2*(r//2))
            if c!=v: bad.append(("cor5",n,r))
        if r%2==0 and q==m+1:
            c=Fraction(2)**(r-2)*(n*n-1-2*q)
            if v-c!=2: bad.append(("corr",n,r,v-c))
        # Thm 10
        S=mpf(0)
        for j in range(1,n,2):
            th=j*pi/(2*n); S+=(-1)**((j-1)//2)*cos(th)**2/sin(th)**3*(4*cos(th)**2)**q
        S*=mpf(2)**e/n
        if abs(S-mpf(v.numerator)/v.denominator)>mpf(10)**-20*max(1,abs(S)): bad.append(("thm10",n,r,float(S),v))
from fractions import Fraction
print("Cor5/first-correction/Thm10 bad:",bad[:5],len(bad))
