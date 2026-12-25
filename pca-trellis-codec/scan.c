// Search straight from the packed trellis codes, one thread: per query a table of axes * 2^L floats, then one look-up per axis.
#include <stdint.h>
void scan(const uint8_t*code,long n,int stride,int d,const int*K,const float*T,int L,float*out){
  const unsigned S=1u<<L;
  for(long v=0;v<n;v++){ const uint8_t*p=code+v*stride; uint64_t buf=0; int have=0; unsigned s=0; float a=0;
    for(int i=0;i<d;i++){ int k=K[i]; while(have<k){ buf=buf<<8|*p++; have+=8; } have-=k; s=((s<<k)|((unsigned)(buf>>have)&((1u<<k)-1)))&(S-1); a+=T[(long)i*S+s]; }
    out[v]=a; }
}
#ifndef NO512
// The same, 16 vectors in step with AVX-512. Codes must be laid out as code[axis-major bits] so all 16 lanes read the same bit offset.
#include <immintrin.h>
void scan16(const uint8_t*code,long n,int stride,int d,const int*K,const float*T,int L,float*out){
  const int S=1<<L; const __m512i mS=_mm512_set1_epi32(S-1);
  int off[16]; for(int j=0;j<16;j++) off[j]=j*stride; const __m512i vo=_mm512_loadu_si512(off);
  const __m512i bs=_mm512_set_epi8(12,13,14,15,8,9,10,11,4,5,6,7,0,1,2,3,12,13,14,15,8,9,10,11,4,5,6,7,0,1,2,3,12,13,14,15,8,9,10,11,4,5,6,7,0,1,2,3,12,13,14,15,8,9,10,11,4,5,6,7,0,1,2,3);
  for(long v=0;v+16<=n;v+=16){ const uint8_t*b=code+v*stride; __m512i s=_mm512_setzero_si512(), w=s; __m512 a=_mm512_setzero_ps(); int bit=0, base=-32;
    for(int i=0;i<d;i++){ int k=K[i];
      if(k){ if(bit+k>base+32){ int byte=bit>>3; base=byte*8; w=_mm512_shuffle_epi8(_mm512_i32gather_epi32(_mm512_add_epi32(vo,_mm512_set1_epi32(byte)),b,1),bs); }
        __m512i x=_mm512_and_si512(_mm512_srl_epi32(w,_mm_cvtsi32_si128(32-k-(bit-base))),_mm512_set1_epi32((1<<k)-1));
        s=_mm512_and_si512(_mm512_or_si512(_mm512_sll_epi32(s,_mm_cvtsi32_si128(k)),x),mS); bit+=k; }
      a=_mm512_add_ps(a,_mm512_i32gather_ps(s,T+(long)i*S,4)); }
    _mm512_storeu_ps(out+v,a); }
}
#endif
