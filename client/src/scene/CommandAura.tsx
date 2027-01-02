/**
 * Aura do Alto Comando (regras em shared/rules/npcs.ts, COMMAND_AURAS): um selo girando no chão, um véu de luz subindo e
 * faíscas. Cada comandante tem o próprio desenho. A do Grande Marechal é maior, varre o chão como um farol e tem uma
 * coroa de luz. Tudo em shader e sem luz de verdade: 3 desenhos por comandante e 4 no Marechal.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { COMMAND_AURAS, type CommandAura as Aura } from '@rules';

const KIND: Record<Aura, number> = { inverno: 0, montanha: 1, engenho: 2, horizonte: 3, farol: 4 };
const VERT = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }';
const DISC = /* glsl */ `
varying vec2 vUv; uniform float uT; uniform int uKind; uniform vec3 uA; uniform vec3 uB;
#define TAU 6.2831853
float line(float d,float w){ return smoothstep(w,w*.35,abs(d)); }
float star(vec2 p,float n,float r,float k){ float a=atan(p.y,p.x); float s=abs(fract(a/TAU*n)-.5)*2.; return length(p)-mix(r*k,r,pow(s,1.6)); }
// contorno de desenho com degrau (dente de engrenagem): engrossa onde a borda é íngreme, senão some
float edge(float d,float r){ return d/max(1.,length(vec2(dFdx(d),dFdy(d)))/max(1e-5,length(vec2(dFdx(r),dFdy(r))))); }
mat2 rot(float a){ return mat2(cos(a),-sin(a),sin(a),cos(a)); }
void main(){
  vec2 p=(vUv-.5)*2.; float r=length(p); if(r>1.) discard;
  float a=atan(p.y,p.x), g=0., h=0.;
  g+=line(r-.93,.018)+line(r-.80,.012)*.8;
  // marcas de runa entre os dois aros, girando ao contrário
  float q=fract((a-uT*.25)/TAU*24.); g+=step(.3,q)*step(q,.62)*smoothstep(.825,.84,r)*smoothstep(.905,.89,r)*.75;
  if(uKind==0){ vec2 s=p*rot(uT*.12); float k=abs(mod(atan(s.y,s.x),TAU/6.)-TAU/12.); vec2 b=r*vec2(cos(k),sin(k));
    vec2 c=r*vec2(cos(TAU/12.-k),sin(TAU/12.-k)); g+=line(c.y,.022)*step(r,.72); for(int i=1;i<4;i++){ float x=float(i)*.18+.05; g+=line((c.x-x)-c.y*.6,.02)*step(c.y,.16-float(i)*.02)*step(r,.74); } }
  else if(uKind==1){ for(int i=0;i<3;i++){ vec2 s=p*rot(uT*.07*(i==1?-1.:1.)+float(i)*.35); float k=TAU/6., t=mod(atan(s.y,s.x),k)-k*.5; g+=line(r*cos(t)-(.66-float(i)*.17),.022); } float c=fract(a/TAU*6.+sin(r*14.)*.05); g+=line(c-.5,.03)*smoothstep(.3,.36,r)*step(r,.72)*.8; }
  else if(uKind==2){ vec2 s=p*rot(uT*.3); float t=smoothstep(.42,.58,abs(fract(atan(s.y,s.x)/TAU*12.)-.5)*2.); g+=line(edge(r-mix(.56,.68,t),r),.022)+line(r-.36,.016); vec2 v=p*rot(-uT*.6); g+=line(edge(r-mix(.20,.27,smoothstep(.4,.6,abs(fract(atan(v.y,v.x)/TAU*8.)-.5)*2.)),r),.018); }
  else if(uKind==3){ float t=fract((a+uT*.35-pow(r,.7)*3.4)/TAU*9.); g+=smoothstep(.34,.0,abs(t-.5)-.02-.12*(1.-r))*smoothstep(.12,.3,r)*smoothstep(.76,.5,r)*.9; }
  else { g+=line(star(p*rot(uT*.1),8.,.70,.42),.024)+line(star(p*rot(-uT*.16),4.,.52,.34),.02)+line(r-.24,.016);
    float sweep=abs(mod(a-uT*.9,TAU/2.)-TAU/4.); h+=smoothstep(.34,0.,sweep)*smoothstep(.06,.3,r)*smoothstep(.98,.7,r)*.75; }
  float wave=fract(uT*.35); h+=smoothstep(.09,0.,abs(r-wave))*(1.-wave)*.55; h+=smoothstep(1.,.1,r)*.16;
  float al=clamp(g*.95+h,0.,1.)*smoothstep(1.,.97,r);
  gl_FragColor=vec4(mix(uA,uB,clamp(pow(g,3.)*.38+h*.12+(uKind==2?step(.5,g)*step(r,.4)*.6:0.),0.,1.)),al);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const VEIL = /* glsl */ `
varying vec2 vUv; uniform float uT; uniform vec3 uA; uniform vec3 uB; uniform float uK;
void main(){ float x=vUv.x*6.2831853, y=vUv.y; float s=sin(x*7.+uT*1.1)*.5+sin(x*13.-uT*1.7)*.3+sin(x*3.+uT*.6)*.4;
  float al=pow(1.-y,2.2)*(.16+.6*smoothstep(.1,1.,s))*smoothstep(0.,.12,y)*uK; gl_FragColor=vec4(mix(uA,uB,clamp(s*.35,0.,.5)),al);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const MOTE_V = /* glsl */ `
attribute vec4 aSeed; uniform float uT; uniform float uR; uniform float uH; uniform float uPx; varying float vA;
void main(){ float l=fract(uT*(.16+aSeed.z*.16)+aSeed.w), a=aSeed.x*6.2831853+uT*(.3+aSeed.z*.5); float r=uR*(.45+aSeed.y*.5)*(1.-l*.35);
  vec4 p=modelViewMatrix*vec4(cos(a)*r,l*uH,sin(a)*r,1.); vA=sin(l*3.14159); gl_Position=projectionMatrix*p; gl_PointSize=uPx*(.6+aSeed.z)*projectionMatrix[1][1]/-p.z; }`;
const MOTE_F = /* glsl */ `varying float vA; uniform vec3 uA; uniform vec3 uB; void main(){ float d=length(gl_PointCoord-.5); gl_FragColor=vec4(mix(uB,uA,smoothstep(.08,.3,d)),smoothstep(.5,.15,d)*vA);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const CROWN = /* glsl */ `
varying vec2 vUv; uniform float uT; uniform vec3 uA; uniform vec3 uB;
void main(){ vec2 p=(vUv-.5)*2.; float r=length(p), a=atan(p.y,p.x); float ray=pow(abs(cos(a*6.+uT*.25)),14.)*smoothstep(.98,.5,r)*smoothstep(.46,.54,r);
  float ring=smoothstep(.035,.008,abs(r-.5)), al=clamp(ring+ray*.85+smoothstep(.9,.45,r)*.10,0.,1.)*step(r,1.); gl_FragColor=vec4(mix(uA,uB,ray*.25+ring*.3),al*.9);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Fica nos pés de quem comanda. `size`: altura da pessoa (m). */
export function CommandAuraFx({ aura, size }: { aura: Aura; size: number }) {
  const top = aura === 'farol', R = size * (top ? 1.55 : 0.95), H = size * (top ? 1.35 : 0.75);
  const crown = useRef<THREE.Mesh>(null);
  const fx = useMemo(() => {
    const c = COMMAND_AURAS[aura], t = { value: 0 }, uA = { value: new THREE.Color(c.color) }, uB = { value: new THREE.Color(c.accent) };
    const make = (vertexShader: string, fragmentShader: string, extra: Record<string, THREE.IUniform> = {}) =>
      new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: { uT: t, uA, uB, ...extra }, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const n = top ? 34 : 14, motes = new THREE.BufferGeometry(), seed = new Float32Array(n * 4);
    for (let i = 0; i < seed.length; i++) seed[i] = Math.abs(Math.sin((i + 1) * 127.1) * 43758.5453) % 1;
    motes.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); motes.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
    return {
      t, motes, disc: make(VERT, DISC, { uKind: { value: KIND[aura] } }), veil: make(VERT, VEIL, { uK: { value: top ? 1.1 : 0.8 } }),
      mote: make(MOTE_V, MOTE_F, { uR: { value: R }, uH: { value: H * 1.25 }, uPx: { value: (top ? 17 : 13) * size } }), crown: make(VERT, CROWN),
    };
  }, [aura, size, top, R, H]);
  useEffect(() => () => { fx.motes.dispose(); for (const m of [fx.disc, fx.veil, fx.mote, fx.crown]) m.dispose(); }, [fx]);
  useFrame(({ camera }, dt) => { fx.t.value += Math.min(dt, 0.1); crown.current?.lookAt(camera.position); });
  return <>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]} material={fx.disc} renderOrder={2} raycast={() => null}><planeGeometry args={[R * 2, R * 2]} /></mesh>
    <mesh position={[0, H / 2 + 0.04, 0]} material={fx.veil} renderOrder={3} raycast={() => null}><cylinderGeometry args={[R * 0.9, R * 0.78, H, 40, 1, true]} /></mesh>
    <points geometry={fx.motes} material={fx.mote} frustumCulled={false} renderOrder={4} raycast={() => null} />
    {top && <mesh ref={crown} position={[0, size * 0.93, 0]} material={fx.crown} renderOrder={1} raycast={() => null}><planeGeometry args={[size * 1.25, size * 1.25]} /></mesh>}
  </>;
}
