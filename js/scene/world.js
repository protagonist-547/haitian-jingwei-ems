/** 海面使用长涌浪位移和两组平移的短波法线。近笼处降低混浊度，水下叠加深度雾。 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { pens } from '../sim/farm.js';

/** 周期性分形噪声。把坡度、白沫和波峰打包到同一纹理，避免每个像素反复求噪声。 */
function rippleMap() {
  const n = 512, height = new Float32Array(n * n);
  let seed = 23;
  for (let f = 4; f <= n; f *= 2) {
    const grid = Float32Array.from({ length: f * f }, () => ((seed = Math.imul(16807, seed) >>> 0) / 4294967296 - .5));
    const sample = (i,j) => grid[(j % f) * f + i % f];
    const amp = 1 / Math.pow(f, .87);
    for (let y=0;y<n;y++) for (let x=0;x<n;x++) {
      const u=x/n*f,v=y/n*f,i=Math.floor(u),j=Math.floor(v);
      const a=(u-i)**2*(3-2*(u-i)),b=(v-j)**2*(3-2*(v-j));
      height[x+y*n]+=amp*((1-b)*((1-a)*sample(i,j)+a*sample(i+1,j))+b*((1-a)*sample(i,j+1)+a*sample(i+1,j+1)));
    }
  }
  const bytes = new Uint8ClampedArray(n*n*4);
  const h = (x,y) => height[((x+n)%n)+((y+n)%n)*n];
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const k=(x+n*y)*4;
    bytes[k]=128+(h(x+1,y)-h(x-1,y))*9400;
    bytes[k+1]=128+(h(x,y+1)-h(x,y-1))*9400;
    bytes[k+2]=126+h(x,y)*600;
    bytes[k+3]=128+(h(x,y)-h(x+6,y-5))*4500;
  }
  const tex=new THREE.DataTexture(new Uint8Array(bytes.buffer),n,n);
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
  tex.generateMipmaps=true; tex.minFilter=THREE.LinearMipmapLinearFilter;
  tex.magFilter=THREE.LinearFilter; tex.needsUpdate=true;
  return tex;
}

const oceanVS = `
uniform float t, amplitude, gale;
varying vec3 P;
varying vec2 slope;
void main(){
  vec3 p=position;
  vec2 q=vec2(p.x,-p.y);
  vec3 a=vec3(.22*q.x+.12*q.y+t*.9,.095*q.x-.38*q.y+t*1.3,-.54*q.x+.33*q.y+t*1.65);
  vec3 k=amplitude*vec3(.42,.25,.13);
  p.z=dot(k,sin(a));
  slope=vec2(dot(cos(a)*k,vec3(.22,.095,-.54)),dot(cos(a)*k,vec3(.12,-.38,.33)));
  // 风暴涌浪沿主浪向叠加三列角度接近的波，避免三个固定相位相交成规则的点阵。
  if(gale>0.){
    vec3 h=vec3(.159*q.x+.060*q.y+.96*t,.235*q.x+.076*q.y+1.23*t,.36*q.x+.216*q.y+1.46*t);
    vec3 v=amplitude*vec3(.23,.12,.091);
    p.z=.69*p.z+dot(v,sin(h));
    slope=.69*slope+vec2(dot(v*cos(h),vec3(.159,.235,.36)),dot(v*cos(h),vec3(.060,.076,.216)));
  }
  vec4 w=modelMatrix*vec4(p,1.); P=w.xyz;
  gl_Position=projectionMatrix*viewMatrix*w;
}`;
const oceanFS=`
uniform sampler2D map;
uniform float t, night, amplitude, storm, gale, tracing;
uniform vec2 centers[6];
uniform vec4 work[6];
varying vec3 P;
varying vec2 slope;
float hex(vec2 v) { v=abs(v); return max(v.y, dot(v,vec2(.8660254,.5))); }
void main(){
  vec2 q=P.xz;
  vec3 v=normalize(cameraPosition-P);
  vec4 a=texture2D(map,q*vec2(.022,.046)+t*vec2(.008,-.009));
  vec4 b=texture2D(map,q.yx*vec2(.063,.043)+t*vec2(-.012,.014));
  vec4 c=texture2D(map,q*vec2(.136,.228)+t*vec2(-.038,-.019));
  vec2 grad=(a.rg-.5)*.46+(b.gr-.5)*.29+(c.rg-.5)*.23;
  vec3 n=normalize(vec3(-slope.x+grad.x,1.,-slope.y+grad.y));
  vec3 r=reflect(-v,n);
  if(cameraPosition.y<0.){
    float light=pow(max(dot(-v,normalize(vec3(-.34,1.,-.1))),0.),8.);
    vec3 col=mix(vec3(.012,.192,.33),vec3(.34,.82,.88),clamp(.3*a.b+.4*b.b+light*(.25+a.a),0.,1.));
    gl_FragColor=vec4(col*(1.-night*.67)*(1.-storm*.32),.97);return;
  }
  float dist=length(cameraPosition-P);
  float f=pow(1.-clamp(dot(n,v),0.,1.),3.);
  vec3 sun=normalize(vec3(-.49,.64,-.7));
  float glint=max(dot(r,sun),0.);
  float spec=.1*pow(glint,10.)+.36*pow(glint,100.)+.83*pow(glint,480.);
  float edge=1000.;
  // 回水落点与曝气区共用笼内坐标，直接在起伏的海面上生成泡沫。
  vec2 local=vec2(0.);
  vec2 operation=vec2(0.);
  // 外海像素无需比较六个网箱的局部作业坐标，水面反射仍逐像素计算。
  if(abs(q.x)<54. && abs(q.y)<58.)for(int i=0;i<6;i++){
    vec2 d=q-centers[i];
    float e=hex(d);
    if(e<edge){
      edge=e;
      local=mat2(work[i].x,work[i].y,-work[i].y,work[i].x)*d;
      operation=work[i].zw;
    }
  }
  float pool=1.-smoothstep(8.2,16.7,edge+grad.x);
  float shadow=1.-smoothstep(0.,4.5,min(abs(edge-15.6),hex(q)-16.5));
  float contact=abs(edge-15.4+grad.x*2.);
  vec2 buoy=vec2(abs(abs(q.x)-5.6)-2.8,q.y-56.75);
  if(abs(q.x)<11.6) contact=min(contact,abs(length(buoy)-2.15+grad.y*1.25));
  contact=min(contact,abs(length(vec2(abs(q.x)-46.4,q.y+44.5))-2.82+grad.x));
  float foam=(1.-smoothstep(.08,1.65,contact)) * smoothstep(.44,.79,.55*c.a+.45*a.a);
  foam+=smoothstep(.65,1.,P.y*.29+a.a*.44+c.a*.25)*.7;
  if(edge<14.5){
    vec2 turbulence=local+grad*.86;
    float plume=length(vec2(abs(turbulence.x)-4.,max(abs(turbulence.y+1.39)-1.79,0.)));
    vec2 impact=turbulence-vec2(5.93,12.89-.915*operation.y);
    float turbulenceMask=smoothstep(.41,.82,.55*c.a+.25*b.a+.20*a.a);
    float swell=1.-smoothstep(.15,1.21*max(.1,operation.x),plume);
    float flux=(1.-smoothstep(.16,.98,length(impact)))*min(1.,operation.y);
    foam+=(.18+.83*turbulenceMask)*clamp(flux*1.6+swell*operation.x,0.,1.);
    foam+=.13*turbulenceMask*(1.-smoothstep(.68,1.67,plume))*operation.x;
  }
  float m=.49*a.b+.25*b.b+.26*c.b;
  vec3 col=mix(vec3(.015,.15,.22),vec3(.045,.38,.46),m+.2*P.y);
  col+=vec3(.008,.143,.115)*pool;
  col+=vec3(.25,.51,.6)*(.7*grad.x+.5*grad.y+.18*b.a-.09);
  col=mix(col,vec3(.56,.78,.86),clamp(f*.98,0.,1.));
  float nearDeck=1.-smoothstep(12.,30.,dist);
  col=mix(col,vec3(.046,.364,.451),.22*nearDeck);
  col*=1.-(.62-.21*nearDeck)*shadow;
  // 甲板近景减弱细碎反光，远处保留原有波峰亮度。
  col+=spec*(1.-.38*nearDeck)*(1.-.6*tracing)*vec3(1.,.98,.89)*(1.-.96*shadow)*(1.-storm*.73)*(1.-pool*.72);
  // 雨幕压低远处的反差。阵风时用实际波面高度驱动破碎白浪，网箱内保留可读的回水泡沫。
  if(storm>0.){
    float gray=dot(col,vec3(.22,.68,.1));
    float rain=storm-gale;
    col=mix(col,gray*vec3(.77,.96,1.13),.49*rain+.21*gale);
    col*=1.-.32*storm;
    col=mix(col,vec3(.36,.45,.52),rain*smoothstep(72.,355.,dist)*.68);
    float crest=P.y*.45+.42*a.a+.14*b.b+.30*c.a;
    float spray=smoothstep(.54,.91,crest);
    foam+=gale*spray*(.27+.28*b.a)*(1.-.8*pool)*(1.-nearDeck*.65);
  }
  col+=foam*vec3(.81,.93,.98)*(1.-nearDeck*.53);
  col=mix(col,mix(vec3(.53,.73,.8),vec3(.41,.5,.55),storm),smoothstep(149.,492.,dist)*.78);
  col=mix(col,col*vec3(.27,.34,.47),night);
  // 追踪电路时只收敛水面高光，海况、设备颜色和物理时钟保持一致。
  col*=1.-vec3(.40,.245,.145)*tracing;
  gl_FragColor=vec4(col, .94-.25*pool-.04*shadow);
}`;

// 几面棚灯映入机柜金属和铜排。环境贴图完全在本地生成。
function studioLight(renderer) {
  const room=new THREE.Scene();
  const shell=new THREE.Mesh(new THREE.BoxGeometry(20,16,20),new THREE.MeshBasicMaterial({color:'#617b8b',side:THREE.BackSide}));
  room.add(shell);
  for(const [x,y,z,w,h,d,power] of [[-6,5,0,.2,4,8,3],[0,6,0,11,.15,6,2.3],[0,1,7,6,6,.1,1.75],[6,0,2,.15,10,1.43,4.2],[0,1,-7,9,2,.2,2.1]]){
    const lamp=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),new THREE.MeshBasicMaterial({color:new THREE.Color(power,power*.98,power*.97)}));
    lamp.position.set(x,y,z);room.add(lamp);
  }
  const gen=new THREE.PMREMGenerator(renderer);
  const tex=gen.fromScene(room,.018).texture;
  room.traverse(o=>{o.material?.dispose();o.geometry?.dispose();});
  gen.dispose();return tex;
}

/** 水下散射。方向相关的光柱、海雪与深度雾使用同一自然秒时钟。 */
function seaLight(scene,uniforms) {
  const rays=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({
    depthTest:false,depthWrite:false,transparent:true,blending:THREE.AdditiveBlending,uniforms,
    vertexShader:`varying vec2 uv0;void main(){uv0=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:`uniform float t,night,storm;uniform sampler2D map;varying vec2 uv0;
      void main(){
        vec2 p=uv0;float h=1.-p.y;
        float v=(p.x-.38)/(1.+h*.85);
        float a=texture2D(map,vec2(v*1.25+t*.012,.43+t*.014)).b;
        float b=texture2D(map,vec2(v*3.8-t*.011,.86+t*.008)).b;
        float light=pow(.64*a+.36*b,3.)*1.75;
        gl_FragColor=vec4(vec3(.42,.89,1.),(.013+light*.83)*pow(1.-h,1.78)*(1.-night*.86)*(1.-.68*storm));
      }`
  }));
  rays.frustumCulled=false;rays.renderOrder=9;scene.add(rays);
  const pts=new THREE.BufferGeometry(),v=[];
  for(let i=0;i<950;i++){
    v.push(Math.sin(i*341.43)*14,Math.sin(i*201.62)*9,Math.cos(i*741.32)*14);
  }
  pts.setAttribute('position',new THREE.Float32BufferAttribute(v,3));
  const dust=new THREE.Points(pts,new THREE.PointsMaterial({color:'#d6ffff',size:.022,transparent:true,opacity:.32,depthWrite:false}));
  scene.add(dust);
  return (isDive,camera,t)=>{
    rays.visible=dust.visible=isDive;
    dust.position.copy(camera.position);dust.position.y+=Math.sin(.34*t);
    dust.rotation.y=t*.025;
  };
}

// 雨丝在平台上方的三维空间中下落，投影、前后遮挡和长短随镜头变化。
// 降雨量仅作场景示意。水平位移按风向和风速积分，暂停推演时雨滴与波面一同静止。
function makeRain(scene,uniforms){
  const g=new THREE.BufferGeometry(),vertices=[],tails=[];
  let state=29;
  const random=()=>((state=Math.imul(state,16807)>>>0)/4294967296);
  for(let i=0;i<4600;i++){
    const x=(random()-.5)*224,y=random()*76,z=(random()-.5)*224;
    const trail=.052+random()*.052;
    vertices.push(x,y,z,x,y,z);
    tails.push(0,trail);
  }
  g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  g.setAttribute('tail',new THREE.Float32BufferAttribute(tails,1));
  const rain=new THREE.LineSegments(g,new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms,
    vertexShader:`uniform vec2 drift,breeze;
      uniform float t,night,tracing;
      attribute float tail;
      varying float opacity;
      void main(){
        vec3 p=position;
        p.xz=mod(p.xz+drift+112.,224.)-112.;
        p.y=mod(p.y-t*11.,76.);
        vec3 direction=vec3(breeze.x,-11.,breeze.y);
        p-=direction*tail;
        vec4 pos=viewMatrix*vec4(p,1.);
        float edge=1.-smoothstep(82.,112.,max(abs(p.x),abs(p.z)));
        opacity=(tail>0.?.026:.235)*edge*smoothstep(2.,18.,-pos.z)*(1.-.65*tracing)*(1.-.68*night);
        gl_Position=projectionMatrix*pos;
      }`,
    fragmentShader:`varying float opacity;
      void main(){gl_FragColor=vec4(.78,.89,.95,opacity);}`
  }));
  rain.renderOrder=5;scene.add(rain);
  return rain;
}

/** 透视镜头始终以两侧面板之间的空白区为中心。 */
export function createWorld(container) {
  const scene=new THREE.Scene();
  const camera=new THREE.PerspectiveCamera(39,innerWidth/innerHeight,.12,1600);
  const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.5)); renderer.setSize(innerWidth,innerHeight);
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping; renderer.toneMappingExposure=1.12;
  renderer.shadowMap.enabled=true; renderer.shadowMap.type=THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate=false; renderer.shadowMap.needsUpdate=true;
  container.append(renderer.domElement);
  const labels=new CSS2DRenderer(); labels.domElement.className='labels';labels.setSize(innerWidth,innerHeight);
  container.append(labels.domElement);
  const controls=new OrbitControls(camera,renderer.domElement);
  controls.enableDamping=true; controls.dampingFactor=.095;controls.enablePan=false;
  controls.maxPolarAngle=Math.PI*.58; controls.minDistance=5; controls.maxDistance=340;
  const ambient=new THREE.HemisphereLight('#d7f2ff','#44778c',1.85);scene.add(ambient);
  const sun=new THREE.DirectionalLight('#fff1dc',3.05);sun.position.set(-68,110,42);
  sun.castShadow=true;
  Object.assign(sun.shadow.camera,{left:-68,right:68,top:68,bottom:-68,near:5,far:230});
  sun.shadow.mapSize.set(2048,2048);sun.shadow.normalBias=.045;sun.shadow.bias=-.00017;
  scene.add(sun);
  const rim=new THREE.DirectionalLight('#87deff',1.4);rim.position.set(12,35,-68);scene.add(rim);
  const uniforms={t:{value:0},tracing:{value:0},amplitude:{value:.5},night:{value:0},storm:{value:0},gale:{value:0},map:{value:rippleMap()},
    drift:{value:new THREE.Vector2()},breeze:{value:new THREE.Vector2()},
    centers:{value:pens.map(p=>new THREE.Vector2(p.x,p.z))},
    work:{value:pens.map(p=>new THREE.Vector4(Math.cos(p.angle),Math.sin(p.angle),0,0))}};
  const scatter=seaLight(scene,uniforms);
  let envMap,rain;
  const seaFloor=new THREE.Color().setRGB(.55,.76,.84,THREE.SRGBColorSpace);
  const evening=new THREE.Color().setRGB(.077,.1064,.1176,THREE.SRGBColorSpace);
  const forward=new THREE.Vector3();
  const sky=new THREE.Mesh(new THREE.SphereGeometry(810,30,18),new THREE.ShaderMaterial({
    side:THREE.BackSide,depthWrite:false,uniforms,
    vertexShader:`varying vec3 P;void main(){P=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 P;uniform float night,storm; void main(){
      vec3 p=normalize(P);vec3 sky=mix(vec3(.55,.76,.84),vec3(.08,.38,.59),smoothstep(0.,.86,p.y));
      sky=mix(sky,mix(vec3(.42,.51,.56),vec3(.12,.19,.28),smoothstep(0.,.55,p.y)),storm);
      gl_FragColor=vec4(sky*(1.-.86*night),1.);
    }`
  }));scene.add(sky);
  const water=new THREE.Mesh(new THREE.PlaneGeometry(1160,1160,172,172),new THREE.ShaderMaterial({
    side:THREE.DoubleSide,transparent:true,depthWrite:false,uniforms,vertexShader:oceanVS,fragmentShader:oceanFS
  }));
  // 近海加密顶点，远景分配稀疏网格。
  const pos=water.geometry.attributes.position;
  // 半径 60 m 内约一米一个顶点，外海平滑减少采样。波面的法线由解析坡度与两级涟漪合成。
  const scale=x=>{const u=Math.abs(x)/580;return Math.sign(x)*(83*u+497*Math.pow(u,13));};
  for(let i=0;i<pos.count;i++){
    pos.setXY(i,scale(pos.getX(i)),scale(pos.getY(i)));
  }
  // 水面只有一层，正反面可在同一遍绘制，避免海面顶点重复求解。
  water.material.forceSinglePass=true;
  water.rotation.x=-Math.PI/2;water.renderOrder=3;scene.add(water);
  const fog=new THREE.FogExp2('#88b8c8',.0012);scene.fog=fog;
  const blue=new THREE.Color('#02455f');
  const technical=new THREE.Color('#06192b');
  let mode='OVERVIEW', lastStudio=false;
  function resize(){
    camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
    renderer.setSize(innerWidth,innerHeight);labels.setSize(innerWidth,innerHeight);
  }
  addEventListener('resize',resize);
  return {scene,camera,renderer,controls,labels,water,
    setMode(next){mode=next;},
    update(frame,dt,elapsed,energy){
      uniforms.tracing.value=THREE.MathUtils.damp(uniforms.tracing.value,energy?1:0,7,dt);
      const hour=frame.environment.hour;
      const night=hour<6||hour>=18?1:0;
      const gale=frame.scenario.weather==='typhoon',wet=frame.scenario.weather==='rain',storm=gale||wet;
      const studio=mode==='RECTIFIER'||mode==='EXPLODED'||mode==='DEVICE';
      const underwater=!studio&&camera.position.y<-.1;
      if(lastStudio!==studio){renderer.shadowMap.needsUpdate=true;lastStudio=studio;}
      if(studio&&!envMap)envMap=studioLight(renderer);
      scene.environment=studio?envMap:null;
      scatter(underwater,camera,elapsed);
      sun.castShadow=!studio;
      // 视锥上缘完全指向海面时，天空着色器向下半球恒定输出同一颜色，可直接用等色背景清屏。
      const down=-camera.getWorldDirection(forward).y;
      const seeSky=down<Math.sin(camera.fov*Math.PI/360)+.012;
      scene.background=studio?technical:underwater?blue:seeSky?null:night?evening:seaFloor;
      water.visible=!studio;sky.visible=!studio&&!underwater&&seeSky;
      // 从水下观察时，先绘制远处水面并写入深度，近处的饵料、气泡与网衣再按距离叠加。
      water.renderOrder=underwater?-3:3;
      water.material.depthWrite=underwater;
      fog.color.set(studio?'#06192b':underwater?(night?'#041e35':'#034e6b'):'#8cbdd0');
      fog.density=studio?.00254:underwater?.121:wet?.00297:gale?.0021:.00145;
      if(!studio&&!underwater&&storm)fog.color.set(night?'#243547':'#8399a7');
      if(!studio&&!underwater)frame.pens.forEach((u,i)=>{
        const w=uniforms.work.value[i];
        w.z=u.kw.oxygen/10;w.w=Math.sqrt(u.kw.pump/20);
      });
      if(wet&&!rain)rain=makeRain(scene,uniforms);
      if(rain){
        rain.visible=wet&&!studio&&!underwater;
        if(wet){
          const direction=THREE.MathUtils.degToRad(frame.environment.windDirection);
          const wind=uniforms.breeze.value.set(-Math.sin(direction),Math.cos(direction)).multiplyScalar(frame.environment.windSpeed*.82);
          const drift=uniforms.drift.value.addScaledVector(wind,elapsed-uniforms.t.value);
          drift.set(drift.x%224,drift.y%224);
        }
      }
      uniforms.t.value=elapsed;uniforms.amplitude.value=frame.environment.waveHeight*.34;
      uniforms.gale.value=gale?1:0;
      uniforms.night.value=night;uniforms.storm.value=storm?1:0;
      sky.position.copy(camera.position);
      sun.intensity=studio?3.7:night?.85:wet?.89:gale?1.68:3.12;
      sun.color.set(studio?'#fff6ed':night?'#8db9ff':storm?'#cddfee':'#fff2df');
      ambient.intensity=studio?2.35:night?1.1:wet?1.48:1.85;
      rim.intensity=studio?3.35:night?.85:wet?1.05:1.4;
      controls.update();
    },
    render(){
      renderer.render(scene,camera);
      // CSS2D 用本帧 WebGL 已更新的矩阵，避免二次遍历整座平台重新计算世界变换。
      scene.matrixWorldAutoUpdate=false;
      labels.render(scene,camera);
      scene.matrixWorldAutoUpdate=true;
    }
  };
}
