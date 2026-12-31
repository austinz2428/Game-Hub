export const NOISE = `
float h1(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
vec2 h2(vec2 p){ float n=h1(p); return vec2(n,h1(p+n+7.1)); }`;
// The sky: a clear gradient worked out on the spot, with the clouds looked up in a picture that is marched once per light (CLOUD_FS).
export const SKY = `
uniform vec3 uSun, uSunCol, uZen, uHor, uCloud; uniform float uCov, uTime; uniform sampler2D uNoise, uPano;
vec3 skyBase(vec3 d){ float y=max(d.y,0.), s=max(dot(d,uSun),0.), low=1.-smoothstep(.05,.5,uSun.y);
  vec3 hor=uHor*mix(vec3(1.),mix(vec3(.34,.52,.98),vec3(1.12,1.,.86),smoothstep(-.7,.95,dot(d,uSun))),low);
  vec3 c=mix(hor,uZen,1.-exp(-y*mix(4.6,3.2,low))); c*=1.-.22*y;
  float s2=s*s,s8=s2*s2*s2*s2; c+=uSunCol*(s8*.035*(1.+low*3.)+pow(s,48.)*.10+pow(s,420.)*.45); return c; }
vec4 pano(vec3 d,float lod){ return textureLod(uPano,vec2(atan(d.x,d.z)*.1591549+.5,sqrt(max(d.y,0.))),lod); }
vec3 sky(vec3 d,float lod){ vec4 k=pano(d,lod); return skyBase(d)*(1.-k.a)+k.rgb; }
vec3 fog(vec3 c,vec3 dir,float dist,float k){ vec3 h=skyBase(normalize(vec3(dir.x,.02,dir.z))); return mix(h,c,exp(-dist*k)); }`;
// Fair-weather cumulus over a curved sea, marched into a panorama: across = compass, up = sqrt(height)
export const CLOUD_FS = `
in vec2 uv; out vec4 o; uniform sampler2D uRnd;
${SKY}${NOISE}
float n3(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); vec2 q=(i.xy+vec2(37.,239.)*i.z)+f.xy; vec2 r=textureLod(uRnd,(q+.5)/256.,0.).yx; return mix(r.y,r.x,f.z); }
const float B=1.05; // cloud base, km
float shape(vec3 p,out float h){ float a=n3(vec3(p.xz*.30,3.3)),b=n3(vec3(p.xz*.80+9.,7.1)),c=n3(vec3(p.xz*1.9+4.,1.7)); float v=a*.42+b*.38+c*.20; float t=.80-.52*uCov; c=smoothstep(t,t+.26,v); h=(p.y-B)/(.10+1.25*pow(c,.62)); if(h<0.||h>1.||c<=0.) return 0.; return sqrt(c)*(1.-h*h*h)*smoothstep(0.,.05,h); }
float dens(vec3 p,int oct,out float h){ float s=shape(p,h); if(s<.12) return 0.; float n=0.,w=.5,k=0.; vec3 q=p*2.6; for(int i=0;i<oct;i++){ float v=n3(q); float r=1.-abs(v*2.-1.)*1.1; v=i<1?mix(v,r,.35):r; n+=v*w; k+=w; w*=.56; q=q*2.17+vec3(1.7,9.2,3.1); } n/=k; return clamp((s*1.30-n*(.62+.42*h))*4.5,0.,1.); }
float hg(float c,float g){ return (1.-g*g)/pow(1.+g*g-2.*g*c,1.5)*.0796; }
float reach(float y,float sy){ const float R=6371.; float c=1.-sy*sy; return (-sy+sqrt(sy*sy+2.*y*c/R))*R/max(c,1e-4); }
void main(){ float y=uv.y*uv.y,az=(uv.x-.5)*6.2831853,r=sqrt(1.-y*y); vec3 d=vec3(sin(az)*r,y,cos(az)*r), base=skyBase(d); float cs=dot(d,uSun);
  float t=reach(B,y),t1=min(reach(B+1.8,y),75.),T=1.,td=0.,tw=0.; vec3 L=vec3(0.); t*=1.+.006*h1(gl_FragCoord.xy); vec3 amb=mix(uHor,uZen,.55); const float SG=17.;
  float p0=hg(cs,.78)*3.2+.16,p1=hg(cs,.4)*2.+.34;
  for(int i=0;i<190;i++){ if(t>t1||T<.012) break; float dt=max(.032,t*.0062); vec3 p=d*t; p.y+=t*t*(1.-y*y)/12742.; float h,e; if(shape(p,h)<.12){ t+=dt*1.35; continue; } float D=dens(p,5,h);
    if(D>.004){ float tau=0.,q=.05,pr=0.; for(int j=0;j<6;j++){ tau+=dens(p+uSun*(q+pr)*.5,3,e)*(q-pr); pr=q; q*=1.8; } tau*=SG; 
      float sun=exp(-tau)*p0+exp(-tau*.32)*p1*.62+exp(-tau*.09)*.17; sun*=1.-.55*exp(-D*7.)*(1.-smoothstep(.2,.95,cs)); vec3 c=uSunCol*uCloud*sun*.92+amb*uCloud*(.26+.62*smoothstep(0.,.8,h)); float a=1.-exp(-D*SG*dt); L+=c*a*T; td+=t*a*T; tw+=a*T; T*=1.-a; }
    t+=dt; }
  float A=1.-T; if(tw>0.){ float air=exp(-(td/tw)*.026); L=mix(base*A,L,air); }
  vec2 w=d.xz/(y+.07); w=mat2(.83,.56,-.56,.83)*w; w+=1.5*vec2(texture(uNoise,w*.05).g,texture(uNoise,w*.05+.5).g); float ci=textureLod(uNoise,w*vec2(.022,.075),0.).g*.55+textureLod(uNoise,w*vec2(.07,.26)+.3,0.).g*.3+textureLod(uNoise,w*vec2(.2,.9),0.).g*.15; ci=smoothstep(.56,1.,ci)*.42*smoothstep(.04,.3,y); vec3 cc=uCloud*(amb*.45+uSunCol*(.22+.25*pow(max(cs,0.),12.)));
  o=vec4(L+T*cc*ci,1.-T*(1.-ci)); }`;
export const SHADOW = `
uniform mat4 uSM; uniform sampler2DShadow uShadow;
float shade(vec3 p){ vec4 q=uSM*vec4(p,1.); vec3 c=q.xyz*.5+.5; vec3 a=abs(q.xyz); float e=max(length(q.xy),a.z); if(e>.98) return 1.; float s=0.; for(int i=0;i<9;i++) s+=texture(uShadow,vec3(c.xy+(vec2(i%3,i/3)-1.)/2048.*1.5,c.z-.0016)); return mix(s/9.,1.,smoothstep(.55,.97,e)); }`;
export const WAVE = `
uniform sampler2D uTab; uniform vec4 uW1,uW2,uTr; uniform float uSeed; // uTr: where this wave stands, how often it breaks along its length, distance to the next, 1 = last behind, 2 = last in front. All 0 for a single wave
vec4 tab(float u,float ph){ u=clamp(u,0.,1.)*191.; ph=clamp(ph,0.,8.)*16.; ivec2 i=min(ivec2(u,ph),ivec2(190,127)); vec2 f=vec2(u,ph)-vec2(i);
  return mix(mix(texelFetch(uTab,i,0),texelFetch(uTab,i+ivec2(1,0),0),f.x),mix(texelFetch(uTab,i+ivec2(0,1),0),texelFetch(uTab,i+ivec2(1,1),0),f.x),f.y); }
float around(float z){ float s=z-uW1.y,L=uTr.y; return L>0.?s-L*floor((s+L*.62)/L):s; }
float phase1(float z){ float s=around(z); if(s>0.){ float e=exp(-pow(s/uW2.x,1.25)); return 2.*e+(uTr.y>0.?(1.-e)*(1.-smoothstep(.22,.375,s/uTr.y))*(.95+.3*sin(z*.023+uSeed)):0.); } float g=.28*sin(z*.9+uSeed)+.17*sin(z*2.3); s=max(0.,-s+g*clamp(-s,0.,1.)); float Lf=uW1.z,Lb=uW1.w;
  if(s<Lf) return 2.+2.*pow(s/Lf,1.15); if(s<Lf+Lb) return 4.+.3*(s-Lf)/Lb; s-=Lf+Lb; if(s<3.5) return 4.3+.7*s/3.5; s-=3.5; return s<12.?5.+s/12.:6.+(1.-exp(-(s-12.)/30.)); }
float phase(float z){ float p=phase1(z); return uTr.y>0.?mix(p,8.,smoothstep(uTr.y*.34,uTr.y*.58,-around(z))):p; }
float hgt(float z){ if(uTr.y>0.) return uW1.x*uW2.y*(.86+.14*sin(z*.017+uSeed*1.7+.8*sin(z*.006))); float s=max(0.,z-uW1.y)/60.; return uW1.x*uW2.y*(.4+.6*exp(-s*s))*(1.+.05*sin(z*.07+uSeed)); }
// wind chop; st = how far apart the mesh points are here, so waves too short to draw fade out instead of flickering
float cw(vec2 p,vec2 d,float k,float a,float w,float st){ return a*sin(dot(p,d)*k+w)*(1.-smoothstep(1.1,2.2,k*st)); }
float chop(vec2 p,float t,float st){ p+=.9*sin(p.yx*.061+vec2(0.,1.7)); float sw=uTr.y>0.?cw(p,vec2(.55,.83),.105,.30,-t*1.02,st)+cw(p,vec2(.9,-.43),.17,.16,-t*1.3+2.,st):0.; return sw+ cw(p,vec2(.96,.28),.27,.10,-t*1.63,st)+cw(p,vec2(.72,-.69),.41,.07,-t*2.0+1.,st)+cw(p,vec2(.98,-.2),.73,.045,-t*2.68+2.,st)+cw(p,vec2(.86,.51),1.13,.034,-t*3.33+4.,st)+cw(p,vec2(.5,.87),1.71,.022,-t*4.1,st)+cw(p,vec2(-.7,.7),2.6,.015,-t*5.05,st)+cw(p,vec2(.99,.1),3.7,.010,-t*6.,st); }`;
// r foam lace, g slow cloud noise, b billows, a grain  |  second pass: ripple slope (xy), billow slope (zw)
export const GEN = `
in vec2 uv; out vec4 o; uniform int uMode;
${NOISE}
vec2 wrap(vec2 c,float n){ return mod(c,n); }
float vn(vec2 p,float n){ vec2 i=floor(p),f=p-i; f=f*f*(3.-2.*f); return mix(mix(h1(wrap(i,n)+.5),h1(wrap(i+vec2(1,0),n)+.5),f.x),mix(h1(wrap(i+vec2(0,1),n)+.5),h1(wrap(i+1.,n)+.5),f.x),f.y); }
float fbm(vec2 p,float n){ float a=0.,w=.5; for(int i=0;i<6;i++){ a+=vn(p*n,n)*w; n*=2.; w*=.5; } return a; }
vec2 wor(vec2 p,float n){ p*=n; vec2 i=floor(p); float a=9.,b=9.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 c=i+vec2(x,y),q=c+h2(wrap(c,n)+3.7)-p; float d=dot(q,q); if(d<a){b=a;a=d;} else if(d<b) b=d; } return sqrt(vec2(a,b)); }
float bil(vec2 u){ vec2 w=vec2(fbm(u,5.),fbm(u+.37,5.))-.5; float a=wor(u+w*.05,14.).x,b=wor(u+w*.03,33.).x,c=wor(u+w*.02,79.).x; return clamp((1.-a*a*.9)*.56+(1.-b*b*.9)*.29+(1.-c*c*.9)*.15,0.,1.); }
void main(){ if(uMode==0){ vec2 w=vec2(fbm(uv,5.),fbm(uv+.37,5.))-.5, p=uv+w*.16; vec2 a=wor(p,9.),b=wor(p+w*.05,21.),c=wor(uv+w*.04,55.);
    float l1=1.-smoothstep(.0,.42,a.y-a.x), l2=1.-smoothstep(.0,.5,b.y-b.x), l3=1.-smoothstep(0.,.6,c.y-c.x), f=fbm(uv+.61,4.);
    float lace=clamp(l1*.5+l2*.36+l3*.22,0.,1.)*mix(.55,1.25,f);
    o=vec4(clamp(lace,0.,1.),smoothstep(.2,.8,fbm(uv,4.)),smoothstep(.25,1.,bil(uv)),fbm(uv+.2,40.)); }
  else { vec2 g=vec2(0.); for(int i=0;i<64;i++){ vec2 r=h2(vec2(i,3.3)); float a=(r.x-.5)*2.6,m=2.+pow(float(i)/64.,1.6)*46.; vec2 k=floor(vec2(cos(a),sin(a))*m+.5); float ph=dot(k,uv)*6.28318+r.y*40.; float s=sin(ph); g+=k*cos(ph)*exp(s-1.)*pow(max(length(k),1.),-1.45); }
    float e=1./1024.,b=bil(uv); o=vec4(g*.17,(bil(uv+vec2(e,0.))-b)*34.,(bil(uv+vec2(0.,e))-b)*34.); } }`;
export const WATER_VS = `
layout(location=0) in vec2 aPos; uniform mat4 uVP; uniform float uZc; uniform vec3 uCam; uniform sampler2D uNoise;
${WAVE}
out vec3 vP,vN,vT; out vec4 vD; out vec4 vE; // L, u, phase, thickness | foam lumps, height, far, -
vec3 S(float u,float z,out vec4 t,out float ph,out float h,out float far,out float lump){
  ph=phase(z); h=hgt(z); t=tab(u,ph); float sx=(h+uW1.x)*(uTr.y>0.?.40:.5); vec3 p=vec3(t.x*sx,t.y*h,z); far=0.; float L=t.z*sx;
  if(u<0.||u>1.){ float e=u<0.?-u:u-1.; far=5.*(exp(e*5.8)-1.); if(uTr.y>0.&&uTr.w!=(u<0.?1.:2.)) far=e*(uTr.z*.5-7.*sx); p.x+=u<0.?-far:far; L+=u<0.?-far:far; }
  float X=p.x+uTr.x+uW2.z*uW2.w, calm=smoothstep((uTr.y>0.?2.:2.2)*uW1.x,(uTr.y>0.?5.:7.)*uW1.x,abs(p.x-.5*uW1.x)), az=abs(aPos.y), st=max(.25+far*.068,.1+max(az-16.,0.)*.036);
  p.y+=chop(vec2(X,z),uW2.w,st)*mix(uTr.y>0.?.3:.12,1.15,calm);
  if(uTr.w==1.&&u<0.){ float s=.5+.5*cos(p.x/uTr.z*6.28318); p.y+=uW1.x*.5*s*s*s*s*smoothstep(-.55*uTr.z,-.9*uTr.z,p.x)*(.7+.3*sin(z*.011+floor(p.x/uTr.z+.5)*2.))*(1.-smoothstep(12.,30.,st)); }
  float wl=20.*uW1.x; if(uTr.y<=0.&&p.x<-6.*uW1.x){ float w=p.x+9.*sin(z*.013)+5.*sin(z*.031+1.), s=.5+.5*cos(w/wl*6.28318); p.y+=uW1.x*.5*s*s*s*s*smoothstep(-8.*uW1.x,-14.*uW1.x,p.x)*(.7+.3*sin(z*.011+floor(w/wl+.5)*2.))*(1.-smoothstep(12.,30.,st)); }
  float foam=smoothstep(4.35,5.,ph)*(1.-smoothstep(6.2,7.,ph)*.75), front=smoothstep(.12,.3,u)*(1.-smoothstep(.86,.97,u)); lump=0.;
  if(foam*front>.01){ vec2 q=vec2(p.x-.4*p.y+uW2.w*uW2.z*.3,z); float l0=clamp(log2(st*34.),0.,8.); float n=textureLod(uNoise,q*.021,1.+l0).b*.55+textureLod(uNoise,q*.057+uW2.w*.02,2.+l0).b*.45; lump=(n-.52)*foam*front; p+=vec3(.45,1.,0.)*lump*(uTr.y>0.?min(h,5.)*.62:h*.75); }
  float ed=smoothstep(.37,.466,u)*(1.-smoothstep(.466,.52,u))*smoothstep(2.1,3.,ph)*(1.-smoothstep(4.2,4.8,ph)); if(ed>.01){ float n=textureLod(uNoise,vec2(z*.21,uW2.w*.35),0.).g+textureLod(uNoise,vec2(z*.83,uW2.w*.6),0.).b*.6-.8; p.xy+=vec2(.8,-.35)*ed*n*.32; }
  t.z=L+uTr.x; p.x+=uTr.x; return p; }
void main(){ float u=aPos.x,z=uZc+aPos.y,ph,h,f,l,a,b,c; vec4 t,q; vec3 p=S(u,z,t,ph,h,f,l); float e=(u<0.||u>1.)?.004:.0052, ez=max(.1,abs(aPos.y)*.02);
  vec3 du=S(u+e,z,q,a,b,c,a)-S(u-e,z,q,a,b,c,a), dz=S(u,z+ez,q,a,b,c,a)-S(u,z-ez,q,a,b,c,a); vN=normalize(cross(dz,du)); vT=normalize(du); vP=p; vD=vec4(mix(p.x,t.z,smoothstep(0.,.3,u)),u,ph,t.w*h); vE=vec4(l,h,f,1.); if(uTr.y>0.){ float s=around(z)/uTr.y; vE.w=smoothstep(.375,.30,s)*smoothstep(-.55,-.36,s); } gl_Position=uVP*vec4(p,1.); }`;
export const WATER_FS = `
in vec3 vP,vN,vT; in vec4 vD,vE; out vec4 o; uniform vec3 uCam,uDeep,uScat,uGreen; uniform sampler2D uNorm; uniform float uFogK; uniform vec4 uWake[36]; uniform int uWakeN; uniform vec4 uWakeB;
${SKY}${SHADOW}
uniform vec4 uW1,uW2,uTr;
float ss(float a,float b,float x){ return smoothstep(a,b,x); }
const mat2 R1=mat2(.80,.60,-.60,.80),R2=mat2(.91,-.41,.41,.91);
void main(){
  float cal=vE.w,L=vD.x,u=vD.y,ph=cal<.03?0.:vD.z,th=vD.w,c=uW2.z,t=uW2.w; vec3 P=vP, vv=uCam-P; float dist=length(vv); vec3 Vw=vv/dist, N=normalize(vN);
  float m=L+c*t, z=P.z; // stays with the water as it runs up the face
  float outer=ss(.31,.39,u)*(1.-ss(.455,.475,u))*ss(2.15,2.7,ph)*(1.-ss(4.5,5.,ph)), m2=L*1.1-c*.75*t;
  float face=ss(.44,.5,u)*(1.-ss(.88,.98,u)), wall=face*ss(.6,1.7,ph), up=clamp(P.y/(uW1.x*.8),0.,1.);
  vec2 q=vec2(m,z); vec4 big=texture(uNoise,R2*q*vec2(.55,1.)*.0083); vec2 warp=vec2(big.g,texture(uNoise,q*.021+.4).g)-.5; // slow drift that hides the repeat of the small textures
  // ripples: loose chop on the flats, combed out along the flow where the wave draws the water up
  vec2 qs=vec2(m*.22,z), qw=q+warp*vec2(4.,6.5), a1=texture(uNorm,R2*qw*.055+t*vec2(.006,.011)).xy*R2, a2=texture(uNorm,R1*qw*.0137+vec2(.3,t*.004)).xy*R1, a3=texture(uNorm,R1*qw*.21-t*.02).xy*R1;
  vec2 fine=dist<45.?texture(uNorm,mix(R1*q,qs*1.4,step(.5,wall))*.83+t*vec2(.03,-.05)).xy*(1.-ss(12.,45.,dist)):vec2(0.);
  vec2 s1=texture(uNorm,qs*.075).xy, s2=texture(uNorm,qs*.31+.17).xy; vec2 comb=(s1*.8+s2*.55)*vec2(.35,1.);
  vec2 g=(a1*.85+a2*1.15+a3*.55)*mix(.56,.09,wall)+fine*mix(.17,.07,wall)+comb*.20*wall; g*=mix(1.,.42,ss(40.,500.,dist))*(.62+.76*big.g);
  // foam: where it is
  float brk=ss(1.5,2.6,ph), white=ss(4.4,4.95,ph)*(1.-ss(6.1,7.,ph)*.82)*cal;
  vec2 fq=(vec2(m*.55,z)+warp*3.)*.105; float la=texture(uNoise,fq).r, lb=texture(uNoise,fq*2.7+.4).r; float lace=la*.62+lb*.42, nr=1.-ss(14.,40.,dist); if(nr>0.) lace+=nr*((texture(uNoise,fq*6.9+.2).r-.33)*.30+(texture(uNoise,fq*17.3).r-.33)*.16);
  if(outer>.0){ vec2 fq2=vec2(m2*.32,z)*.19; lace=mix(lace,texture(uNoise,fq2).r*.6+texture(uNoise,fq2*2.3).r*.45,outer); }
  float lineN=texture(uNoise,vec2(m*.028,z*.075)+warp*.10).g, lines=1.-ss(.0,.20,abs(lineN-.5)); // foam drawn out into lines
  float pat=ss(.50,.74,big.g*.62+texture(uNoise,R1*q*vec2(.4,1.)*.027).g*.38);
  float amt=.0+.50*pat*(.35+.65*lines)*mix(.6,1.,ss(.55,.9,u))+.12*lines*ss(.3,.6,big.g), amt0=amt;
  amt+=face*brk*(.03+.16*pat+.20*lines*ss(.25,.7,big.g)+.17*ss(3.6,4.4,ph));
  float edge=ss(.415,.462,u)*(1.-ss(.47,.505,u))*ss(1.75,2.5,ph); amt+=edge*.78+outer*ss(2.4,4.,ph)*.28;
  float land=ss(3.7,4.2,ph)*(ss(.8,.86,u)*(1.-ss(.885,.93,u))); amt+=land*.9;         // where the lip comes down
  float back=(1.-ss(.2,.34,u))*ss(3.9,5.,ph), far=vE.z+max(0.,uTr.x-P.x); amt+=back*(.40+.34*big.g)*exp(-max(0.,far-3.)/42.);
  float ahead=ss(.86,.93,u)*ss(5.,6.4,ph)*exp(-max(0.,P.x-uTr.x-4.)/9.); amt+=ahead*.4;
  float body=white*ss(.16,.3,u)*(1.-ss(.88,.95,u)); amt+=body*mix(1.05,.62+.4*big.g,ss(5.6,6.6,ph)); amt=mix(amt0,amt,cal);
  if(uWakeN>1&&m>uWakeB.x&&m<uWakeB.y&&z>uWakeB.z&&z<uWakeB.w&&outer<.5){ float wk=0.; vec2 a=vec2(m,z)+warp*.25; for(int i=1;i<uWakeN;i++){ vec4 A=uWake[i-1],B=uWake[i]; if(A.z<0.||B.z<0.) continue; vec2 ab=B.xy-A.xy,ap=a-A.xy; float h=clamp(dot(ap,ab)/max(dot(ab,ab),1e-4),0.,1.); float dd=length(ap-ab*h),age=t-mix(A.z,B.z,h),st=mix(A.w,B.w,h),wd=.16+st*.25+age*(.24+.4*st); float e=dd/wd; wk=max(wk,(exp(-e*e*1.3)*.75+.5*exp(-pow((e-1.)*3.2,2.)))*exp(-age*.62)*(.5+st*.75)*smoothstep(0.,.07,age)); } amt+=wk; }
  float foam=ss(1.-amt,1.-amt+.34,lace); foam=max(foam,body*ss(.15,.7,lace+body*.45)*(1.-ss(5.8,6.8,ph)*.75));
  float soft=ss(1.-amt-.28,1.35-amt,lace)*.40; // milky water around the lace
  foam*=mix(1.,.55,ss(250.,1200.,dist));
  // foam: how it stands up
  vec2 bq=vec2(body>.02?P.x-.4*P.y+c*.3*t:m,z)+warp*.9; vec4 b1=texture(uNorm,bq*.057), b2=texture(uNorm,bq*.23+.3); float h1_=texture(uNoise,bq*.057).b,h2_=texture(uNoise,bq*.23+.3).b; vec2 bg=b1.zw*mix(.25,.85,body)+b2.zw*.5; float hollow=mix(mix(.74,.40,body),1.,ss(.25,.85,h1_*mix(.3,.6,body)+h2_*mix(.7,.4,body)));
  vec3 T=normalize(vT-N*dot(vT,N)), B=cross(N,T); vec3 n=normalize(N-T*g.x-B*g.y); float nd=dot(n,Vw); if(nd<.10) n=normalize(n+Vw*(.05+max(nd,0.)*nd*5.-nd)); // facets turned away are hidden behind their neighbours
  float sh=shade(P+N*.02);
  // light that has to come through the lip to reach the tube
  float tube=ss(2.3,3.8,ph)*(1.-ss(4.7,5.2,ph))*ss(.462,.53,u)*(1.-ss(.84,.93,u)), sunVis=mix(1.,.22,tube);
  float nv=max(dot(n,Vw),0.), fr=.02+.98*pow(1.-nv,5.); fr*=mix(1.,.50,ss(40.,700.,dist)); vec3 R=reflect(-Vw,n); float under=ss(.02,-.25,R.y)*max(max(wall,outer),ss(2.,2.6,ph)*ss(.33,.42,u)); R.y=abs(R.y)+.015; R=normalize(R);
  vec3 refl=sky(R,mix(6.9,6.2,ss(20.,600.,dist))); refl=mix(refl,uGreen*(uHor*.5+uSunCol*.15)+uHor*.20,ss(.42,.0,R.y)*ss(.1,.8,R.x)*.7); // the cliffs, seen in the face
  refl=mix(refl,uDeep*1.3+uScat*.18,under)*mix(1.,.6,tube);
  vec3 amb=mix(uHor,uZen,.45); float amL=dot(amb,vec3(.33)), back2=pow(max(dot(-Vw,uSun),0.),3.);
  // sunlight coming through the wave: green where it is thin, then teal, then the dark of deep water
  float hi=ss(-.05,.6,P.y/uW1.x)*(1.-ss(4.6,5.2,ph)*cal), gr=.62+.75*texture(uNoise,vec2(m*.035,z*.16)+.2).g+s1.y*.32+s2.y*.16; th*=1.15-.3*big.g;
  vec3 thin=vec3(1.35,.94,.66)*exp(-th*1.25)*.62+vec3(.55,.62,.70)*exp(-th*.42)*.46; thin*=hi*clamp(gr,.35,1.7)*vec3(.80,.78,.80);
  vec3 col=uDeep*(.22+.62*amL)*mix(1.,1.2,up*face);
  col+=uScat*uSunCol*(thin*(.13+.46*back2+.13*max(uSun.y,0.))+(.024*max(dot(N,uSun),0.)*sunVis+.010))*mix(1.,.8,tube);
  col+=uScat*amb*(.07+.36*thin+.10*up*face*(1.-tube*.4));
  col=mix(col,uScat*(amb*.50+uSunCol*.09*sunVis)+.02,soft*(1.-.4*tube));
  col*=mix(1.,.70,(1.-sh)*(1.-min(thin.g,1.)*.5));
  // the sun on the water: hard sparks near by, a glittering path further out
  vec3 H=normalize(Vw+uSun); float nh=max(dot(n,H),0.), far1=ss(15.,160.,dist); vec2 sq=q*mix(2.2,.7,far1); float tw=texture(uNoise,sq*.37+t*vec2(.05,.03),-1.5).a*texture(uNoise,R1*sq*.53-t*vec2(.04,.06),-1.5).a;
  float gl=pow(nh,1400.)*34.+pow(nh,260.)*2.2*mix(1.,.35,far1)+pow(nh,mix(170.,90.,far1))*pow(tw*3.4,7.)*2.6; gl=min(gl,60.);
  vec3 water=mix(col,refl,fr)+uSunCol*gl*(.035+fr)*sunVis*sh*ss(-.02,.05,uSun.y)*1.6;
  vec3 fn=normalize(N-(T*bg.x+B*bg.y)*mix(.35,.75,body)+vec3(0.,.12,0.)); float dl=max(dot(fn,uSun),0.), wrap=.5+.5*dot(fn,uSun);
  vec3 fc=vec3(.90,.93,.95)*(amb*(.60+.32*fn.y)*mix(1.,.62,tube)+uSunCol*(dl*.50+wrap*wrap*.16+.10*back2)*mix(sh,1.,.25)*sunVis); fc*=mix(.84,.64,body)*mix(hollow,1.,.05)*clamp(.93+vE.x*2.6,.55,1.12);
  fc=mix(fc,fc*(uScat*.75+.40),(1.-foam)*.85+tube*.3+(1.-hollow)*.35);
  fc+=(uScat*.8+.06)*uSunCol*min(thin.g,.8)*(.10+.42*back2); // lit from behind
  vec3 r=mix(water,fc,foam*.96);
  o=vec4(fog(r,-Vw,dist,uFogK),1.); }`;
export const SKY_FS = `
in vec2 uv; out vec4 o; uniform vec3 uCam,uRx,uRy,uRz; uniform vec2 uTan;
${SKY}
void main(){ vec2 p=uv*2.-1.; vec3 d=normalize(uRx*p.x*uTan.x+uRy*p.y*uTan.y-uRz); d=normalize(vec3(d.x,max(d.y,0.),d.z)); vec2 a=d.xz/(d.y+.12); // a little fine grain, so the marched picture never looks soft
  vec2 j=vec2(textureLod(uNoise,a*.35,0.).b,textureLod(uNoise,a*.35+.4,0.).b)-.6; vec3 e=normalize(d+vec3(j.x,j.y*.6,-j.x)*.0035); vec4 k=pano(e,0.); vec3 c=skyBase(d)*(1.-k.a)+k.rgb; c+=uSunCol*smoothstep(.99985,.99993,dot(d,uSun))*30.*(1.-k.a); o=vec4(c,1.); }`;
// The island is drawn on the graphics card once: heights with rain-cut flutes, then slope, sun shadow and open sky for every point.
const LAND_MAP = `
uniform float uSeed; const vec2 SZ=vec2(2048.,1024.);
float shore(float z){ float a=max(0.,z-500.),b=max(0.,-z-300.); return 560.-a*a*.00016-b*b*.00035+40.*sin(z*.004); }
float zOf(float x){ return -2100.+4900.*x; } float dOf(float y){ return -34.+1500.*pow(y,1.7); }`;
export const LANDH_FS = `
in vec2 uv; out vec4 o; ${LAND_MAP}${NOISE}
float vn(vec2 p){ p+=uSeed*3.17; vec2 i=floor(p),f=p-i; f=f*f*f*(f*(f*6.-15.)+10.); return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+1.),f.x),f.y); }
float rid(vec2 p){ return 1.-abs(vn(p)*2.-1.); }
float base(vec2 p){ float z=p.x,d=p.y; float w=(vn(vec2(z*.0035,d*.003))-.5)*1.3, b=rid(vec2(z*.0068+w,d*.0011+3.)), b2=rid(vec2(z*.0155+w*2.,d*.002+8.)); float mass=.42+.75*smoothstep(.25,.75,vn(vec2(z*.0013+4.2,7.7))), pk=vn(vec2(z*.0052+5.,3.3)); 
  float e=d+(b-.55)*190.+(b2-.5)*55.; float r=smoothstep(35.,430.,e); r=mix(r,sqrt(clamp((e-35.)/395.,0.,1.)),.35); float h=r*mass*(330.+230.*pk)*(.72+.30*b+.08*b2); float hill=rid(vec2(z*.0022+1.,d*.0024+5.)); h*=1.-.45*smoothstep(430.,800.,d)*(1.-hill); h+=smoothstep(600.,1100.,d)*hill*260.*mass; return h; }
vec2 gully(vec2 p,vec2 dir){ vec2 i=floor(p),f=p-i,a=vec2(0.); float wt=0.; for(int y=-1;y<=2;y++)for(int x=-1;x<=2;x++){ vec2 k=vec2(x,y),q=f-k-(h2(i+k+uSeed)-.5)*.7; float w=exp(-dot(q,q)*2.2),m=dot(q,dir)*6.28318; a+=vec2(cos(m),sin(m))*w; wt+=w; } return a/wt; }
void main(){ float z=zOf(uv.x),d=dOf(uv.y); vec2 p=vec2(z,d); float h=base(p),e=4.; vec2 g=vec2(base(p+vec2(e,0.))-base(p-vec2(e,0.)),base(p+vec2(0.,e))-base(p-vec2(0.,e)))/(2.*e);
  float f=1./62.,a=27.; float top=h; for(int i=0;i<5;i++){ float s=length(g); vec2 side=vec2(-g.y,g.x)/max(s,.05); vec2 v=gully(p*f,side); float c=1.-2.*sqrt(max(.5-.5*v.x,0.)+.004); float k=a*smoothstep(.15,.95,s)*smoothstep(15.,90.,h); h+=c*k; g+=-v.y*side*k*f*4.; f*=1.93; a*=.47; }
  float beach=min(5.,d*.075); h=d<0.?-6.*smoothstep(0.,-20.,d):max(h*smoothstep(28.,75.,d)+beach,beach); o=vec4(h,0.,0.,1.); }`;
export const LANDN_FS = `
in vec2 uv; out vec4 o; uniform sampler2D uHt; uniform vec3 uSun; ${LAND_MAP}
float H(vec2 xz){ float d=xz.x-shore(xz.y),y=pow(clamp((d+34.)/1500.,0.,1.),.588235); return textureLod(uHt,vec2((xz.y+2100.)/4900.,y),0.).r; }
void main(){ ivec2 i=ivec2(gl_FragCoord.xy),m=ivec2(SZ)-1; float z=zOf(uv.x),d=dOf(uv.y),dy=1./SZ.y; float hc=texelFetch(uHt,i,0).r; float hd=(texelFetch(uHt,min(i+ivec2(0,1),m),0).r-texelFetch(uHt,max(i-ivec2(0,1),ivec2(0)),0).r)/(dOf(uv.y+dy)-dOf(max(uv.y-dy,0.))), hz=(texelFetch(uHt,min(i+ivec2(1,0),m),0).r-texelFetch(uHt,max(i-ivec2(1,0),ivec2(0)),0).r)/(4900./SZ.x*2.);
  float sp=(shore(z+1.)-shore(z-1.))*.5; vec3 n=normalize(vec3(-hd,1.,-(hz-hd*sp))); vec2 x=vec2(shore(z)+d,z); vec3 p=vec3(x.x,hc+1.5,x.y); float s=1.,t=5.; for(int k=0;k<70;k++){ vec3 q=p+uSun*t; s=min(s,(q.y-H(q.xz))/(t*.035)); if(s<0.||t>1500.) break; t*=1.085; } s=clamp(s,0.,1.);
  float ao=0.; for(int k=0;k<10;k++){ float a=float(k)*.62832+.3; vec2 v=vec2(cos(a),sin(a)); float mx=0.; for(int j=0;j<6;j++){ float r=7.*pow(1.9,float(j)); mx=max(mx,(H(x+v*r)-hc)/r); } ao+=1.-mx/sqrt(1.+mx*mx); } o=vec4(n.x,n.z,s,ao/10.); }`;
export const LAND_VS = `
layout(location=0) in vec2 aPos; uniform mat4 uVP; uniform vec3 uOff; uniform sampler2D uHt,uNoise; uniform float uTime; out vec3 vP; out vec4 vQ; ${LAND_MAP}
void main(){ vec2 g=(aPos+.5)/SZ; float z=zOf(g.x),d=dOf(g.y),h=texelFetch(uHt,ivec2(aPos),0).r; // the last row of small waves breaks on the sand
  float wv=0.; if(d<8.){ float n=textureLod(uNoise,vec2(z*.0021,uTime*.006),2.).g,at=-22.+14.*fract(uTime*.07+n*1.6),e=(d-at)/4.2; wv=exp(-e*e)*(.5+1.5*textureLod(uNoise,vec2(z*.011,uTime*.02),2.).b); h=max(h,-1.4+wv*2.6); } vQ=vec4(g,d,wv); vP=vec3(shore(z)+d,h,z)+uOff; gl_Position=uVP*vec4(vP,1.); }`;
export const LAND_FS = `
in vec3 vP; in vec4 vQ; out vec4 o; uniform vec3 uCam,uSand,uGreen,uRock,uOff; uniform float uFogK; uniform sampler2D uLn;
${SKY}
void main(){ vec3 v=vP-uCam; float dist=length(v),hy=vP.y,d=vQ.z; vec4 t=texture(uLn,vQ.xy); vec3 N=vec3(t.x,sqrt(max(1.-dot(t.xy,t.xy),.02)),t.y); N=normalize(N); float steep=1.-N.y; vec3 w=vP-uOff;
  vec2 q=vec2(w.z,w.y*1.15+d*.6); float big=texture(uNoise,q*.0031).g, mid=texture(uNoise,q*.011+.3).g; // crowns of the trees
  vec2 cq=q*.0105; float c1=texture(uNoise,cq).b,c2=texture(uNoise,cq*2.9+.5).b, crown=c1*.55+c2*.45; vec2 e=vec2(.0035,0.); vec2 cg=vec2(texture(uNoise,cq+e.xy).b-c1,texture(uNoise,cq+e.yx).b-c1)*1.5+vec2(texture(uNoise,cq*2.9+.5+e.xy*2.).b-c2,texture(uNoise,cq*2.9+.5+e.yx*2.).b-c2)*.9;
  float rock=smoothstep(.62,.80,steep+(mid-.5)*.34+(big-.5)*.22)*smoothstep(20.,60.,hy); vec3 n=normalize(N-vec3(cg.y*N.x,cg.y*.6,cg.x)*mix(1.1,.6,rock));
  vec3 c=mix(uGreen*vec3(.55,.66,.62),uGreen*vec3(1.05,.92,.60),smoothstep(.2,.8,big*.45+mid*.25+t.a*.45-.12))*mix(.22,1.25,crown*crown*1.3); c=mix(c,uRock*mix(vec3(.75,.62,.55),vec3(1.5,1.12,.8),mid)*(.45+.8*crown),rock*.6); float sand=1.-smoothstep(3.6,5.4,hy+mid*2.2); c=mix(c,uSand*mix(.55,1.,smoothstep(.2,1.6,hy)),sand);
  float open=mix(t.a*t.a,1.,sand*.7); vec3 amb=mix(uHor,uZen,.55); c*=amb*open*(.62+.3*n.y)+uSunCol*max(dot(n,uSun),0.)*mix(t.b,1.,.03)*.62+uGreen*uSunCol*.10*(1.-open)+(amb*.45+uSunCol*vec3(.10,.13,.07))*open*(1.-max(dot(n,uSun),0.)); /* light bounced off the sea and the haze */
  float wh=d<7.?smoothstep(.12,.45,vQ.w-.25*texture(uNoise,w.zx*.09).b)*step(hy,3.):0.; wh=max(wh,smoothstep(.9,.2,abs(hy-.55+.5*mid))*step(d,16.)*.8*smoothstep(.25,.6,texture(uNoise,w.zx*.05).b)); c=mix(c,(amb*.62+uSunCol*.42)*(.7+.3*texture(uNoise,w.zx*.21).b),wh); if(d<-26.||(hy<-.05&&wh<.3)) discard;
  vec3 dn=v/dist; vec3 f=fog(c,dn,dist,uFogK*.8); f+=uSunCol*pow(max(dot(dn,uSun),0.),6.)*.05*(1.-exp(-dist*.0006)); o=vec4(f,1.); }`;
export const POST_FS = `
in vec2 uv; out vec4 o; uniform sampler2D uScene,uBloom,uNoise; uniform float uFlip,uWet,uTime,uUnder,uWhite,uFade,uAsp; uniform vec3 uGrade;
vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
${NOISE}
void main(){ vec2 p=uv; if(uFlip>.5) p.x=1.-p.x; vec2 off=vec2(0.); float lit=0.;
  if(uWet>.01){ for(int k=0;k<2;k++){ float n=k==0?9.:19.; vec2 g=uv*vec2(uAsp,1.)*n; g.y+=k==0?uTime*.22:0.; vec2 i=floor(g),r=h2(i+float(k)*17.),q=fract(g)-.2-.6*r; q.y*=k==0?.8:1.; float R=(.08+.17*r.x)*step(1.-uWet*(k==0?.5:.6),h1(i*1.7+3.)); float d=length(q); if(d<R){ float e=d/R; off+=-q/R*sqrt(1.-e*e+.001)*e*.05; lit+=(1.-e)*.0+smoothstep(.75,1.,e)*-.06+smoothstep(.4,0.,length(q/R-vec2(-.35,.4)))*.13; } } }
  if(uUnder>.01) off+=uUnder*.012*vec2(sin(uv.y*17.+uTime*3.),cos(uv.x*13.+uTime*2.3));
  p+=off; vec3 c=texture(uScene,p).rgb+texture(uBloom,p).rgb*.16; c*=1.+lit;
  if(uUnder>.01){ vec2 q=uv*vec2(uAsp,1.); float up=uv.y; vec2 wp=vec2(texture(uNoise,q*.11+vec2(0.,uTime*.05)).g,texture(uNoise,q*.13+vec2(.4,uTime*.06)).g)-.5; 
    vec3 w=mix(vec3(.002,.022,.036),vec3(.03,.30,.34),pow(up,1.7)); float ray=texture(uNoise,vec2(q.x*.16-up*.10+uTime*.012,.3+uTime*.01)).g; w+=vec3(.16,.42,.40)*ray*ray*ray*up*up*1.6;
    float n=texture(uNoise,q*.20+wp*.5+vec2(uTime*.03,-uTime*.09)).g*.6+texture(uNoise,q*.62+wp*.9+vec2(0.,-uTime*.16)).g*.4, cl=smoothstep(.50,.86,n+up*.13); w=mix(w,vec3(.26,.52,.53)*(.35+up*.95),cl*.72);
    for(int k=0;k<3;k++){ float s=14.+float(k)*15.; vec2 g=(q+wp*.18)*s; g.y-=uTime*(1.8+float(k)*1.3); vec2 i=floor(g),r=h2(i+float(k)*31.),f=fract(g)-.25-.5*r; float R=.07+.15*r.x*r.y, d=length(f)/R; w+=vec3(.42,.62,.62)*(.3+up)*step(.62-cl*.4,h1(i*1.3+7.))*(smoothstep(1.,.8,d)*(.18+.5*smoothstep(.45,1.,d)))*.8; }
    c=mix(c,w,uUnder*.95); } c+=uWhite*vec3(.95,.98,1.)*(.5+.7*texture(uNoise,uv*.5+uTime*.3).b);
  c*=uGrade; c=aces(c*.92); c=mix(c,c*c*(3.-2.*c),.22); vec2 v=uv-.5; c*=1.-dot(v,v)*.42; c=pow(c,vec3(1./2.2)); c+=(h1(gl_FragCoord.xy+fract(uTime)*61.)-.5)/255.*1.6; o=vec4(c*(1.-uFade),1.); }`;
export const BLUR_FS = `
in vec2 uv; out vec4 o; uniform sampler2D uScene; uniform vec2 uStep; uniform float uCut; void main(){ vec3 c=vec3(0.); float w=0.; for(int i=-5;i<=5;i++){ float g=exp(-float(i*i)*.09); vec3 s=texture(uScene,uv+uStep*float(i)).rgb; if(uCut>0.) s=min(max(s-uCut,0.),vec3(12.)); c+=s*g; w+=g; } o=vec4(c/w,1.); }`;
