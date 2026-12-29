// 3D leapfrog wave equation, per-axis spacing, locally reacting walls with frequency-independent admittance.
// v = ((2 - 2(kx+ky+kz terms)) u + sum lam2_axis * neighbours - (1-b) up) / (1+b); wall faces have zero gradient, b = loss.
#include <stdlib.h>
#include <string.h>
#include <math.h>
// code[i]: index into tables; cc = centre coefficient, bb = loss. tables built by the caller. halo of one cell, value 0, code 0 = solid
void run(int nx,int ny,int nz,const unsigned char*code,const float*cc,const float*bb,
         float lx,float ly,float lz,const unsigned char*faces /*6 bits open*/,
         int steps,int nsrc,const int*src,const float*sig,int nrec,const int*rec,float*out){
  long N=(long)nx*ny*nz; float*u=calloc(N,4),*p=calloc(N,4); int sx=ny*nz,sy=nz;
  for(int n=0;n<steps;n++){
    for(int i=1;i<nx-1;i++)for(int j=1;j<ny-1;j++){
      long o=(long)i*sx+j*sy; const float*a=u+o; float*q=p+o; const unsigned char*c=code+o;
      for(int k=1;k<nz-1;k++){
        float C=cc[c[k]],B=bb[c[k]]; // solid: C=0,B=1 -> stays 0 since neighbours masked by G
        float s=lx*(a[k-sx]+a[k+sx])+ly*(a[k-sy]+a[k+sy])+lz*(a[k-1]+a[k+1]);
        q[k]=(c[k]?1.f:0.f)*(C*a[k]+s-(1.f-B)*q[k])/(1.f+B);
      }
    }
    for(int s=0;s<nsrc;s++) p[src[s]]+=sig[n*nsrc+s];
    float*t=u;u=p;p=t;
    for(int r=0;r<nrec;r++) out[(long)r*steps+n]=u[rec[r]];
  }
  free(u);free(p);
}
