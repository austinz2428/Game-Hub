// Skin, cloth, hair and the board.
import { SKY, SHADOW } from './shaders.js';
// uKind: 0 rash vest and shorts (and shins), 1 skin, 2 hair, 3 eyes, 4 board, 5 bare feet, 6 leash, 7 ankle cuff
export const BODY_VS = `
layout(location=0) in vec3 aPos; layout(location=1) in vec4 aNor; layout(location=2) in vec2 aUv; layout(location=3) in uvec4 aJi; layout(location=4) in vec4 aJw;
uniform mat4 uVP; uniform mat4 uB[22]; uniform float uFit; uniform int uKind; out vec3 vP,vN,vR; out vec2 vU; flat out int vPart;
void main(){ mat4 m=uB[aJi.x]*aJw.x+uB[aJi.y]*aJw.y+uB[aJi.z]*aJw.z+uB[aJi.w]*aJw.w; float w=aJw.x+aJw.y+aJw.z+aJw.w; vec3 p=aPos; vPart=0;
  if(uFit>.5){ // the clothes were cut loose: draw them in to a wet rash vest and boardshorts
    if(aUv.y>.5){ vPart=1; vec3 S=vec3(sign(p.x)*.198,1.462,.022), D=vec3(sign(p.x)*.656,-.755,0.), d=p-S; float s=dot(d,D), slv=smoothstep(.0,.06,s)*step(.19,abs(p.x))*step(1.2,p.y);
      p-=aNor.xyz*mix(.011,.0,smoothstep(1.38,1.47,p.y))*(1.-slv); float hem=smoothstep(1.10,.96,p.y); p.xz=mix(p.xz,vec2(p.x*.86,.028+(p.z-.028)*.86),hem);
      vec3 a=D*s+vec3(-.0045*sign(p.x),-.004,-.004), r=d-a; float R=length(r); if(slv>0.) p=mix(p,S+a+r/max(R,1e-4)*(.0525+.10*(R-.0525)),slv); }
    else if(aUv.x<.7){ vPart=2; float leg=smoothstep(.93,.84,p.y), t=clamp((.98-p.y)/.42,0.,1.); vec2 c=vec2(sign(p.x)*mix(.108,.146,t),.040); p.xz=mix(p.xz,c+(p.xz-c)*vec2(.93,.90),leg); p-=aNor.xyz*mix(.007,.002,leg); }
    else vPart=3; }
  if(uKind==1&&p.y>1.6){ float sc=smoothstep(1.735,1.765,p.y+.35*(.08-p.z)); p-=aNor.xyz*.005*sc; } // the scalp stays under the hair
  if(uKind==2&&p.z<.115) p+=aNor.xyz*.002;
  vec4 q=m*vec4(p,1.)/w; vP=q.xyz; vN=mat3(m)*aNor.xyz; vU=vec2(aUv.x,1.-aUv.y); vR=aPos; gl_Position=uVP*vec4(q.xyz,1.); }`;
export const RIGID_VS = `
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec2 aUv; uniform mat4 uVP,uM,uM2; uniform int uKind; uniform vec3 uL[3]; out vec3 vP,vN,vR; out vec2 vU; flat out int vPart;
void main(){ vPart=0; vU=aUv; vR=aPos; if(uKind==6){ float t=aPos.z,k=1.-t; vec3 c=uL[0]*k*k+uL[1]*2.*k*t+uL[2]*t*t, d=normalize((uL[1]-uL[0])*k+(uL[2]-uL[1])*t+vec3(1e-4)); vec3 a=normalize(cross(d,abs(d.y)<.9?vec3(0.,1.,0.):vec3(1.,0.,0.))),b=cross(a,d); vN=a*aPos.x+b*aPos.y; vP=c+vN*.0034; }
  else { mat4 m=uM; if(uKind==5||uKind==7) m=uM+(uM2-uM)*smoothstep(.085,.150,aPos.y); vec4 q=m*vec4(aPos,1.); vP=q.xyz; vN=mat3(m)*aNor; } // the ankle bends between foot and shin
  gl_Position=uVP*vec4(vP,1.); }`;
export const BODY_FS = `
in vec3 vP,vN,vR; in vec2 vU; flat in int vPart; out vec4 o; uniform vec3 uCam,uTint,uC1,uC2,uScat; uniform sampler2D uMap; uniform int uKind; uniform float uFogK,uDim;
${SKY}${SHADOW}
float D(float a,float r){ float d=a*a*(r*r-1.)+1.; return r*r/(3.14159*d*d); }
float V1(float a,float r){ float k=(r+1.)*(r+1.)/8.; return 1./(a*(1.-k)+k); }
float ns(vec2 p){ return texture(uNoise,p).g; }
// tilt the normal by a height given in metres
vec3 bump(vec3 N,float h){ vec3 a=dFdx(vP),b=dFdy(vP),r1=cross(b,N),r2=cross(N,a); float d=dot(a,r1); vec3 g=sign(d)*(dFdx(h)*r1+dFdy(h)*r2); return normalize(abs(d)*N-g); }
// a painted line of half width w, d metres away, that fades instead of breaking up when it is thinner than a pixel
float line(float d,float w){ float p=max(fwidth(d),1e-5), e=max(w,p*.6); return clamp((e-d)/p+.5,0.,1.)*min(1.,w/e); }
void main(){ vec3 Vw=normalize(uCam-vP),N=normalize(vN),t3; if(uKind<4&&!gl_FrontFacing) N=-N; vec4 t; vec3 c; float rough=.5,sss=0.,film=0.,frou=.16,hair=0.; float far=length(uCam-vP), near=1.-smoothstep(5.,14.,far);
  float wetn=ns(vec2(vR.x+vR.z*.7,vR.y)*2.1);
  if(uKind==0){ float ang=atan(vR.x-sign(vR.x)*.13,vR.z-.03);
    if(vPart==1){ if(vR.y<.978) discard; // rash vest, tucked in
      float ax=abs(vR.x), s=dot(vec2(ax-.198,vR.y-1.462),vec2(.656,-.755)); c=uC1; float yk=vR.y+.16*ax, band=smoothstep(1.302,1.304,yk)*smoothstep(1.352,1.350,yk), pin=smoothstep(1.286,1.288,yk)*smoothstep(1.294,1.292,yk); if(s<.03||ax<.19) c=mix(c,uC2,max(band,pin));
      float se=s+.47*dot(vec2(ax-.198,vR.y-1.462),vec2(.755,.656)); float cuff=smoothstep(.103,.105,se)*step(.19,ax)*step(1.2,vR.y); c=mix(c,uC2,cuff);
      vec2 q=vec2(vR.x+vR.z*.6,vR.y); float w=ns(q*vec2(1.1,2.6))*.006+ns(q*vec2(3.2,5.)+.3)*.0018; w*=1.+1.3*smoothstep(1.2,1.0,vR.y); N=bump(N,w*near*.8); rough=.58; film=.55; frou=.30; c*=.80+.14*ns(q*1.7+.5); }
    else if(vPart==2){ if(vR.y>.9995) discard; float side=abs(vR.x)-.14, ln=vR.y+.055*sin(ang*1.+vR.y*4.); c=uC2; float a=smoothstep(.700,.704,ln)*smoothstep(.752,.748,ln), b=smoothstep(.684,.687,ln)*smoothstep(.694,.691,ln); c=mix(c,uC1,max(a,b)); c=mix(c,uC2*.45,smoothstep(.965,.967,vR.y)); float hemS=smoothstep(.0016,.0006,abs(vR.y-.652)); c*=1.-.3*hemS*near;
      if(vR.z>.08&&abs(vR.x)<.02&&vR.y>.93){ float l=smoothstep(.003,.0018,abs(abs(vR.x)-.006-(.985-vR.y)*.12)); c=mix(c,vec3(.8),l*near); }
      vec2 q=vec2(ang*.13,vR.y); float w=ns(q*vec2(4.,1.4))*.011+ns(q*vec2(7.,3.)+.4)*.0012; N=bump(N,w*near*.8); rough=.62; film=.45; frou=.32; c*=.78+.2*ns(q*2.3); }
    else { if(vR.y<.150) discard; c=texture(uMap,vec2(.175+.045*sin(ang),mix(.645,.66,clamp((vR.y-.13)/.34,0.,1.)))).rgb*uTint*vec3(1.08,1.12,1.0); sss=1.; } }
  else if(uKind==1){ float ax=abs(vR.x); // skin that the clothes hide
    if(vR.y<1.6){ if(ax<.19&&vR.y>1.35&&vR.y<1.552-.42*vR.z) discard; if(ax>.18&&dot(vec2(ax-.198,vR.y-1.462),vec2(.656,-.755)+.47*vec2(.755,.656))<.122) discard; if(vR.y>.69&&vR.y<.9) discard; }
    c=texture(uMap,vU).rgb*uTint; sss=1.; if(vR.y<.9) c*=mix(vec3(1.25,1.42,1.5),vec3(1.12,1.2,1.2),smoothstep(.45,.62,vR.y)); }
  else if(uKind==2){ t=texture(uMap,vU); if(t.a<.42) discard; float a1=atan(vR.x,vR.z-.02); float st=ns(vec2(a1*2.3+vR.y*.6,vR.y*.35))*.6+ns(vec2(a1*6.1,vR.y*.8))*.4; c=min(t.rgb,vec3(.42))*uTint*(.42+.75*st); rough=.62; hair=vR.y>1.75||vR.z<.10?1.:0.; if(hair>0.) N=normalize(N+cross(N,vec3(0.,1.,0.))*(st-.5)*1.1); }
  else if(uKind==3){ t=texture(uMap,vU); c=t.rgb*.85; rough=.2; film=1.; frou=.07; }
  else if(uKind==4){ float x=abs(vR.x),z=vR.z,deck=smoothstep(.52,.60,vU.x); if(vU.y>.5){ c=mix(uC2,uC1*.25,.25); rough=.25; film=1.; frou=.09; }
    else { c=uC1; c=mix(c,uC2,line(abs(x-(.085+.035*z)),.0125)*step(-.42,z)*step(z,.70)); float tip=z+x*.55; c=mix(c,uC2,smoothstep(.780,.783,tip)); c=mix(c,uC2,line(abs(tip-.765),.004)); c=mix(c,uC2,smoothstep(-1.12,-1.123,z-x*.4)); c=mix(c,vec3(.30,.20,.11),line(x,.0022)*.85); rough=.34; film=1.; frou=.08;
      if(deck>0.){ float wx=smoothstep(.80,.55,abs(z+.06))*smoothstep(.235,.17,x), n=ns(vR.xz*7.)*.6+texture(uNoise,vR.xz*19.).b*.5, lump=smoothstep(.42,.72,n)*wx*deck; // rubbed wax: matt, a little cloudy
        c=mix(c,c*.72+vec3(.20,.195,.175),lump*.55); rough=mix(rough,.72,wx*deck); film=mix(film,.18,wx*deck); if(near>0.) N=bump(N,lump*.0006*(1.-smoothstep(1.5,5.,far)));
        if(z<-.40&&z>-.80&&x<.150-.10*max(0.,-.70-z)){ vec2 g=abs(fract(vec2(vR.x,z+vR.x*0.)*38.)-.5); float gr=smoothstep(.40,.34,max(g.x,g.y))*step(.012,abs(abs(x)-.052)); c=vec3(.028)+.030*gr; c=mix(c,uC2*.5,smoothstep(.006,.003,abs(z+.60))); rough=.8; film=.15; N=bump(normalize(vN),gr*.0016*near); } } } }
  else if(uKind==5){ c=uTint; float cr=0.; if(vR.z>.112&&vR.y>.006) { float ax=abs(vR.x); for(int i=0;i<4;i++){ float g=.1835+float(i)*.0163-(i==0?.0:.0)-.0009*float(i*i); cr=max(cr,smoothstep(.0028,.0006,abs(ax-g))*smoothstep(.125-.007*float(i),.145-.008*float(i),vR.z)); } } c*=1.-.45*cr; c=mix(c,c*vec3(1.12,.95,.92),smoothstep(.13,.16,vR.z)); c=mix(c,c*.45+vec3(.26,.18,.15)*max(uTint.r*1.8,.35),smoothstep(.4,.8,vU.x)*.8); sss=1.; }
  else if(uKind==6){ c=mix(vec3(.75),uC2,.6); rough=.3; film=1.; } else { c=vec3(.035); rough=.7; film=.3; }
  if(sss>0.){ rough=.46; film=.45+.45*wetn; frou=mix(.36,.24,wetn); c*=.94+.12*ns(vec2(vR.x+vR.z,vR.y)*3.); }
  float sh=shade(vP+normalize(vN)*(uKind==0?(gl_FrontFacing?.024:-.024):.013)); vec3 H=normalize(Vw+uSun); float nl=dot(N,uSun),l=max(nl,0.)*sh*uDim, nh=max(dot(N,H),0.), nv=max(dot(N,Vw),.03); vec3 skyA=mix(uHor,uZen,.45), up=mix(skyA*.95,uScat*skyA*.42+uHor*.13,.5-.5*N.y); vec3 amb=up*mix(.55,1.,uDim);
  // under the arms and between the legs less sky gets in
  float ao=1.; if(uKind<2||uKind==5) ao=.72+.28*smoothstep(-.6,.5,N.y); if(uKind==4&&vU.x<.5) ao=.85;
  float fill=uKind<3||uKind==5?1.25:.85; vec3 r=c*(amb*fill*ao+uSunCol*l*.80);
  if(sss>0.){ float wr=clamp((nl+.35)/1.35,0.,1.)-max(nl,0.); r+=c*vec3(1.,.36,.20)*uSunCol*wr*.42*mix(.45,1.,sh)*uDim; }
  if(uKind==0&&vPart!=3) r+=c*uSunCol*max(0.,-nl)*.05*uDim; // light through thin cloth
  float fr=pow(1.-nv,5.); vec3 R=reflect(-Vw,N); vec3 e=mix(uScat*uHor*.45,skyBase(vec3(R.x,max(R.y,.0),R.z)),smoothstep(-.15,.12,R.y))*mix(.5,1.,uDim)*ao;
  r+=mix(up,e,.35)*(.03+.25*fr)*(1.-rough*.7)*ao*mix(.5,1.,uDim); r+=uSunCol*D(nh,rough*rough)*l*.04*V1(nv,rough)*.8;
  if(film>0.){ float ff=.03+.75*fr*(1.-frou); r=r*(1.-ff*film)+e*ff*film*(1.-frou*.9); r+=uSunCol*min(D(nh,frou*frou),30.)*l*.035*V1(nv,frou)*film; }
  if(hair>0.){ vec3 T=normalize(cross(N,cross(vec3(.05,1.,.1),N))+N*(ns(vU*7.)-.5)*.5); float th=dot(T,H), sp=pow(max(0.,1.-th*th),34.); r+=uSunCol*sp*l*(c*1.1+.006); r+=c*uSunCol*pow(1.-nv,3.)*.25*sh*uDim; }
  o=vec4(fog(r,-Vw,far,uFogK),1.); }`;
export const DEPTH_FS = 'void main(){}';
