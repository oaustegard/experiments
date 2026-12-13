import itertools, random
from check import star
def turning(seq):
    s=[seq[0]]
    for v in seq[1:]:
        if v==s[-1]: continue
        if len(s)>=2 and (s[-1]-s[-2])*(v-s[-1])>0: s[-1]=v
        else: s.append(v)
    return s
def rainflow_cyclic(a):
    i=a.index(max(a)); seq=a[i:]+a[:i]+[a[i]]   # periodic: start/end at max
    st=[]; ranges=[]
    for p in turning(seq):
        st.append(p)
        while len(st)>=3 and abs(st[-1]-st[-2])>=abs(st[-2]-st[-3]):
            ranges.append(abs(st[-2]-st[-3])); del st[-3:-1]
    return sorted(ranges,reverse=True)
def dmg(a,b): return sum(r**b for r in rainflow_cyclic(a))
if __name__=='__main__':
  random.seed(3)
  for lab in (list(range(1,9)),list(range(1,10)),random.sample(range(1000),9),random.sample(range(1000),8)):
      x=sorted(lab); first=x[0]
      perms=[[first]+list(p) for p in itertools.permutations(x[1:])]
      for b in (3,6):
          D=[dmg(p,b) for p in perms]; M=max(D)
          s=[int(v) for v in star(lab)]
          print(len(lab),"b",b,"star attains max rainflow damage:",dmg(s,b)==M,
                " #orders attaining:",D.count(M),"of",len(perms), " star ranges",rainflow_cyclic(s))
