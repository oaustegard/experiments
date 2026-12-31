// A raven takes off over a fjord: raven.cpp with a jointed wing, a flight and an animation mode. Rendered by takeoff.sh.
#include <bits/stdc++.h>
#include <omp.h>
using namespace std; typedef float F;
struct V{F x,y,z;V(F a=0):x(a),y(a),z(a){}V(F a,F b,F c):x(a),y(b),z(c){}};
V operator+(V a,V b){return{a.x+b.x,a.y+b.y,a.z+b.z};}V operator-(V a,V b){return{a.x-b.x,a.y-b.y,a.z-b.z};}
V operator*(V a,V b){return{a.x*b.x,a.y*b.y,a.z*b.z};}V operator*(V a,F b){return{a.x*b,a.y*b,a.z*b};}
V operator-(V a){return a*-1.f;}V&operator+=(V&a,V b){return a=a+b;}
F dot(V a,V b){return a.x*b.x+a.y*b.y+a.z*b.z;}V cross(V a,V b){return{a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x};}
F len(V a){return sqrtf(dot(a,a));}V norm(V a){return a*(1/max(len(a),1e-12f));}
F cl(F x,F a=0,F b=1){return x<a?a:x>b?b:x;}F mix(F a,F b,F t){return a+(b-a)*t;}V mix(V a,V b,F t){return a+(b-a)*t;}
F ss(F a,F b,F x){x=cl((x-a)/(b-a));return x*x*(3-2*x);}V vexp(V a){return{expf(a.x),expf(a.y),expf(a.z)};}
struct R{uint32_t s;F operator()(){s^=s<<13;s^=s>>17;s^=s<<5;return (s>>8)*(1/16777216.f);}};
F hs(int x,int y,int z){uint32_t h=x*374761393u+y*668265263u+z*2147483647u*3u+z*1274126177u;h=(h^(h>>13))*1274126177u;h^=h>>16;return (h&0xffffff)/16777215.f;}
F ns(F x,F y,F z=0){int i=floorf(x),j=floorf(y),k=floorf(z);x-=i;y-=j;z-=k;x=x*x*x*(x*(x*6-15)+10);y=y*y*y*(y*(y*6-15)+10);z=z*z*(3-2*z);
 auto q=[&](int c){return mix(mix(hs(i,j,c),hs(i+1,j,c),x),mix(hs(i,j+1,c),hs(i+1,j+1,c),x),y);};return z==0?q(k):mix(q(k),q(k+1),z);}
F fbm(F x,F y,F z,int o){F a=.5,s=0;while(o--){s+=a*ns(x,y,z);F t=.8f*x-.6f*y;y=(.6f*x+.8f*y)*2.03f+7.1f;x=t*2.03f+3.7f;z*=2.01f;a*=.5f;}return s;}
F ridge(F x,F y,int o){F a=.5,s=0,w=1;while(o--){F n=1-fabsf(2*ns(x,y)-1);n*=n;s+=a*n*w;w=cl(n*1.6f);F t=.8f*x-.6f*y;y=(.6f*x+.8f*y)*2.07f+5;x=t*2.07f+9;a*=.5f;}return s;}
const F PI=3.14159265f;
// ---------- light
F sel=7.5f*PI/180,saz=-13.f*PI/180;V S(sinf(saz)*cosf(sel),sinf(sel),cosf(saz)*cosf(sel));V SUN;
const V bR(5.8e-6,13.5e-6,33.1e-6);const F bM=9e-6;
V odToSun(V p){V c(0,6371e3,0);V o=p+c;F b=dot(o,S),r=6471e3,t=-b+sqrtf(max(0.f,b*b-dot(o,o)+r*r));F dr=0,dm=0;int N=16;for(int i=0;i<N;i++){F u=(i+.5f)/N;F tt=t*u*u,dt=t*2*u/N;F h=len(o+S*tt)-6371e3;dr+=expf(-h/8000)*dt;dm+=expf(-h/1200)*dt;}return bR*dr+V(bM*1.1f*dm);}
F hg(F c,F g){return (1-g*g)/(4*PI*powf(1+g*g-2*g*c,1.5f));}
const int SW=512,SH=256;vector<V> sky(SW*SH);
V skyCalc(V d){V o(0,6371e3+400,0);F b=dot(o,d),r=6471e3,t=-b+sqrtf(b*b-dot(o,o)+r*r);V od(0),L(0);int N=40;F c=dot(d,S);F pr=3/(16*PI)*(1+c*c),pm=hg(c,.78f);
 for(int i=0;i<N;i++){F u=(i+.5f)/N,tt=t*u*u,dt=t*2*u/N;V p=o+d*tt;F h=len(p)-6371e3;F r1=expf(-h/8000)*dt,m=expf(-h/1200)*dt;od+=bR*r1+V(bM*1.1f*m);V T=vexp(-(od+odToSun(p-V(0,6371e3,0))));
  L+=T*(bR*(r1*pr)+V(bM*m*pm))+vexp(-od)*bR*r1*V(.022,.024,.028)*1.1f;}
 return L*20;}
V skyL(V d){F el=asinf(cl(d.y,0,1));F v=sqrtf(el/(PI/2))*(SH-1),u=(atan2f(d.x,d.z)/(2*PI)+.5f)*SW;int i=u,j=min((int)v,SH-2);F a=u-i,b=v-j;i%=SW;int k=(i+1)%SW;return mix(mix(sky[j*SW+i],sky[j*SW+k],a),mix(sky[(j+1)*SW+i],sky[(j+1)*SW+k],a),b);}
V amb;
// ---------- terrain
const int GX=1500,GZ=2064;const F C=8,X0=-7500,Z0=-500;vector<F> H(GX*GZ),SHD(GX*GZ),AO(GX*GZ);
F smp(const vector<F>&g,F x,F z){x=cl((x-X0)/C,0,GX-1.01f);z=cl((z-Z0)/C,0,GZ-1.01f);int i=x,j=z;x-=i;z-=j;const F*p=&g[j*GX+i];return mix(mix(p[0],p[1],x),mix(p[GX],p[GX+1],x),z);}
F cx(F z){return -.2f*z+430*sinf(z/1500+.5f)+60;}
void terrain(){
 #pragma omp parallel for
 for(int j=0;j<GZ;j++)for(int i=0;i<GX;i++){F x=X0+i*C,z=Z0+j*C;F wx=x+500*(fbm(x/1400,z/1400,0,4)-.5f),wz=z+500*(fbm(x/1400+40,z/1400,0,4)-.5f);
  F d=fabsf(wx-cx(z))-(430+z*.022f);F r=ridge(wx/2600+3,wz/2600+8,8);F far=ss(12500,15000,z);
  F h=d<0?d*.5f:(620*(1-expf(-d/260))+ss(0,2600,d)*550)*(.45f+1.0f*r)+ss(100,1500,d)*650*(r-.25f);h=mix(h,250+900*r,far*.8f);H[j*GX+i]=h;}
 R r{12345};const int N=2200000;vector<F>&h=H; // hydraulic erosion
 for(int n=0;n<N;n++){F x=r()*(GX-4)+1,z=r()*(GZ-4)+1,dx=0,dz=0,v=1,w=1,s=0;for(int k=0;k<48;k++){int i=x,j=z;F a=x-i,b=z-j;F*p=&h[j*GX+i];F gx=(p[1]-p[0])*(1-b)+(p[GX+1]-p[GX])*b,gz=(p[GX]-p[0])*(1-a)+(p[GX+1]-p[1])*a;F h0=mix(mix(p[0],p[1],a),mix(p[GX],p[GX+1],a),b);if(h0<-5)break;
  dx=dx*.12f-gx*.88f;dz=dz*.12f-gz*.88f;F l=sqrtf(dx*dx+dz*dz);if(l<1e-6)break;dx/=l;dz/=l;x+=dx;z+=dz;if(x<1||z<1||x>GX-3||z>GZ-3)break;int i2=x,j2=z;F c=x-i2,e=z-j2;F*q=&h[j2*GX+i2];F h1=mix(mix(q[0],q[1],c),mix(q[GX],q[GX+1],c),e);F dh=h1-h0;
  F cap=max(-dh,.05f)*v*w*1.2f;F q0;if(dh>0||s>cap){q0=dh>0?min(dh,s):(s-cap)*.25f;s-=q0;}else{q0=-min((cap-s)*.22f,-dh*.8f);s-=q0;}
  p[0]+=q0*(1-a)*(1-b);p[1]+=q0*a*(1-b);p[GX]+=q0*(1-a)*b;p[GX+1]+=q0*a*b;v=sqrtf(max(.01f,min(v*v-dh*.15f,16.f)));w*=.97f;}}
 // blur for AO, sun shadow height
 vector<F> B=H,T=H;for(int pass=0;pass<3;pass++){int q=9;
  #pragma omp parallel for
  for(int j=0;j<GZ;j++)for(int i=0;i<GX;i++){F s=0;for(int k=-q;k<=q;k++)s+=B[j*GX+min(max(i+k,0),GX-1)];T[j*GX+i]=s/(2*q+1);}
  #pragma omp parallel for
  for(int j=0;j<GZ;j++)for(int i=0;i<GX;i++){F s=0;for(int k=-q;k<=q;k++)s+=T[min(max(j+k,0),GZ-1)*GX+i];B[j*GX+i]=s/(2*q+1);}}
 #pragma omp parallel for schedule(dynamic,8)
 for(int j=0;j<GZ;j++)for(int i=0;i<GX;i++){AO[j*GX+i]=cl(.72f+(H[j*GX+i]-B[j*GX+i])/170,.2f,1);F x=X0+i*C,z=Z0+j*C,m=-1e4,L=sqrtf(S.x*S.x+S.z*S.z);for(F t=16;t<14000;t+=max(8.f,t*.012f)){F X=x+S.x/L*t,Z=z+S.z/L*t;if(Z>Z0+GZ*C||X<X0)break;m=max(m,smp(H,X,Z)-t*S.y/L);}SHD[j*GX+i]=m;}
}
F con(F x,F z){const F c=6.5f;x/=c;z/=c;int i=floorf(x),j=floorf(z);F m=0;for(int b=-1;b<=1;b++)for(int a=-1;a<=1;a++){int I=i+a,J=j+b;F dx=I+hs(I,J,11)-x,dz=J+hs(I,J,12)-z;F d=sqrtf(dx*dx+dz*dz),q=.45f+.55f*hs(I,J,13);m=max(m,q*(1-d/(.45f+.4f*q)));}return m;}
F detail(F x,F z,F h,F t){if(t>9000)return 0;F a=(fbm(x/38,z/38,0,t<3000?5:3)-.5f)*26;F tree=ss(520,330,h+120*(ns(x/170,z/170)-.5f))*ss(2,14,h);if(tree>0)a+=tree*(t<6000?15*con(x,z):6);return a*ss(-2,25,h);}
F ht(F x,F z,F t){F h=smp(H,x,z);return h+detail(x,z,h,t);}
F lit(V p){return ss(-14,14,p.y-smp(SHD,p.x,p.z));}
bool hitT(V o,V d,F tm,F&t,R&r){t=3+r()*4;F pt=t;for(int i=0;i<420&&t<tm;i++){V p=o+d*t;if(p.y>2300&&d.y>0)return false;F e=p.y-ht(p.x,p.z,t);if(e<.0008f*t){F a=pt,b=t;for(int k=0;k<7;k++){F m=(a+b)/2;V q=o+d*m;(q.y<ht(q.x,q.z,m)?b:a)=m;}t=b;return true;}pt=t;t+=max(e*.36f,.0009f*t);}return false;}
V shadeT(V p,V d,F t){F e=max(1.2f,t*.0011f);F h=ht(p.x,p.z,t);V n=norm(V(ht(p.x-e,p.z,t)-ht(p.x+e,p.z,t),2*e,ht(p.x,p.z-e,t)-ht(p.x,p.z+e,t)));F hb=smp(H,p.x,p.z);
 F n1=fbm(p.x/60,p.z/60,0,4),n2=fbm(p.x/9,p.y/5,p.z/9,3);V rock=mix(V(.12,.115,.11),V(.27,.25,.23),n2)*(.65f+.7f*n1);
 F ny=norm(V(smp(H,p.x-14,p.z)-smp(H,p.x+14,p.z),28,smp(H,p.x,p.z-14)-smp(H,p.x,p.z+14))).y;F tr=ss(540,330,hb+260*(n1-.5f))*ss(.36f,.56f,ny+.3f*(n1-.4f));V green=mix(V(.018,.032,.012),V(.06,.075,.022),ns(p.x/23,p.z/23));green=green*(t<6000?.25f+2.1f*con(p.x,p.z):1.f)*(.7f+.6f*ns(p.x/40,p.z/40));V alb=mix(rock,green,tr);
 F gr=ss(.6f,.8f,n.y)*(1-tr);alb=mix(alb,V(.10,.095,.04),gr*.7f);F sn=ss(560,860,hb+420*(n1-.5f))*ss(.52f,.72f,n.y+.12f*(n2-.5f));alb=mix(alb,V(.82,.85,.9),sn);
 F ao=smp(AO,p.x,p.z);F nl=max(0.f,dot(n,S));V L=alb*(1/PI)*SUN*nl*lit(p+V(0,2,0));L+=alb*amb*(ao*(.55f+.45f*n.y));return L;}
F TM=0;F fogD(V p){F b=expf(-max(0.f,p.y)/420)*1.7e-5f;F top=95+70*(ns(p.x/700,p.z/700)-.5f)*2;if(p.y<top+60){F f=fbm((p.x-6*TM)/330,(p.z+3*TM)/330,p.y/110+3+TM*.03f,4);b+=ss(top+60,top-50,p.y)*ss(.42f,.66f,f)*ss(1500,4200,p.z)*1.5e-3f;}return b;}
V air(V o,V d,F t,V L,R&r){F c=dot(d,S);F pm=.75f*hg(c,.72f)+.25f*hg(c,-.1f),pr=3/(16*PI)*(1+c*c);V T(1),A(0);const int N=36;F j=r();for(int i=0;i<N;i++){F u=(i+j)/N;F s=t*powf(u,1.5f),dt=t*1.5f*sqrtf(u)/N;V p=o+d*s;F m=fogD(p);V sr=bR*1.3f*expf(-p.y/8000);V sg=sr+V(m);V tr=vexp(-sg*dt);V in=SUN*lit(p)*(sr*pr+V(m*pm))+amb*(1/PI)*(sr+V(m))*.8f;A+=T*in*dt;T=T*tr;}return L*T+A;}
V skyFull(V d,bool disk){V L=skyL(d);if(d.y>.012f){F t=5200/d.y;F x=d.x*t-12*TM,z=d.z*t;auto den=[&](F x,F z){F w=fbm(x/9000,z/9000,2,3);return ss(.47f,.80f,fbm(x/3300+3*w,z/1500+2*w,0,7)+.25f*(w-.45f));};F q=den(x,z);if(q>0){F q2=den(x+S.x*700,z+S.z*700);F c=dot(d,S);V cc=SUN*(expf(-1.6f*q2)*(.055f+.16f*hg(c,.65f)))+amb*.24f;F a=(1-expf(-2.2f*q))*ss(.012f,.09f,d.y);L=mix(L,cc,a*.85f);}}
 if(disk){F c=dot(d,S);if(c>.99996f)L+=SUN*250;}return L;}
V land(V o,V d,R&r,int dep=0){F t,tw=d.y<0?-o.y/d.y:1e9;bool h=hitT(o,d,min(tw,17500.f),t,r);if(h)return air(o,d,t,shadeT(o+d*t,d,t),r);
 if(tw<30000&&dep==0){V p=o+d*tw;p.y=.05f;F e=.35f+tw*.0004f;auto w=[&](F x,F z){return .55f*fbm(x/9,(z+2*TM)/5,1.01f+TM*.5f,4)+1.3f*fbm(x/60,(z+3*TM)/38,4.01f+TM*.12f,2);};F k=.55f/(1+tw/5000)*(.35f+1.0f*ss(.35f,.65f,fbm(p.x/420,p.z/900,0,3)));V n=norm(V((w(p.x-e,p.z)-w(p.x+e,p.z))/e*k*.5f+(r()-.5f)*.035f,1,(w(p.x,p.z-e)-w(p.x,p.z+e))/e*k*.5f+(r()-.5f)*.06f));
  F c=max(.02f,-dot(d,n));V q=norm(d+n*(2*c));q.y=fabsf(q.y)+.002f;q=norm(q);F f=.02f+.98f*powf(1-c,5);V L=land(p+V(0,.5f,0),q,r,1);F g=dot(q,S);if(g>.9985f)L+=SUN*9*lit(p)*(ht(p.x,p.z,99)<30);L=L*f+V(.004,.013,.016)*amb*(1-f);return air(o,d,min(tw,17500.f),L,r);}
 if(d.y<.002f)d=norm(V(d.x,.002f,d.z));V L=skyFull(d,dep==0);return air(o,d,16000,L,r)*1.f;}
// ---------- mesh + BVH
struct Vx{V p,n;F u,v;};struct Tri{int a,b,c,m;F id;};struct N{V lo,hi;int l,n;};struct Sc{vector<Vx> a;vector<Tri> b;vector<N> c;};thread_local Sc*cur=0;Sc rockS;
#define vx (cur->a)
#define tr (cur->b)
#define bv (cur->c)

V mn(V a,V b){return{min(a.x,b.x),min(a.y,b.y),min(a.z,b.z)};}V mx(V a,V b){return{max(a.x,b.x),max(a.y,b.y),max(a.z,b.z)};}F ax(V a,int i){return i==0?a.x:i==1?a.y:a.z;}
void build(int id,int b,int e){V lo(1e9),hi(-1e9),cl0(1e9),ch(-1e9);for(int i=b;i<e;i++){V s(0);for(int q:{tr[i].a,tr[i].b,tr[i].c}){lo=mn(lo,vx[q].p);hi=mx(hi,vx[q].p);s+=vx[q].p;}cl0=mn(cl0,s);ch=mx(ch,s);}
 bv[id].lo=lo;bv[id].hi=hi;if(e-b<=4){bv[id].l=b;bv[id].n=e-b;return;}V x=ch-cl0;int k=x.x>x.y?(x.x>x.z?0:2):(x.y>x.z?1:2);int m=(b+e)/2;nth_element(tr.begin()+b,tr.begin()+m,tr.begin()+e,[&](const Tri&p,const Tri&q){return ax(vx[p.a].p+vx[p.b].p+vx[p.c].p,k)<ax(vx[q.a].p+vx[q.b].p+vx[q.c].p,k);});
 int l=bv.size();bv.resize(l+2);bv[id].l=l;bv[id].n=0;build(l,b,m);build(l+1,m,e);}
struct Hit{F t,u,v;int i;Sc*s=0;};
bool isect1(V o,V d,Hit&h,bool any){V iv(1/d.x,1/d.y,1/d.z);int st[64],sp=0;st[sp++]=0;bool f=false;while(sp){N&n=bv[st[--sp]];V a=(n.lo-o)*iv,b=(n.hi-o)*iv;V l=mn(a,b),g=mx(a,b);F t0=max(max(l.x,l.y),max(l.z,0.f)),t1=min(min(g.x,g.y),min(g.z,h.t));if(t0>t1)continue;if(!n.n){int c=n.l;st[sp++]=c;st[sp++]=c+1;continue;}
  for(int i=n.l;i<n.l+n.n;i++){V p=vx[tr[i].a].p,e1=vx[tr[i].b].p-p,e2=vx[tr[i].c].p-p,q=cross(d,e2);F D=dot(e1,q);if(fabsf(D)<1e-14)continue;D=1/D;V s=o-p;F u=dot(s,q)*D;if(u<0||u>1)continue;V w=cross(s,e1);F v=dot(d,w)*D;if(v<0||u+v>1)continue;F t=dot(e2,w)*D;if(t>1e-5&&t<h.t){h={t,u,v,i};f=true;if(any)return true;}}}return f;}
bool isect(V o,V d,Hit&h,bool any,Sc*bird){cur=&rockS;bool f=isect1(o,d,h,any);if(f){h.s=cur;if(any)return true;}cur=bird;if(isect1(o,d,h,any)){h.s=bird;f=true;}cur=h.s;return f;}
void grid(int nu,int nv,int m,F id,function<Vx(int,int)> f){int b=vx.size();for(int j=0;j<nv;j++)for(int i=0;i<nu;i++)vx.push_back(f(i,j));
 vector<V> n(nu*nv,V(0));for(int j=0;j<nv-1;j++)for(int i=0;i<nu-1;i++){int q=j*nu+i;auto add=[&](int a,int c,int d){V g=cross(vx[b+c].p-vx[b+a].p,vx[b+d].p-vx[b+a].p);n[a]+=g;n[c]+=g;n[d]+=g;tr.push_back({b+a,b+c,b+d,m,id});};add(q,q+1,q+nu);add(q+1,q+nu+1,q+nu);}
 for(int i=0;i<nu*nv;i++)if(dot(vx[b+i].n,vx[b+i].n)==0)vx[b+i].n=norm(n[i]);}
enum{SKIN,FEA,BILL,EYE,LEG,ROCK};
void tube(vector<V> p,vector<F> r,int m,F flat=1){int K=p.size();grid(17,K,m,0,[&](int i,int j){V t=norm(p[min(j+1,K-1)]-p[max(j-1,0)]);V s=norm(cross(t,fabsf(t.y)>.9?V(1,0,0):V(0,1,0))),u=cross(s,t);F a=i*2*PI/16;V n=s*cosf(a)*flat+u*sinf(a);return Vx{p[j]+n*r[j],V(0),i/16.f,j/(F)(K-1)};});}
void ball(V c,F r,int m){grid(33,17,m,0,[&](int i,int j){F a=i*PI/16,b=j*PI/16;V n(sinf(b)*cosf(a),cosf(b),sinf(b)*sinf(a));return Vx{c+n*r,n,0,0};});}
// raven body: chain of round cones
struct Ct{V p;F r;};vector<Ct> bd={{V(.215,.150,0),.030},{V(.13,.195,0),.066},{V(.03,.238,0),.092},{V(-.055,.285,0),.094},{V(-.118,.355,0),.070},{V(-.158,.412,0),.053},{V(-.188,.443,0),.047},{V(-.222,.444,0),.031}};
F smin(F a,F b,F k){F h=max(k-fabsf(a-b),0.f)/k;return min(a,b)-h*h*k*.25f;}
F sd(V p,F*tt=0){p.z*=1.08f;F d=1e9,bt=0,bd0=1e9;for(size_t i=0;i+1<bd.size();i++){V a=bd[i].p,b=bd[i+1].p-a;F t=cl(dot(p-a,b)/dot(b,b));F e=len(p-a-b*t)-mix(bd[i].r,bd[i+1].r,t);if(e<bd0){bd0=e;bt=i+t;}d=smin(d,e,.03f);}if(tt)*tt=bt;return d;}
V sn(V p){F e=.001;return norm(V(sd(p+V(e,0,0))-sd(p-V(e,0,0)),sd(p+V(0,e,0))-sd(p-V(0,e,0)),sd(p+V(0,0,e))-sd(p-V(0,0,e))));}
void feather(vector<V> c,vector<V> up,F w,F tip,F camber,F id){int K=c.size();grid(7,K,FEA,id,[&](int i,int j){F v=j/(F)(K-1),u=i/3.f-1;V t=norm(c[min(j+1,K-1)]-c[max(j-1,0)]);V s=norm(cross(up[j],t));F W=w*(.45f+.55f*ss(0,.3f,v))*powf(max(0.f,1-powf(v,tip)),.55f);V n=norm(up[j]+s*(u*camber*1.6f));return Vx{c[j]+s*(u*W)-up[j]*(u*u*W*camber),n,u,v};});}
void raven(R&r){
 for(size_t i=0;i+1<bd.size();i++)for(int k=0;k<6;k++){F t=k/6.f;V p=mix(bd[i].p,bd[i+1].p,t);ball(p,mix(bd[i].r,bd[i+1].r,t)*.9f,SKIN);}
 vector<pair<V,F>> pts;int tries=0;while(tries<260000){tries++;V p(mix(-.27f,.25f,r()),mix(.08f,.52f,r()),mix(-.12f,.12f,r()));F q;for(int k=0;k<5;k++)p=p-sn(p)*sd(p);sd(p,&q);if(q>6.75f&&p.x<-.236f)continue;{F ex=p.x+.2050f,ey=p.y-.4530f;if(ex*ex+ey*ey<.0088f*.0088f||(ex>-.024f&&ex<0&&fabsf(ey-.002f)<.007f))continue;}
  F hd=ss(4,5.6f,q);F L=mix(.052f,.017f,hd);F sp=L*.27f;bool ok=true;for(auto&o:pts){V d=o.first-p;if(dot(d,d)<sp*o.second*.27f){ok=false;break;}}if(!ok)continue;pts.push_back({p,L});
  V n=sn(p);int s=min((int)q,(int)bd.size()-2);V ax=norm(bd[s].p-bd[s+1].p);F thr=ss(-.1f,-.6f,n.y)*0+ss(.1f,.7f,dot(n,norm(V(-.8f,-.6f,0))))*ss(3.2f,4.2f,q)*ss(6.3f,5.2f,q);
  if(thr>.3f)L=.045f;V f=ax+V(0,-.25f*(1-hd),0)+V(r()-.5f,r()-.5f,r()-.5f)*.22f;F lift=L*(.10f+.10f*r())+thr*.009f;vector<V> c,u;V x=p;int K=7;for(int k=0;k<K;k++){F v=k/(F)(K-1);V m=sn(x);V y=x-m*sd(x);c.push_back(y+m*(.0015f+lift*v));u.push_back(m);V t=norm(f-m*dot(f,m));x=y+t*(L/(K-1));}
  feather(c,u,thr>.3f?L*.13f:L*.33f,thr>.3f?1.5f:3.2f,.28f,r());}
 fprintf(stderr,"body feathers %zu\n",pts.size());
 // bill
 for(int lower=0;lower<2;lower++)grid(25,30,BILL,lower,[&](int i,int j){F v=j/29.f,a=i*2*PI/24;F x=mix(-.215f,lower?-.326f:-.342f,v);F mid=.4395f-.004f*v-(lower?0:.013f*powf(v,4));F hU=.0235f*powf(max(0.f,1-powf(v,2.6f)),.62f),hL=.0145f*powf(max(0.f,1-powf(v,1.9f)),.7f),w=.0165f*powf(max(0.f,1-powf(v,1.7f)),.75f)+.0004f;F c=cosf(a),s=sinf(a);F y=lower?mid-.0008f+(s<0?s*hL:s*.001f):mid+(s>0?s*hU:s*.0012f);return Vx{V(x,y,c*w),V(0),v,a};});
 for(int s=-1;s<=1;s+=2){for(int k=0;k<34;k++){F q=r(),a=r();vector<V> c,u;V p(-.212f-.004f*q,.4420f+.0205f*a,s*(.0185f-.0125f*a*a));for(int j=0;j<5;j++){c.push_back(p+V(-.034f*j/4,-.002f*j/4+.001f*q,-s*.0035f*j/4));u.push_back(norm(V(0,.5f,s)));}feather(c,u,.0009f,2,.1f,r());} // nasal bristles
  V e(-.2050f,.4530f,0);F z=.06f;while(z>0&&sd(V(e.x,e.y,z))>0)z-=.0005f;ball(V(e.x,e.y,s*(z+.0012f)),.0080f,EYE);
 }
}
void rock(){int n=620;grid(n,n,ROCK,0,[&](int i,int j){F x=(i/(F)(n-1)-.42f)*2.4f,z=(j/(F)(n-1)-.45f)*1.7f;F d=sqrtf(x*x*.55f+z*z*2.2f);F y=-.02f-.42f*powf(max(0.f,d-.10f),1.35f)-.22f*ss(.12f,.3f,x)*0;F m=ss(.05f,.22f,sqrtf(x*x+z*z));F a=fbm(x*3.1f+5,z*3.1f,2,3)-.45f;F ter=a*.34f+y;F st=.055f;F q=ter/st,f=floorf(q);ter=(f+ss(.25f,.8f,q-f))*st;y=mix(y+.02f,ter,m*.85f);y+=(ridge(x*7+2,z*7,5)-.4f)*.055f*(.12f+.88f*m)+(fbm(x*34,z*34,1,5)-.5f)*.016f;return Vx{V(x,y,z),V(0),x,z};});}
V cosd(V n,R&r){F a=2*PI*r(),q=r();F s=sqrtf(q);V t=norm(cross(n,fabsf(n.x)>.7f?V(0,1,0):V(1,0,0))),b=cross(n,t);return norm(t*(s*cosf(a))+b*(s*sinf(a))+n*sqrtf(1-q));}
V env(V d){if(d.y>0)return skyFull(d,false);return mix(V(.10,.12,.14)*amb*.5f,skyL(V(d.x,.01f,d.z)),expf(d.y*9)*.6f);}
F yaw=.30f;V CP(0,560,0);
V rot(V a,F y){return V(a.x*cosf(y)+a.z*sinf(y),a.y,-a.x*sinf(y)+a.z*cosf(y));}
thread_local bool onBird;V local(V o,V d,R&r,bool&hit,Sc*bird){onBird=false;V T(1),L(0);hit=false;for(int b=0;b<4;b++){Hit h{1e9,0,0,-1};if(!isect(o,d,h,false,bird)){if(b)L+=T*env(d);return L;}hit=true;if(!b)onBird=h.s!=&rockS;Tri&q=tr[h.i];Vx&A=vx[q.a],&B=vx[q.b],&Cc=vx[q.c];F w=1-h.u-h.v;V n=norm(A.n*w+B.n*h.u+Cc.n*h.v),g=norm(cross(B.p-A.p,Cc.p-A.p));F u=A.u*w+B.u*h.u+Cc.u*h.v,v=A.v*w+B.v*h.u+Cc.v*h.v;if(dot(g,d)>0)g=-g;if(dot(n,g)<0)n=-n;V p=o+d*h.t;
  V al(.01),f0(.04);F ro=.4f;if(q.m==FEA){V side=norm(cross(n,V(.8f,-.5f,0)));F ba=sinf((v*46-fabsf(u)*9)*6.283f*.9f);n=norm(n+side*(ba*.05f*(u>0?1:-1)));F k=fabsf(u)<.05f?1:0;al=V(.011,.010,.0095)*(.7f+.7f*q.id)+V(.012)*k;F c=fabsf(dot(n,d));V ir=mix(V(.066,.046,.082),V(.046,.058,.066),ss(.25f,.8f,c+.3f*(q.id-.5f)));F ed=1-.65f*ss(.72f,1.f,max(fabsf(u),v));f0=(ir*.42f+V(.012f))*ed*(.75f+.5f*q.id);ro=.33f+.14f*q.id;}
  else if(q.m==SKIN)al=V(.006);else if(q.m==BILL){al=V(.018,.018,.020);ro=.30f+.1f*ns(p.x*900,p.y*900,p.z*300);f0=V(.05);F s=ns(p.x*160,p.y*1500,p.z*1500)-.5f;n=norm(n+V(0,s*.12f,s*.1f));}else if(q.m==EYE){al=V(.010,.005,.003);ro=.05f;f0=V(.07);}else if(q.m==LEG){al=V(.02);ro=.42f;f0=V(.05);}
  else{F m=fbm(u*9,v*9,p.y*9,6),k=fbm(u*60,v*60,p.y*60,4);al=mix(V(.13,.125,.12),V(.34,.32,.30),k)*(.55f+.9f*m);F li=ss(.56f,.62f,fbm(u*13+9,v*13,p.y*7,5))*ss(.3f,.7f,n.y);al=mix(al,mix(V(.42,.43,.33),V(.50,.27,.05),ss(.45f,.6f,ns(u*7+4,v*7))),li*.75f);F mo=ss(.52f,.66f,fbm(u*5+31,v*5,1,5))*ss(.6f,.9f,n.y);al=mix(al,V(.045,.06,.015),mo*.85f);ro=.7f;f0=V(.03);n=norm(n+V(k-.5f,0,ns(u*90,v*90)-.5f)*.35f);}
  if(dot(n,d)>-.02f)n=norm(n-d*(dot(n,d)+.02f));V po=p+g*2e-4f;F nl=dot(n,S);
  V sj=norm(S+V(r()-.5f,r()-.5f,r()-.5f)*.01f);V sl=rot(sj,-0);F cosS=dot(n,sl);bool fe=q.m==FEA;if(cosS>0||fe){n=n;Vx dummy;Hit s{1e9,0,0,-1};bool front=dot(g,sl)>0;V so=front?po:p-g*2e-4f;if(!isect(so,sl,s,true,bird)){if(cosS>0&&front){V hh=norm(sl-d);F nh=max(0.f,dot(n,hh)),a2=ro*ro*ro*ro,D=a2/(PI*powf(nh*nh*(a2-1)+1,2));F k=ro*ro/2,nv=max(.02f,-dot(n,d));F G=1/((cosS*(1-k)+k)*(nv*(1-k)+k)*4);V Fr=f0+(V(1)-f0)*(powf(1-max(0.f,dot(hh,sl)),5)*(fe?.25f:1.f));L+=T*SUN*cosS*(al*(1/PI)+Fr*min(D*G,40.f));}else if(fe&&!front)L+=T*SUN*V(.00022,.00028,.0006)*fabsf(cosS);}}
  F nv=max(.0f,-dot(n,d));V Fr=f0+(V(max(1-ro,f0.x))-f0)*(powf(1-nv,5)*(fe?.35f:1.f));F ps=cl((Fr.x+Fr.y+Fr.z)/((Fr.x+Fr.y+Fr.z)+(al.x+al.y+al.z)),.1f,.9f);if(r()<ps){F a=ro*ro,e=r(),ph=2*PI*r();F ct=sqrtf((1-e)/(1+(a*a-1)*e)),st=sqrtf(1-ct*ct);V t=norm(cross(n,fabsf(n.x)>.7f?V(0,1,0):V(1,0,0))),bb=cross(n,t);V hh=t*(st*cosf(ph))+bb*(st*sinf(ph))+n*ct;d=d-hh*(2*dot(d,hh));if(dot(d,g)<=0)return L;T=T*Fr*(1/ps);}else{d=cosd(n,r);if(dot(d,g)<=0)d=norm(d+g*(1e-3f-2*dot(d,g)));T=T*al*(1/(1-ps));}o=po;}
 return L;}

struct FF{vector<V> c,u;F w,tip,id;int sd,kind;F q;int row;};vector<FF> FOLD;
void foldWings(){R r{4242};int KIND=0,ROW=0;F IDX=0;
 // wings
 for(int sd0=-1;sd0<=1;sd0+=2){auto surf=[&](F x,F y,F off){F z=0;for(F q=.13f;q>0;q-=.002f)if(sd(V(x,y,q))<0){z=q;break;}F base=mix(.094f,.020f,ss(-.02f,.34f,x));F yc=mix(.27f,.09f,cl((x+.08f)/.44f));F k=base-1.6f*(y-yc)*(y-yc);return V(x,y,sd0*(max(z*.985f,k)+.006f+off));};
  auto wf=[&](F x0,F y0,F x1,F y1,F bow,F w,F off,F tip){vector<V> c,u;int K=14;for(int k=0;k<K;k++){F v=k/(F)(K-1);F x=mix(x0,x1,v),y=mix(y0,y1,v)+bow*4*v*(1-v);c.push_back(surf(x,y,off+.002f*v));}for(int k=0;k<K;k++){V p=c[k];V n=norm(V(.1f,.35f,sd0));u.push_back(n);}FOLD.push_back({c,u,w,tip,r(),sd0,KIND,IDX,ROW});};
  for(int i=0;i<9;i++){F q=i/8.f;KIND=0;IDX=q;wf(.03f+.05f*q,.215f+.012f*q,.235f+.150f*q,.098f-.012f*q+.004f,.012f,.0125f,.001f+.0012f*(8-i)*.6f,7);}      // primaries
  for(int i=0;i<11;i++){F q=i/10.f;KIND=1;IDX=q;wf(-.045f+.10f*q,.215f+.045f*q,.095f+.165f*q,.142f+.012f*q-.010f*q*q,.010f,.0165f,.009f+.0009f*i,6);}        // secondaries/tertials
  for(int i=0;i<13;i++){F q=i/12.f;KIND=2;IDX=q;ROW=0;wf(-.075f+.10f*q,.225f+.065f*q,.012f+.135f*q,.176f+.045f*q,.006f,.0135f,.0195f+.0005f*i,4);}               // greater coverts
  for(int k=0;k<4;k++)for(int i=0;i<13;i++){F q=i/12.f+(k&1)*.04f;KIND=2;IDX=i/12.f;ROW=k+1;F b=k*.020f;wf(-.092f+.10f*q+b*.1f,.236f+.066f*q+b,-.035f+.115f*q+b*.1f,.208f+.056f*q+b,.003f,.0105f,.0225f-.0035f*k+.0004f*i,3.4f);} }
}
struct Pose{V pos;F yaw,pitch,roll,neck,head,b,ext,phi,tw,bend,tail,tuck;};
F rad(F d){return d*PI/180;}
V rz(V q,F a){return V(q.x*cosf(a)+q.y*sinf(a),-q.x*sinf(a)+q.y*cosf(a),q.z);}
const V PIV(.03f,.24f,0),FW=norm(V(-.899f,.437f,0)),UP=norm(V(.437f,.899f,0));
V rigid(V q,const Pose&P){q=V(q.x,q.y*cosf(P.roll)-q.z*sinf(P.roll),q.z*cosf(P.roll)+q.y*sinf(P.roll));return rot(rz(q,P.pitch),P.yaw);}
V toW(V p,const Pose&P){return rigid(p-PIV,P)+P.pos;}
Sc restS;V F0[2],HIP[2];
void leg(int si,const Pose&P){int s=si?1:-1;F lz=s*.036f;R r{99u+si*7u};for(int i=0;i<4;i++)r();
 V hip=toW(V(.035f,.17f,lz),P),bk=norm(rigid(FW*-1.f,P)),dn=norm(rigid(UP*-1.f,P));V planted=rot(V(s*.02f,.010f,lz),yaw);
 const F A=.120f,B=.052f;V tk=hip+bk*.125f+dn*.045f;V ft=mix(planted,tk,P.tuck);V d=ft-hip;F l=len(d);if(l>A+B-.001f){ft=hip+d*((A+B-.001f)/l);l=A+B-.001f;}d=norm(ft-hip);l=max(l,.075f);ft=hip+d*l;
 F ca=cl((A*A+l*l-B*B)/(2*A*l),-1,1);V pd=norm(bk-d*dot(bk,d));if(P.tuck>.5f)pd=norm(dn-d*dot(dn,d));V an=hip+d*(A*ca)+pd*(A*sqrtf(1-ca*ca));
 V ax=norm(an-hip),sx=norm(cross(ax,V(.3f,.1f,.9f))),sy=cross(ax,sx);tube({hip,mix(hip,an,.5f),an},{.03f,.022f,.009f},SKIN);
 for(int k=0;k<170;k++){F a=r()*2*PI,q=r()*.85f;V p=mix(hip,an,q);F R0=mix(.031f,.009f,q);V n=sx*cosf(a)+sy*sinf(a);vector<V> c,u;for(int j=0;j<6;j++){c.push_back(p+n*(R0+.002f-.008f*j/5)+ax*(.034f*j/5));u.push_back(n);}feather(c,u,.0065f,2.5f,.2f,r());}
 vector<V> L;vector<F> rr;V ts=norm(ft-an);for(int k=0;k<24;k++){F v=k/23.f;L.push_back(mix(an-ts*.01f,ft,v));rr.push_back(.0054f+.0007f*(k&1)+.0015f*ss(.8f,1,v));}tube(L,rr,LEG);
 F air=ss(.0f,.4f,P.tuck);V tf=norm(mix(rot(V(-1,0,0),yaw),ts,air*.85f)),ts2=norm(cross(tf,fabsf(tf.y)>.9f?V(1,0,0):V(0,1,0))),tu=norm(cross(ts2,tf));if(tu.y<0)tu=-tu;
 for(int t=0;t<4;t++){F a=t==3?PI*(1-.75f*air):(t-1)*.42f*(1-.6f*air);F l=t==3?.034f:t==1?.052f:.042f;vector<V> Q;vector<F> q;for(int k=0;k<22;k++){F v=k/21.f;V d=tf*cosf(a)+ts2*sinf(a);Q.push_back(ft+d*(l*v)+tu*(.00525f*sinf(v*PI)-.003f-(v>.75f?(v-.75f)*.05f:0)-air*.014f*v*v));q.push_back(v<.76f?.0052f+.0008f*(k&1):.0042f*powf(1-(v-.76f)/.25f,.7f)+.0003f);}tube(Q,q,LEG);}}
void wings(const Pose&PP){Pose P=PP;for(int sz=-1;sz<=1;sz+=2){size_t v0=vx.size();F ph=rad(P.phi),e=P.ext;V sd1(0,0,sz);V sa=sd1*cosf(ph)+UP*sinf(ph),n=UP*cosf(ph)-sd1*sinf(ph);
  auto D=[&](F deg,F tw){V f=FW*cosf(tw)+n*sinf(tw);F a=rad(deg);return sa*cosf(a)+f*sinf(a);};F tw=rad(P.tw);
  V sh(-.050f,.312f,sz*.050f);V el=sh+D(mix(-85,-22,e),tw*.3f)*.095f,wr=el+D(mix(78,24,e),tw*.6f)*.125f,tp=wr+D(mix(-86,-10,e),tw)*.095f;
  auto at=[&](F q){ // 0 hand tip, 1 shoulder
   F L=q*.315f;if(L<.095f)return mix(tp,wr,L/.095f);L-=.095f;if(L<.125f)return mix(wr,el,L/.125f);return mix(el,sh,cl((L-.125f)/.095f));};
  auto ang=[&](F q){F o=q<.30f?mix(-16,-74,q/.30f):mix(-74,-97,(q-.30f)/.7f);return mix(-90,o,.15f+.85f*e);};
  auto line=[&](F q,F deg,F L,F off,F fwd){vector<V> c;V d=D(deg,tw*(1.15f-q)),f=D(90,tw),o=at(q)+f*fwd+n*off;F sp=1-q;for(int k=0;k<14;k++){F v=k/13.f;c.push_back(o+d*(L*v)+n*(P.bend*L*v*v*(.25f+.75f*sp)*.55f-.10f*L*v*v*(1-.7f*sp)));}return c;};
  auto put=[&](const FF&f,vector<V> c,F w,F tip){vector<V> C(14),U(14);F b=P.b;for(int k=0;k<14;k++){V x=mix(f.c[k],c[k],b);C[k]=x;V t=norm(c[min(k+1,13)]-c[max(k-1,0)]);V m=norm(n-t*dot(n,t));U[k]=norm(mix(f.u[k],m,b));}F fw=(sz>0&&f.kind==2&&f.row>1)?0.f:f.w;F W=mix(fw,w,b);if(W>1e-4f)feather(C,U,W,mix(f.tip,tip,b),.16f,f.id);};
  for(auto&f:FOLD)if(f.sd==sz){F q=f.q;
   if(f.kind==0){F p=.29f*(1-q);F L=.255f+.115f*sinf(cl(q*1.12f)*PI*.62f)-.06f*ss(.85f,1,q);put(f,line(p,ang(p),L,-.001f*(1-q)*8*.4f,0),.0195f,5);}
   else if(f.kind==1){F p=.30f+.68f*q;put(f,line(p,ang(p),mix(.215f,.17f,q),.002f+.0004f*q*10,0),.0205f,6);}
   else{F p=.02f+.96f*q;F LL[5]={.105f,.075f,.056f,.042f,.032f};put(f,line(p,ang(p),LL[f.row]*(p<.1f?.85f:1),.006f+.0022f*f.row+.0002f*q*12,.003f+.0035f*f.row),f.row?.0165f:.0175f,3.4f);
    if(f.row<4&&P.b>.05f){auto c=line(p,ang(p),LL[f.row]*1.1f,-.006f-.0018f*f.row,.002f+.003f*f.row);vector<V> U;for(auto&x:c){U.push_back(-n);}feather(c,U,.0170f*P.b,3.4f,.16f,f.id);}}}
  if(P.b>.05f){auto T=[&](V x){return x;};tube({T(sh),T(mix(sh,el,.5f)),T(el),T(mix(el,wr,.5f)),T(wr),T(mix(wr,tp,.6f)),T(tp)},{.018f*P.b,.015f*P.b,.013f*P.b,.011f*P.b,.010f*P.b,.007f*P.b,.003f*P.b},SKIN);}
  if(P.b>0)for(size_t i=v0;i<vx.size();i++){V&p=vx[i].p;V q=p;q.z=sz*max(q.z*sz,.02f);F d=sd(q);if(d<.03f){const F D=.0045f;F d2=.004f+D*logf(1+expf(min((d-.004f)/D,30.f)));V nn=sn(q);nn.z=sz*max(nn.z*sz,.25f);nn=norm(nn);q+=nn*((d2-d)/max(.4f,dot(nn,sn(q))));}p=mix(p,q,ss(0,.10f,P.b));}
  for(size_t i=v0;i<vx.size();i++){vx[i].p=toW(vx[i].p,P);vx[i].n=rigid(vx[i].n,P);}
 }

}
void tailF(const Pose&P){R r{31337};for(int i=0;i<12;i++){int s=i&1?1:-1;F q=(i/2)/5.f;vector<V> c,u;for(int k=0;k<12;k++){F v=k/11.f;c.push_back(toW(V(mix(.17f,.455f-.05f*q,v),mix(.162f,.028f+.012f*q,v)-.0022f*q*6*.6f,s*(.004f+.046f*q*(.35f+.65f*v)*(1+2.6f*P.tail*v))),P));u.push_back(rigid(norm(V(.42f,.9f,s*.25f*q)),P));}feather(c,u,.021f*(1+.25f*P.tail),7,.1f,r());}}
void posed(const Pose&P){*cur=restS;for(auto&w:vx){V p=w.p,m=w.n;F s=dot(p-V(-.07f,.30f,0),V(-.6f,.8f,0));F a=P.neck*ss(0,.11f,s),b=P.head*ss(.11f,.165f,s);V hp(-.165f,.42f,0),np(-.085f,.32f,0);p=rz(p-hp,b)+hp;m=rz(m,b);p=rz(p-np,a)+np;m=rz(m,a);w.p=toW(p,P);w.n=rigid(m,P);}
 wings(P);tailF(P);leg(0,P);leg(1,P);bv.clear();bv.reserve(200000);bv.resize(1);build(0,0,tr.size());}
// ---------- choreography
const F T0=1.0f;

F key(F x,initializer_list<pair<F,F>> k){vector<pair<F,F>> v(k);if(x<=v[0].first)return v[0].second;for(size_t i=0;i+1<v.size();i++)if(x<v[i+1].first)return mix(v[i].second,v[i+1].second,ss(v[i].first,v[i+1].first,x));return v.back().second;}
F lkey(F x,initializer_list<pair<F,F>> k){vector<pair<F,F>> v(k);if(x<=v[0].first)return v[0].second;for(size_t i=0;i+1<v.size();i++)if(x<v[i+1].first)return mix(v[i].second,v[i+1].second,(x-v[i].first)/(v[i+1].first-v[i].first));return v.back().second;}
Pose pose(F t){Pose P;F g=max(0.f,t-T0);
 F u=cl((t-.82f)/.18f);u*=u;F cr=ss(.40f,.78f,t);V fwd=rot(V(-1,0,0),yaw);
 // push: feet planted behind, body travels forward and slightly up
 V p=rot(PIV,yaw)+V(0,-.060f*cr+.030f*u,0)+fwd*(.040f*cr+.125f*u);
 auto az=[&](F x){return mix(-PI/2+yaw,-.19f,ss(.04f,1.0f,x));};
 int N=(int)(g/.004f);F dt=.004f;for(int i=0;i<=N;i++){F x=i*dt,h=i==N?g-N*dt:dt;F v=lkey(x,{{0,1.4f},{.35f,2.9f},{.9f,4.6f},{1.6f,6.0f},{3.f,7.2f}});
  F vy=lkey(x,{{0,.33f},{.14f,-.35f},{.38f,-1.15f},{.60f,-1.05f},{.95f,.05f},{1.4f,1.0f},{2.2f,1.25f},{4.f,.9f}});F a=az(x);p+=V(sinf(a)*v,vy,cosf(a)*v)*h;}
 F s=max(0.f,t-.97f);F ph=s<.75f?s/.235f:.75f/.235f+(s-.75f)/.275f;F c=cosf(2*PI*ph),sn1=sinf(2*PI*ph),amp=mix(43,39,ss(0,1.0f,s)),ctr=mix(22,9,ss(.25f,1.2f,s));F op=ss(.62f,.97f,t);
 F fr=ph-floorf(ph);F up=fr>.5f?sinf(PI*(fr-.5f)*2):0;F on=ss(.0f,.06f,s);
 P.b=ss(.58f,.86f,t);P.ext=op*(1-.50f*up*on);P.phi=mix(-62,ctr+amp*(s>0?c:1),op);P.tw=(-17*sn1-3)*on;P.bend=sn1*on*(sn1>0?1.f:.55f);
 p+=V(0,-.018f*(c-1)*on*ss(0,.3f,s),0);P.pos=p;F a=az(g);P.yaw=a+PI/2;F da=(az(g+.05f)-az(max(0.f,g-.05f)))/(g<.05f?.05f+g:.1f);P.roll=cl(da*.55f,-.7f,.7f)*ss(.05f,.3f,g);
 F pit=key(t,{{.40f,0},{.78f,-15},{1.0f,-25},{1.38f,-41},{1.65f,-34},{2.2f,-9},{2.9f,-13},{4.f,-18}});P.pitch=rad(pit);
 F nk=key(t,{{.40f,0},{.80f,-8},{1.05f,-16},{2.f,-20}});P.neck=rad(nk);P.head=rad(-(pit+nk)*key(t,{{.8f,.92f},{1.3f,.80f},{2.f,1.f}}));
 P.tail=.15f*cr+key(t,{{.85f,0},{1.05f,.6f},{1.4f,.3f},{1.9f,.9f},{2.7f,.3f}});P.tuck=ss(.03f,.32f,g);return P;}
int main(int c,char**v){string mode=v[1];int W=atoi(v[2]),Hh=atoi(v[3]),spp=atoi(v[4]);SUN=vexp(-odToSun(V(0,500,0)))*20;
 #pragma omp parallel for schedule(dynamic)
 for(int j=0;j<SH;j++)for(int i=0;i<SW;i++){F e=(j/(F)(SH-1));e=e*e*PI/2;F a=(i/(F)SW-.5f)*2*PI;sky[j*SW+i]=skyCalc(V(sinf(a)*cosf(e),sinf(e)+.0005f,cosf(a)*cosf(e)));}
 R r{777};amb=V(0);for(int i=0;i<4000;i++)amb+=skyL(cosd(V(0,1,0),r))*(PI/4000);
 V eye(-.30f,.46f,-1.62f);F pitch=-.055f,az=-.09f;V f(sinf(az)*cosf(pitch),sinf(pitch),cosf(az)*cosf(pitch)),rt=norm(cross(V(0,1,0),f)),up=cross(f,rt);F th=tanf(24.f*PI/180);
 vector<F> out(W*Hh*3);auto ray=[&](int x,int y,R&q){F X=((x+q())/W*2-1)*th*W/Hh,Y=(1-(y+q())/Hh*2)*th;return norm(f+rt*X+up*Y);};
 auto save=[&](const char*n){FILE*o=fopen(n,"wb");fwrite(out.data(),4,out.size(),o);fclose(o);};

 auto rd=[&](const char*n,vector<F>&b){b.resize(W*Hh*3);FILE*o=fopen(n,"rb");if(!o||fread(b.data(),4,b.size(),o)!=b.size()){fprintf(stderr,"bad %s\n",n);exit(1);}fclose(o);};
 auto seed=[&](int x,int y,int k){R q{(uint32_t)(y*W+x)*2654435761u+(uint32_t)k*2246822519u+99u};if(!q.s)q.s=1;for(int i=0;i<5;i++)q();return q;};
 auto okL=[](V&L){F m=max(L.x,max(L.y,L.z));if(!(m<1e6f))L=V(0);else if(m>60)L=L*(60/m);};
 if(mode=="bg"){terrain();for(int a=5;a<c;a+=3){TM=atof(v[a]);int S0=atoi(v[a+1]);
  #pragma omp parallel for schedule(dynamic,2)
  for(int y=0;y<Hh;y++)for(int x=0;x<W;x++){V s(0);for(int k=0;k<S0;k++){R q=seed(x,y,k);V L=land(CP,ray(x,y,q),q);okL(L);s+=L;}s=s*(1.f/S0);F*p=&out[(y*W+x)*3];p[0]=s.x;p[1]=s.y;p[2]=s.z;}
  save(v[a+2]);}return 0;}
 // fly W H spp bgdir outprefix fps nplates plateDt frames...
 string bd=v[5];F fps=atof(v[7]);int np=atoi(v[8]);F pdt=atof(v[9]);vector<F> hi;rd((bd+"/hi.raw").c_str(),hi);vector<vector<F>> pl(np);for(int i=0;i<np;i++)rd((bd+"/p"+to_string(i)+".raw").c_str(),pl[i]);
 cur=&restS;{R q{777};for(int i=0;i<8000;i++)q();raven(q);}foldWings();cur=&rockS;rock();bv.resize(1);build(0,0,tr.size());
 Sc none;{cur=&none;V z(0,-500,0);vx.push_back({z,V(0,1,0),0,0});tr.push_back({0,0,0,SKIN,0});bv.resize(1);build(0,0,1);}
 // rock alone: lo = same seeds as the frames, rk = clean; cov = rock coverage; bgw = background weight
 int HS=spp*4;const int PR=6;vector<V> lo(W*Hh),rk(W*Hh),pr(W*Hh);vector<F> cv(W*Hh),cvl(W*Hh);
 #pragma omp parallel for schedule(dynamic,2)
 for(int y=0;y<Hh;y++)for(int x=0;x<W;x++){int i=y*W+x;V s(0);int n=0;for(int k=0;k<HS;k++){R q=seed(x,y,k);bool h;V L=local(eye,ray(x,y,q),q,h,&none);okL(L);if(h){s+=L;n++;}if(k==PR-1)pr[i]=s;if(k==spp-1){lo[i]=s*(1.f/spp);cvl[i]=n/(F)spp;if(!n&&k>=8)break;}}rk[i]=n?s*(1.f/HS):V(0);cv[i]=n/(F)HS;}
 fprintf(stderr,"plates ready\n");
 for(int a=10;a<c;a++){int fr=atoi(v[a]);const int M=16;vector<Sc> B(M);F t=fr/fps;bool still=t<.38f;
  #pragma omp parallel for schedule(dynamic)
  for(int m=0;m<(still?1:M);m++){cur=&B[m];posed(pose(t+(m+.5f)/M*.5f/fps));}
  F pt=min(t/pdt,np-1.001f);int pi=pt;F pf=pt-pi;const int TS=16;
  #pragma omp parallel for schedule(dynamic) collapse(2)
  for(int ty=0;ty<Hh;ty+=TS)for(int tx=0;tx<W;tx+=TS){int y1=min(ty+TS,Hh),x1=min(tx+TS,W);bool dirty=false;
   for(int y=ty;y<y1&&!dirty;y++)for(int x=tx;x<x1&&!dirty;x++){V s(0);for(int k=0;k<PR;k++){R q=seed(x,y,k);bool h;V L=local(eye,ray(x,y,q),q,h,&B[still?0:(k*3+x+y*5)%M]);okL(L);if(onBird){dirty=true;break;}if(h)s+=L;}V d=s-pr[y*W+x];if(!dirty&&fabsf(d.x)+fabsf(d.y)+fabsf(d.z)>1e-3f)dirty=true;}
   for(int y=ty;y<y1;y++)for(int x=tx;x<x1;x++){int i=y*W+x;V bgc;F*b=&bgc.x;for(int j=0;j<3;j++){F h0=hi[i*3+j],now=mix(pl[pi][i*3+j],pl[pi+1][i*3+j],pf);b[j]=max(.5f*min(h0,now),h0+now-pl[0][i*3+j]);}V o;
    if(!dirty)o=rk[i]+bgc*(1-cv[i]);else{V sb(0),so(0);int nb=0;for(int k=0;k<spp;k++){R q=seed(x,y,k);bool h;V L=local(eye,ray(x,y,q),q,h,&B[still?0:k%M]);okL(L);if(!h)L=bgc;if(h&&onBird){sb+=L;nb++;}else so+=L;}
      F w=nb/(F)spp;o=sb*(1.f/spp);if(nb<spp){V m=so*(1.f/(spp-nb)),l=lo[i]+bgc*(1-cvl[i]),c0=rk[i]+bgc*(1-cv[i]);auto q=[&](F m,F l,F c){return c*cl((m+1e-4f)/(l+1e-4f),0,1.6f);};o+=V(q(m.x,l.x,c0.x),q(m.y,l.y,c0.y),q(m.z,l.z,c0.z))*(1-w);}}
    F*p=&out[i*3];p[0]=max(0.f,o.x);p[1]=max(0.f,o.y);p[2]=max(0.f,o.z);}}
  char n[256];snprintf(n,256,"%s%04d.raw",v[6],fr);save(n);}}
