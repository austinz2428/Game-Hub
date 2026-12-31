// Drops, torn sheets and mist, all drawn as point sprites.
// aPos: place, radius in metres. aA: opacity, kind (0 drop, 1 mist, 2 sheet) + .25 + .74 x how far to pull it to the camera (below nought: push it away), seed + age, velocity packed 3x8 bits.
import { SKY } from './shaders.js';
export const SPRAY_VS = `
layout(location=0) in vec4 aPos; layout(location=5) in vec4 aA; uniform mat4 uVP; uniform float uPx; uniform vec3 uCam,uSun;
flat out float vA,vK,vSeed,vAge,vR; flat out vec2 vAx; flat out vec3 vCap,vSunV,vDir;
void main(){
  vec3 X=vec3(uVP[0].x,uVP[1].x,uVP[2].x), Y=vec3(uVP[0].y,uVP[1].y,uVP[2].y), F=vec3(uVP[0].w,uVP[1].w,uVP[2].w); float sx=length(X),sy=length(Y); X/=sx; Y/=sy;
  gl_Position=uVP*vec4(aPos.xyz,1.); float w=gl_Position.w; vK=floor(aA.y); float pull=(fract(aA.y)-.25)/.74; if(pull<0.) pull*=3.; vSeed=floor(aA.z)*.0137; vAge=fract(aA.z); vR=aPos.w; vDir=normalize(aPos.xyz-uCam);
  float k=aA.w; vec3 v; v.x=mod(k,256.); k=floor(k/256.); v.y=mod(k,256.); v.z=floor(k/256.); v=(v-128.)*.25;
  vec2 s=vec2(dot(v,X),dot(v,Y))-gl_Position.xy/vec2(sx,sy)/max(w,.1)*dot(v,F); float sp=length(s); vAx=sp>.05?s/sp:vec2(1.,0.);
  vSunV=vec3(dot(uSun,X),dot(uSun,Y),-dot(uSun,normalize(F)));
  float pm=.5*uPx/max(w,.05), size; vA=aA.x;
  if(vK<.5){ // a drop, smeared along its path while the shutter is open
    float hw=aPos.w*pm, st=min(sp*.0036*pm,15.)*(.6+.8*fract(vSeed*7.3)); float thin=min(1.,hw/.62); vA*=thin*thin*smoothstep(1.4,4.2,w)/(1.+.05*st); hw=clamp(hw,.62,2.); vCap=vec3(hw,st,hw+st+1.); size=2.*vCap.z;
  } else { size=2.*aPos.w*pm; vA*=smoothstep(.7,2.4,w/max(aPos.w,.45))*min(1.,size/3.); size=clamp(size,2.,900.); vCap=vec3(size*.5); }
  gl_PointSize=size;
  if(abs(pull)>.01&&w>.5){ float q=min(aPos.w*pull*1.1,w*.5); vec4 g=uVP*vec4(aPos.xyz-vDir*q,1.); gl_Position.z=g.z/g.w*w; } // no hard line where mist meets the water
  if(vA<.003) gl_Position=vec4(2.,2.,2.,1.);
}`;
export const SPRAY_FS = `
flat in float vA,vK,vSeed,vAge,vR; flat in vec2 vAx; flat in vec3 vCap,vSunV,vDir; out vec4 o;
${SKY}
float ss(float a,float b,float x){ return smoothstep(a,b,x); }
uniform sampler2D uDepth; // what is already drawn, so mist can thin out before it touches it
float far(float z){ return .24*6000./(6000.12-(z*2.-1.)*5999.88)*.5; }
float soft(){ return ss(0.,1.,(far(texelFetch(uDepth,ivec2(gl_FragCoord.xy),0).r)-far(gl_FragCoord.z))/(.12+vR*.55)); }
void main(){
  vec2 p=(gl_PointCoord*2.-1.)*vec2(1.,-1.); float r=dot(p,p); vec2 l=vec2(dot(p,vAx),dot(p,vec2(-vAx.y,vAx.x)));
  float mu=max(dot(vDir,uSun),0.), fw=pow(mu,5.); vec3 amb=mix(uHor,uZen,.42), c; float a;
  if(vK<.5){ vec2 q=l*vCap.z; float d=length(vec2(max(abs(q.x)-vCap.y,0.),q.y))/(vCap.x*(1.-.5*l.x*l.x*step(1.,vCap.y))); a=(1.-ss(.45,1.25,d))*(1.-.55*abs(l.x)); if(a<.01) discard; c=amb*.62+uSunCol*(.15+.03*fract(vSeed*17.)+.30*fw); o=vec4(c,a*vA); return; }
  if(r>1.) discard; float e=1.-r; vec2 off=vec2(vSeed*3.17,vSeed*1.73); 
  if(vK>1.5){ // a sheet of water tearing into strings and beads
    vec2 m=l*vR; float s1=texture(uNoise,vec2(m.x*.10,m.y*.55)+off).r, s2=texture(uNoise,vec2(m.x*.32,m.y*.95)+off*1.7).a, g=texture(uNoise,vec2(m.x*.75,m.y*1.5)+off*2.3,-.5).r;
    float n=s1*.55+s2*.55+g*.42, th=mix(.50,.86,ss(0.,.8,vAge)); a=ss(th-.03,th+.33,n+e*.22-.08)*ss(0.,.55,e); a=(a*.88+.12*e*e*(1.-vAge)*s2)*soft(); if(a*vA<.004) discard;
    c=amb*(.52+.25*n)+uSunCol*(.10+.12*n+.26*fw*(1.-.5*a)); o=vec4(c,a*vA); return; }
  // mist: billows cut out of noise, lit from the sun's side
  vec2 q=l*vec2(.62,1.)*sqrt(vR)*.12+off, sd=vec2(dot(vSunV.xy,vAx),dot(vSunV.xy,vec2(-vAx.y,vAx.x)))*.03; 
  float b1=texture(uNoise,q).b, b2=texture(uNoise,q*2.7+.3).b, b3=texture(uNoise,q*4.6+.7).a, n=b1*.50+b2*.27+b3*.30; float n2=texture(uNoise,q+sd).b*.50+texture(uNoise,(q+sd*.6)*2.7+.3).b*.27+.15;
  float th=.36+.26*vAge, D=n-th-(1.-e)*.34; a=ss(0.,.30,D)*ss(0.,.45,e)*soft(); if(a*vA<.003) discard;
  float li=clamp(.50+(n-.0-n2)*1.9+dot(p,vSunV.xy)*.42+vSunV.z*.10,0.,1.); li=li*li*(3.-2.*li);
  c=amb*mix(.52,.86,li)+uSunCol*(.02+.23*li+.20*fw*(1.-.65*a)); o=vec4(c,a*vA);
}`;
