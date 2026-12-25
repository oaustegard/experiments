// Trellis-coded quantizer with a different number of new bits per direction.
// State = last L bits of the stream. Direction i shifts in K[i] bits (0 allowed) and decodes to val[i*S+state].
// K[i] is at most 8 (back-pointers are bytes) and at most L.
// Encoder: Viterbi, the exact minimum of sum (x[i]-val)^2 from start state 0. Needs AVX-512.
// The new bits of each step are written most significant first into one bit stream per vector.
#include <immintrin.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <omp.h>
void tcq(const float*Y,long n,int d,int stride,const int*K,const float*val,int L,float*Z,uint8_t*code,int bytes,int threads){
  const int S=1<<L;
  #pragma omp parallel num_threads(threads)
  { float*c=aligned_alloc(64,4*S+64),*nc=aligned_alloc(64,4*S+64),*M=aligned_alloc(64,4*S+128); uint8_t*bp=aligned_alloc(64,(size_t)d*S);
    #pragma omp for schedule(dynamic,64)
    for(long v=0;v<n;v++){ const float*x=Y+v*stride;
      for(int s=0;s<S;s++)c[s]=1e30f; c[0]=0;
      for(int i=0;i<d;i++){ int k=K[i]; const float*vi=val+(size_t)i*S; __m512 X=_mm512_set1_ps(x[i]);
        if(k==0){ for(int s=0;s<S;s+=16){__m512 e=_mm512_sub_ps(X,_mm512_loadu_ps(vi+s)); _mm512_store_ps(c+s,_mm512_fmadd_ps(e,e,_mm512_load_ps(c+s)));} continue; }
        int U=S>>k,T=1<<k; uint8_t*b=bp+(size_t)i*S;
        if(U>=16){ for(int u=0;u<U;u+=16){ __m512 m=_mm512_load_ps(c+u); __m512i idx=_mm512_setzero_si512();
            for(int t=1;t<T;t++){ __m512 y=_mm512_load_ps(c+t*U+u); __mmask16 q=_mm512_cmp_ps_mask(y,m,_CMP_LT_OQ); m=_mm512_mask_mov_ps(m,q,y); idx=_mm512_mask_mov_epi32(idx,q,_mm512_set1_epi32(t)); }
            _mm512_storeu_ps(M+u,m); _mm_storeu_si128((void*)(b+u),_mm512_cvtepi32_epi8(idx)); } }
        else for(int u=0;u<U;u++){ float m=c[u]; int j=0; for(int t=1;t<T;t++) if(c[t*U+u]<m){m=c[t*U+u]; j=t;} M[u]=m; b[u]=j; }
        int ix[16]; for(int j=0;j<16;j++)ix[j]=k<4?j>>k:0; __m512i I=_mm512_loadu_si512(ix);
        for(int s=0;s<S;s+=16){ __m512 m=_mm512_permutexvar_ps(I,_mm512_loadu_ps(M+(s>>k))); __m512 e=_mm512_sub_ps(X,_mm512_loadu_ps(vi+s)); _mm512_store_ps(nc+s,_mm512_fmadd_ps(e,e,m)); }
        float*q=c;c=nc;nc=q; }
      int s=0; for(int j=1;j<S;j++) if(c[j]<c[s]) s=j;
      uint8_t*o=code+v*bytes; memset(o,0,bytes); long pos=0; for(int i=0;i<d;i++)pos+=K[i];
      for(int i=d-1;i>=0;i--){ if(Z)Z[v*stride+i]=val[(size_t)i*S+s]; int k=K[i]; pos-=k;
        for(int j=0;j<k;j++) if((s>>(k-1-j))&1) o[(pos+j)>>3]|=128>>((pos+j)&7);
        if(k){int u=s>>k; s=u|((int)bp[(size_t)i*S+u]<<(L-k));} }
    }
    free(c);free(nc);free(M);free(bp); }
}

// Decoder: replay the shift register. out gets one float per direction.
void untcq(const uint8_t*code,long n,int bytes,int d,const int*K,const float*val,int L,float*out,int threads){
  const unsigned S=1u<<L;
  #pragma omp parallel for num_threads(threads) schedule(static)
  for(long v=0;v<n;v++){ const uint8_t*p=code+v*bytes; uint64_t buf=0; int have=0; unsigned s=0; float*o=out+v*d;
    for(int i=0;i<d;i++){ int k=K[i]; while(have<k){ buf=buf<<8|*p++; have+=8; } have-=k; s=((s<<k)|((unsigned)(buf>>have)&((1u<<k)-1)))&(S-1); o[i]=val[(size_t)i*S+s]; } }
}
