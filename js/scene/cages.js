/** 六角网箱、环道与径向栈桥。各笼坐标的局部 -Z 朝能源舱，+Z 朝外海。 */
import * as THREE from 'three';
import { pens, diffuserDepth, stayAnchors } from '../sim/farm.js';
import { CONFIG } from '../config.js';
import { parts, cageDetail, at, offset, sign, white, safety, steel, navy, deck, teal } from './structure.js';
const pi=Math.PI, tau=2*pi;
const c=CONFIG.farm;

// 在近处显示金属锁闭件、散热口、铭牌、防水引入端和镜头走线。
function cameraDetails(parent,index){
  const d=parts(parent);
  const chrome='#a6bcc6',seal='#132f3a';
  d.box([1.49,.058,.9],[6.8,3.377,-15.72],chrome);
  d.box([1.32,1.14,.044],[6.8,2.724,-15.278],seal);
  d.box([1.284,1.102,.044],[6.8,2.724,-15.249],'#62a9b3');
  d.box([.051,.223,.054],[7.316,2.726,-15.191],navy);
  d.round(.035,.064,[7.316,2.779,-15.161],chrome,[pi/2,0,0]);
  for(let j=0;j<6;j++)d.box([.52,.026,.026],[6.596,2.316+j*.057,-15.215],navy);
  for(const x of [6.22,7.37])for(const y of [2.25,3.191])
    d.cyl(.017,.034,[x,y,-15.219],chrome,[pi/2,0,0]);
  for(const y of [2.443,2.91])d.cyl(.036,.152,[6.16,y,-15.246],chrome);
  for(let i=0;i<3;i++){
    const x=6.435+.104*i;
    d.cyl(.038,.039,[x,2.698,-15.21],seal,[pi/2,0,0]);
    d.round(.025,.041,[x,2.698,-15.204],i===2?'#f9ad38':'#45ffae',[pi/2,0,0]);
  }
  d.cyl(.108,.126,[7.158,3.456,-15.627],navy);
  d.cyl(.065,.099,[7.158,3.554,-15.627],steel);
  d.cyl(.096,.126,[6.36,3.456,-15.71],navy);
  d.cyl(.06,.099,[6.36,3.554,-15.71],chrome);
  sign(parent,'通信控制箱  '+String(index+1).padStart(2,'0'),.999,.195,[6.783,3.031,-15.221],0,navy);
  for(const y of [2.49,3.23,4.3,5.47])d.round(.136,.064,[5.72,y,-15.8],steel);
  // 监控线束下探后经过固定卡箍接入箱顶。保留更换摄像头所需的弯曲余量。
  const cable=new THREE.CatmullRomCurve3([[5.78,5.851,-14.78],[5.947,5.68,-14.97],[5.84,5.77,-15.55],
    [5.824,5.45,-15.794],[5.822,4.3,-15.794],[5.831,3.62,-15.794],[6.163,3.74,-15.74],[6.36,3.716,-15.71],[6.36,3.569,-15.71]].map(a=>new THREE.Vector3(...a)));
  parent.add(new THREE.Mesh(new THREE.TubeGeometry(cable,54,.029,8,false),
    new THREE.MeshStandardMaterial({color:'#12212c',roughness:.49})));
  d.round(.111,.06,[5.72,6.15,-14.85],steel);
  for(const dx of [-.354,.354])d.round(.098,.086,[5.72+dx,5.963,-14.38],navy,[0,0,pi/2]);
  for(const z of [-13.917,-13.88,-13.819,-13.77])d.round(.277,.017,[5.72,5.91,z],steel,[pi/2,0,0]);
  d.round(.184,.017,[5.72,5.91,-13.604],'#1e647d',[pi/2,0,0]);
  d.round(.15,.016,[5.72,5.91,-13.594],'#082838',[pi/2,0,0]);
  d.round(.114,.015,[5.72,5.91,-13.585],'#0d354c',[pi/2,0,0]);
  d.round(.093,.014,[5.72,5.91,-13.577],'#041621',[pi/2,0,0]);
  d.orb([.041,.028,.008],[5.774,5.975,-13.565],'#defaff');
  d.orb([.016,.01,.006],[5.635,5.837,-13.565],'#91edff');
  d.round(.026,.032,[5.441,6.127,-13.81],'#39f4b6',[pi/2,0,0]);
  d.finish();
}

/** 网线分开绘制，经纬线在提网时一起收缩，底缘和卷扬钢缆同步。 */
function net(parent) {
  const mesh=new THREE.Group();parent.add(mesh);
  const lines=[];
  const append=(a,b)=>lines.push(...a,...b);
  for(let i=0;i<6;i++){
    const a=i*pi/3,b=a+pi/3;
    for(let j=0;j<40;j++){
      const k=j/40, p=at(a,16.9,0),q=at(b,16.9,0);
      const x=p[0]*(1-k)+q[0]*k,z=p[2]*(1-k)+q[2]*k;
      const point=k=>[x*(1-.06*k)+Math.sin(pi*k)*.38,-k,z*(1-.06*k)];
      for(let h=0;h<5;h++)append(point(h/5),point((h+1)/5));
    }
    for(let j=0;j<=28;j++){
      const r=16.9*(1-.06*j/28);
      const start=at(a,r,-j/28),end=at(b,r,-j/28);
      const path=k=>[start[0]*(1-k)+end[0]*k+Math.sin(pi*j/28)*.38,-j/28-.036*Math.sin(pi*k)*Math.sin(pi*j/28),start[2]*(1-k)+end[2]*k];
      for(let h=0;h<10;h++)append(path(h/10),path((h+1)/10));
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(lines,3));
  mesh.add(new THREE.LineSegments(geo,new THREE.LineBasicMaterial({color:'#093245',transparent:true,opacity:.6,depthWrite:false})));
  // 清洗面使用随下缘收放的细网衣，靠近时显出菱形编织和结点。远景只保留加强绳。
  const fine=new THREE.PlaneGeometry(1,1);
  const geoPos=fine.attributes.position;
  for(let i=0;i<geoPos.count;i++){
    const k=.5-geoPos.getY(i),r=16.9*(1-.06*k);
    geoPos.setXYZ(i,geoPos.getX(i)*r,-k,-r*Math.sqrt(3)/2);
  }
  // 网面局部坐标随提网一起缩放。滚刷经过的网格退去附着色，停机后保留痕迹。
  const n=160,coverage=new Uint8Array(n*n);
  const swept=new THREE.DataTexture(coverage,n,n,THREE.RedFormat);
  swept.minFilter=swept.magFilter=THREE.LinearFilter;swept.needsUpdate=true;
  const fineMat=new THREE.ShaderMaterial({
    uniforms:{swept:{value:swept}},
    side:THREE.DoubleSide,transparent:true,depthWrite:false,
    vertexShader: 'varying vec2 v; varying vec3 w; void main(){v=uv;vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;if(length(cameraPosition-(modelMatrix*vec4(0.,-.4,-14.25,1.)).xyz)>22.) gl_Position=vec4(2.,2.,2.,1.);}',
    fragmentShader: [
      'varying vec2 v; varying vec3 w;uniform sampler2D swept;',
      'void main(){',
      '  float dist=length(cameraPosition-w);',
      '  vec2 g=vec2(82.*v.x,66.*v.y);',
      '  vec2 p=vec2(g.x+g.y,g.x-g.y);',
      '  vec2 d=abs(fract(p)-.5);',
      '  vec2 a=max(fwidth(p),vec2(.01));',
      '  vec2 k=1.-smoothstep(vec2(.023)-a*.52,vec2(.024)+a*.52,d);',
      '  float knot=(1.-smoothstep(.038,.096,length(d)));',
      '  float clean=texture2D(swept,v).r;',
      '  float algae=(.55+.29*sin(2.3*g.x+.61*g.y)+.12*cos(4.22*g.y))*(1.-clean);',
      '  vec3 c=mix(vec3(.024,.147,.126),vec3(.155,.537,.523),clean);',
      '  c+=vec3(.15,.22,.15)*(.28*k.x+.72*knot)+algae*vec3(.056,.034,.008);',
      '  float density=max(max(k.x,k.y),knot)*.86+.15*algae;',
      '  gl_FragColor=vec4(c,density*(1.-smoothstep(6.,12.,dist)));',
      '}'
    ].join('\n')
  });
  const panel=new THREE.Mesh(fine,fineMat);mesh.add(panel);
  panel.renderOrder=1;
  const bottom=new THREE.Group();parent.add(bottom);
  const m=parts(bottom);
  for(let i=0;i<6;i++){
    const a=i*pi/3;
    m.beam(at(a,16,0),at(a+pi/3,16,0),.15,'#568d92');
    m.beam(at(a,16,0),[0,-.8,0],.055,steel);
    m.cyl(.24,.62,at(a,16,-.22),safety);
  }
  m.finish();
  const floor=new THREE.Mesh(new THREE.CircleGeometry(16,6),new THREE.MeshStandardMaterial({color:'#153e4b',side:THREE.DoubleSide,transparent:true,opacity:.6}));
  floor.rotation.x=-pi/2;bottom.add(floor);
  return (depth,near,robot,working)=>{
    mesh.scale.y=depth;bottom.position.y=-depth;panel.visible=near;
    if(!working)return;
    const dy=robot.position.y/depth;
    const cx=n*(.5+robot.position.x/(16.9*(1+.06*dy))),cy=n*(1+dy);
    const h=.54*n/depth;
    let touched=false;
    for(let y=Math.max(0,Math.floor(cy-h));y<=Math.min(n-1,Math.ceil(cy+h));y++){
      for(let x=Math.floor(cx-9);x<=Math.ceil(cx+9);x++){
        const d=Math.max(Math.abs((y-cy)/h),Math.abs(x-cx)/9);
        const j=y*n+x;
        const amount=Math.round(Math.min(1,(1-d)*3)*255);
        if(amount>coverage[j]){coverage[j]=amount;touched=true;}
      }
    }
    if(touched)swept.needsUpdate=true;
  };
}

/** 用实际出料和增氧功率控制下落饵料、微泡。饵料出管后抛掷，入水后缓慢下沉。 */
function particles(parent) {
  // 用圆形渐变做近距离散射和边缘亮斑，避免点精灵渲染成方块。
  function cloud(n,color,size,opacity,air=false) {
    const canvas=document.createElement('canvas');canvas.width=canvas.height=48;
    const ctx=canvas.getContext('2d'),grad=ctx.createRadialGradient(20,17,0,24,24,22);
    grad.addColorStop(0,air?'#54879d35':'#fff6cd');
    if(air)grad.addColorStop(.34,'#5eb7d63d');
    grad.addColorStop(.58,air?'#2982aa44':'#ff9d2f');
    grad.addColorStop(.84,air?'#b5f0ff64':'#bf5619');
    grad.addColorStop(1,'#ffffff00');ctx.fillStyle=grad;ctx.fillRect(0,0,48,48);
    if(air){
      // 上缘镜面高光和右下方内反射不等亮，避免出现等宽的空心圆。
      ctx.lineCap='round';
      for(const [line,color,start,end,r] of [[4,'#fffffff9',3.42,4.85,16.9],[3,'#dcf5ff97',.17,1.46,16.6],[2,'#31628277',1.52,2.61,15.7]]){
        ctx.beginPath();ctx.arc(24,24,r,start,end);ctx.strokeStyle=color;ctx.lineWidth=line;ctx.stroke();
      }
      for(const [x,y,r,alpha] of [[14,12,6.35,1],[22,8,2.2,.91],[37,31,3.1,.63]]){
        ctx.fillStyle='rgba(245,255,255,'+alpha+')';ctx.beginPath();ctx.arc(x,y,r,0,tau);ctx.fill();
      }
    }
    const tex=new THREE.CanvasTexture(canvas);tex.colorSpace=THREE.SRGBColorSpace;
    const g=new THREE.BufferGeometry(), p=new THREE.BufferAttribute(new Float32Array(3*n),3);
    g.setAttribute('position',p);
    const points=new THREE.Points(g,new THREE.PointsMaterial({map:tex,color,size,alphaTest:.14,transparent:true,opacity,depthWrite:false,toneMapped:false}));
    // 距镜头不足一米的颗粒在近裁面前逐渐消失，限制近景像素直径。
    points.material.onBeforeCompile=shader=>{
      shader.vertexShader=shader.vertexShader.replace('#include <logdepthbuf_vertex>',
        'gl_PointSize=min(gl_PointSize,12.)*smoothstep(.42,1.26,-mvPosition.z);\n#include <logdepthbuf_vertex>');
    };
    points.frustumCulled=false;parent.add(points);return {points,p,n};
  }
  const pellets=cloud(282,'#ffe7c6',.155,.89),airFeed=cloud(89,'#ffffff',.105,.99);
  const grain=new THREE.BufferAttribute(new Float32Array(pellets.n*3),3);
  pellets.points.geometry.setAttribute('color',grain);
  pellets.points.material.vertexColors=true;pellets.points.material.fog=false;
  pellets.points.material.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <logdepthbuf_vertex>',
      'gl_PointSize=min(gl_PointSize,8.3)*(.62+.38*color.r)*smoothstep(.42,1.26,-mvPosition.z);\n#include <logdepthbuf_vertex>');
  };
  pellets.points.renderOrder=2;
  airFeed.points.renderOrder=5;
  // 只保留仍在飞行和下沉的投料时段，停喂后最后一批会继续入水、散开。
  const sprays=[];
  const bubbles=cloud(960,'#e4ffff',.128,.94,true);
  const foam=cloud(190,'#c5f7ff',.32,.85,true);
  foam.points.renderOrder=4;foam.points.material.size=.406;
  const sprinkle=new THREE.Group();parent.add(sprinkle);
  const s=parts(sprinkle);
  s.cyl(.24,.62,[0,0,0],white);s.cyl(.36,.14,[0,.22,0],teal);
  s.beam([0,.24,0],[.8,.46,0],.11,white);
  s.beam([.71,.44,0],[.84,.478,0],.136,teal);
  s.beam([.842,.478,0],[.847,.48,0],.093,navy);
  s.cyl(.214,.062,[0,.315,0],white);s.finish();sprinkle.position.set(0,1.12,-2.6);
  return (u,t,wide,near) => {
    airFeed.points.material.size=wide?.258:.105;
    const last=sprays.at(-1);
    if(u.activeFeed&&(!last||last.end!==Infinity))sprays.push({start:t,end:Infinity});
    else if(!u.activeFeed&&last&&last.end===Infinity)last.end=t;
    while(sprays.length&&t-sprays[0].end>3.13)sprays.shift();
    if(u.activeFeed)sprinkle.rotation.y=t*4;
    for(const cloud of [airFeed,pellets]){
      const air=cloud===airFeed;
      let particles=0;
      if(sprays.length)for(let i=0;i<cloud.n;i++){
        const f=(i*.618034+t/(air?.686:2.44))%1;
        const airTime=(air?f:1)*.686,drift=air?0:f*2.44;
        const emitted=t-airTime-drift;
        if(!sprays.some(span=>emitted>=span.start&&emitted<=span.end))continue;
        const a=4*emitted+.11*Math.sin(i*4.54)+drift*(.12+.132*Math.cos(i*1.8));
        const r=.846+airTime*(2.19+1.34*Math.sin(i))+.236*drift;
        const y=air?1.6+1.03*airTime-4.905*airTime*airTime:-(1.47+.23*Math.sin(i*3.9))*drift;
        cloud.p.setXYZ(particles,Math.cos(a)*r+drift*(.11+.09*Math.cos(i*5.64)),y,-2.6-Math.sin(a)*r);
        if(!air){
          const v=(.73+.26*Math.cos(i*11.61))*(1-.38*f);
          grain.setXYZ(particles,v,v+.04,v+.14);
        }
        particles++;
      }
      cloud.points.visible=particles>0;
      cloud.points.geometry.setDrawRange(0,particles);
      if(particles)cloud.p.needsUpdate=true;
    }
    if(pellets.points.visible)grain.needsUpdate=true;
    bubbles.points.visible=foam.points.visible=near&&u.kw.oxygen>0;
    if(!bubbles.points.visible)return;
    // 两列七组曝气盘，每列均匀供气。不同组采用交错的相位，近场保持持续微泡。
    const perDisc=Math.min(Math.floor(bubbles.n/14),Math.max(1,Math.round(u.kw.oxygen*5.15)));
    bubbles.points.geometry.setDrawRange(0,perDisc*14);
    for(let i=0;i<perDisc*14;i++){
      const disc=i%14,k=Math.floor(i/14);
      const f=(k/perDisc+disc*.618+t*(.135+.013*Math.sin(disc*4.77)))%1,h=f*(.14+.86*f);
      const r=.116+Math.sqrt(h)*(.23+.53*Math.abs(Math.cos(i*1.19)));
      const a=(k%6)*pi/3+h*(11+Math.sin(i*2.66)*8);
      bubbles.p.setXYZ(i,(i%2?1:-1)*4+Math.sin(a)*r,-(diffuserDepth(u.depth)-.345)*(1-h),-3.85+(i%7)*.82+Math.cos(a)*r);
    }
    bubbles.p.needsUpdate=true;
    // 水面破泡呈间歇散射亮斑，在甲板视角与水下视角共享出气位置。
    foam.points.geometry.setDrawRange(0,Math.min(foam.n,Math.round(u.kw.oxygen*11)));
    for(let i=0;i<foam.n;i++){
      const phase=(.62*i+t*.8)%1,a=i*1.75,r=(.35+phase)*.83;
      foam.p.setXYZ(i,(i%2?4:-4)+r*Math.cos(a),.17+Math.sin(phase*pi)*.18,-1.4+2.3*Math.cos(i)+r*Math.sin(a));
    }
    foam.p.needsUpdate=true;
  };
}

/** 管口附近的连续水柱沿抛物线收束，流速随实供功率的平方根调整，末段出现散滴。 */
function returnStream(cage){
  // 使用和海面顶点相同的波相，先估计中心入水点，再按那里的水位修正飞行时长。
  const sample=new THREE.Vector3();
  function surface(z,t,waveHeight){
    const {x,z:q}=sample.set(5.93,0,z).applyMatrix4(cage.matrixWorld);
    return .34*waveHeight*(.42*Math.sin(.22*x+.12*q+t*.9)+.25*Math.sin(.095*x-.38*q+t*1.3)+.13*Math.sin(-.54*x+.33*q+t*1.65));
  }
  // 射流由出口初速度和重力确定。水膜圆周参数连续，纵向高光与微小液丝随水流下行。
  const rows=23,cols=18,indices=[];
  const positions=new THREE.BufferAttribute(new Float32Array(3*(rows+1)*cols),3);
  const jacket=new THREE.BufferAttribute(new Float32Array(3*(rows+1)*cols),3);
  for(let j=0;j<=rows;j++)for(let i=0;i<cols;i++){
    const a=j*cols+i,b=j*cols+(i+1)%cols;
    jacket.setXYZ(a,Math.cos(tau*i/cols),Math.sin(tau*i/cols),j/rows);
    if(j<rows)indices.push(a,a+cols,b,b,a+cols,b+cols);
  }
  const water=new THREE.BufferGeometry(),clock={value:0};
  water.setAttribute('position',positions);water.setAttribute('flow',jacket);water.setIndex(indices);
  const film=new THREE.Mesh(water,new THREE.ShaderMaterial({
    uniforms:{t:clock},transparent:true,depthWrite:false,side:THREE.DoubleSide,
    vertexShader:`
      attribute vec3 flow;
      varying vec3 tube,viewDir,N;
      void main(){
        tube=flow;N=normalMatrix*normal;
        vec4 p=modelViewMatrix*vec4(position,1.);
        viewDir=-p.xyz;gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      varying vec3 tube,viewDir,N;
      uniform float t;
      void main(){
        vec3 v=normalize(viewDir),n=normalize(N);
        float rim=1.-abs(dot(n,v));
        float s=tube.z;
        float a=atan(tube.y,tube.x);
        float w=s*7.-t*9.+.45*sin(a*4.+s*6.-t*6.);
        float veins=.55*sin(19.*a+.69*sin(w)+s*6.)+.32*sin(41.*a-1.8*w)+.22*sin(13.*a+w);
        float lights=.32*pow(abs(dot(reflect(-v,n),normalize(vec3(.66,.72,.37)))),6.);
        float froth=smoothstep(-.21,1.15,veins+s*.55);
        vec3 col=mix(vec3(.21,.61,.72),vec3(.96,1.,1.),.28+.39*froth+.28*rim);
        gl_FragColor=vec4(col+lights,.35+.4*rim+.12*s+.1*froth);
      }`
  }));
  film.frustumCulled=false;film.renderOrder=4;film.material.forceSinglePass=true;
  const dropGeo=new THREE.SphereGeometry(.047,6,5);
  const jet=new THREE.InstancedMesh(dropGeo,new THREE.MeshBasicMaterial({color:'#ecffff',transparent:true,opacity:.42,depthWrite:false}),48);
  jet.frustumCulled=false;jet.renderOrder=5;cage.add(jet,film);
  const splash=new THREE.InstancedMesh(dropGeo,new THREE.MeshBasicMaterial({color:'#c9f3ff',transparent:true,opacity:.69,depthWrite:false}),112);
  splash.frustumCulled=false;splash.renderOrder=4;cage.add(splash);
  const drop=new THREE.Object3D();
  return (power,t,near,waveHeight)=>{
    const rate=Math.sqrt(power/20);
    jet.visible=splash.visible=near&&rate>0;
    film.visible=rate>0;
    if(rate<=0)return;
    clock.value=t;
    const height=surface(12.89-.915*rate,t,waveHeight);
    const duration=(Math.sqrt(1.15*1.15+19.62*(3.49-height+.13))-1.15)/9.81;
    const speed=1.21*rate,finish=12.89-speed*duration;
    for(let j=0;j<=rows;j++){
      const f=duration*j/rows;
      const r=.184*Math.sqrt(1.94/(1.94+6.3*f))*Math.min(1,rate)*(.98+.053*Math.sin(28*f-15*t));
      const tilt=Math.atan2(speed,1.15+9.81*f);
      for(let i=0;i<cols;i++){
        const a=(i/cols)*tau+.16*Math.sin(23*f-17*t),rad=r*(1+.071*Math.sin(i*2.09+f*19.-t*13.));
        positions.setXYZ(j*cols+i,5.93+rad*Math.cos(a),3.49-1.15*f-4.905*f*f-rad*Math.sin(a)*Math.sin(tilt),12.89-speed*f+rad*Math.sin(a)*Math.cos(tilt));
      }
    }
    positions.needsUpdate=true;water.computeVertexNormals();
    if(!near)return;
    for(let j=0;j<jet.count;j++){
      const f=duration*((j*.618+t*1.32)%1),r=.106+.127*f*f*(1.2+Math.sin(j*2.4)),a=j*2.21+t*.83;
      drop.position.set(5.93+Math.cos(a)*r,3.44-1.15*f-4.905*f*f,12.85-speed*f+r*Math.sin(a));
      drop.scale.set(.143,1.01+1.09*f,.143);drop.rotation.x=Math.atan2(speed,1.15+9.81*f);
      drop.updateMatrix();jet.setMatrixAt(j,drop.matrix);
    }
    for(let j=0;j<splash.count;j++){
      const f=(j*.618+t*(1.12+.23*Math.cos(j)))%1,a=6.54*j;
      const r=.06+f*(.45+.23*Math.sin(j*4.52));
      drop.position.set(5.93+r*Math.cos(a),height+.067+Math.sin(pi*f)*(.29+.17*Math.cos(j*7.9)),finish+r*Math.sin(a)-f*.23);
      drop.scale.setScalar(.81+.46*Math.cos(j*4));drop.updateMatrix();splash.setMatrixAt(j,drop.matrix);
    }
    splash.instanceMatrix.needsUpdate=jet.instanceMatrix.needsUpdate=true;
  };
}

export function buildCages(group) {
  const cages=pens.map((p,index)=>{
    const cage=new THREE.Group();cage.position.set(p.x,0,p.z);cage.rotation.y=p.angle;
    cage.userData.pen=index;cage.name='养殖网箱 '+p.id;group.add(cage);
    const m=parts(cage),r=c.radius;
    for(let i=0;i<6;i++){
      const a=i*pi/3, b=a+pi/3, center=a+pi/6, rot=[0,pi/2-center,0];
      // 环形走道上表面、内外护舷、三角桁架与下部浮体。
      const cross=(rad,y,width,height,color)=>m.box([rad*2/Math.sqrt(3),height,width],at(center,rad,y),color,rot);
      cross(15.85,1.57,2.35,.8,steel);cross(15.85,2,2.36,.17,deck);
      cross(16.93,1.7,.18,.64,white);cross(16.91,1.33,.2,.19,navy);
      cross(14.76,2.08,.17,.15,safety);
      m.beam(at(a,r,-1.4),at(b,r,-1.4),.52,navy);
      m.beam(at(a,r,.47),at(b,r,.47),.21,safety);
      const p0=at(a,19.1,1.26),p1=at(b,19.1,1.26);
      for(let k=0;k<8;k++){
        const u=k/8,v=(k+1)/8;
        m.beam([p0[0]*(1-u)+p1[0]*u,k%2?-.9:1.25,p0[2]*(1-u)+p1[2]*u],
          [p0[0]*(1-v)+p1[0]*v,k%2?1.25:-.9,p0[2]*(1-v)+p1[2]*v],.115,white);
      }
      const col=at(a,r-.96,-1);
      m.cyl(.93,6.2,col,safety);m.cyl(.97,.55,offset(col,0,1.83,0),navy);
      m.cyl(1.02,.28,offset(col,0,3.12,0),white);
      m.cyl(.73,.59,offset(col,0,3.47,0),navy);
      m.cyl(.77,.13,offset(col,0,3.8,0),safety);
      m.beam(offset(col,0,3.8,0),offset(col,0,5,0),.08,white);
      m.orb([.125,.15,.125],offset(col,0,5,0),'#fb6833');
      // 导向架占用端角，扶手在架脚前终止，并补立柱。
      const inA=new THREE.Vector3(...at(a,17.25,2.1)),inB=new THREE.Vector3(...at(b,17.25,2.1));
      if(i===1){
        // 导轮机座前给钢缆留通道，栏杆终止在基座两侧。两侧扶手各接回立柱。
        const z=inA.z;
        m.rail(inA.toArray(),[-5.51,2.1,z],.93,safety);
        m.rail([-6.85,2.1,z],inB.toArray(),.93,safety);
        for(const side of [-1,1]){
          const x=-6.18+side*.67;
          m.beam([x,3.03,z],[x,3.03,15.09],.043,safety);
          m.beam([x,3.03,15.09],[x,2.13,15.09],.043,safety);
        }
      }else m.rail(inA.clone().lerp(inB,i===0||i===4?.047:0).toArray(),inA.clone().lerp(inB,i===3||i===5?.953:1).toArray(),.93,safety);
      if(i===5||i===3||i===4) {
        const start=new THREE.Vector3(...at(a,19.43,2.1)),end=new THREE.Vector3(...at(b,19.43,2.1));
        m.rail(start.toArray(),start.clone().lerp(end,.38).toArray(),.99,white);
        m.rail(start.clone().lerp(end,.62).toArray(),end.toArray(),.99,white);
      }else m.rail(at(a,19.43,2.1),at(b,19.43,2.1),.99,white);
      // 卷扬支架与同步导向索。
      if(i===0||i===4) {
        const side=(d,h,r)=>offset(at(a,r,h),-.29*d*Math.sin(a),0,.29*d*Math.cos(a));
        for(const d of [-1,1]) {
          m.beam(side(d,2.1,17.46),side(d,4.38,16.62),.104,safety);
          m.beam(side(d,2.1,18.06),side(d,4.38,16.62),.089,safety);
        }
        m.beam(side(1.19,4.38,16.62),side(-1.19,4.38,16.62),.09,steel);
        m.beam(side(.74,4.38,16.62),side(-.74,4.38,16.62),.31,navy);
        m.beam(at(a,16.31,4.38),at(a,16.31,0),.04,steel);
      }
    }
    // 内侧连接桥钢梁、供电桥架与防护栏，倾角匹配中央甲板标高。
    m.box([4.5,.38,5.1],[0,2.99,-18.2],deck,[.52,0,0]);
    for(const x of [-2.16,2.16]){
      m.beam([x,1.81,-16.18],[x,4.05,-20.37],.22,white);
      m.beam([x,2.11,-16.18],[x,4.35,-20.37],.145,teal);
      m.rail([x,2.1,-16.18],[x,4.43,-20.37],1,safety);
    }
    // 每对相邻网箱共用一条横向栈桥。跨过三米水隙，栏杆与电缆同侧并行。
    const a=-pi/6,rot=[0,pi/2-a,0];
    m.box([3.3,.48,3.72],at(a,18.5,1.87),deck,rot);
    for (const sign of [-1,1]){
      const onBridge=(d,y)=>offset(at(a,d,y),.78*sign,0,1.35*sign);
      m.beam(onBridge(16.65,1.82),onBridge(20.35,1.82),.22,navy);
      m.rail(onBridge(16.75,2.11),onBridge(20.25,2.11),1.04,safety);
    }
    // 汇流母线分支经钣金电缆槽引至每座网箱的配电柜，独立标号。
    m.box([.55,.24,5],[1.51,3.37,-18.2],navy,[.52,0,0]);
    for(const x of [1.38,1.63])m.beam([x,2.44,-16.23],[x,4.84,-20.23],.074,'#e99324');
    m.beam([1.51,2.45,-16.23],[3.59,2.45,-16.23],.125,navy);
    m.box([2.01,.12,1.22],[4.46,2.15,-15.72],navy);
    m.box([1.9,2.03,1.13],[4.46,3.22,-15.72],white);
    m.box([1.71,1.84,.1],[4.46,3.13,-15.11],steel);
    m.box([1.87,.25,1.14],[4.46,4.22,-15.72],safety);
    for(let j=0;j<4;j++)m.box([1.23,.049,.07],[4.46,2.56+j*.107,-15.034],navy);
    sign(cage,p.id+'  配电',1.63,.47,[4.46,3.56,-15.034]);
    // 卷扬电机带动卷筒，钢缆经导向滑轮落到网衣下缘。
    const drum=new THREE.Group();drum.position.set(-6.18,3,15.74);cage.add(drum);
    const winch=parts(drum);
    winch.round(.56,1.49,[0,0,0],steel,[0,0,pi/2]);
    for(const x of [-.81,.81]){
      winch.round(.77,.17,[x,0,0],safety,[0,0,pi/2]);
      winch.box([.1,1.38,.075],[x*1.14,0,0],navy);
      m.box([.26,.93,.82],[x-6.18,2.42,15.74],steel);
    }
    for(let i=-6;i<=6;i++)winch.round(.6,.078,[.108*i,0,0],'#b7cdd4',[0,0,pi/2]);
    winch.finish();
    // 电机、散热圈、减速端及锚固底脚沿卷筒轴线装配，下面留出检修空间。
    m.box([1.1,.14,.9],[-7.56,2.18,15.74],steel);
    for(const x of [-7.87,-7.24]){
      m.box([.122,.58,.63],[x,2.52,15.74],navy);
      for(const z of [15.38,16.1])m.cyl(.057,.119,[x,2.285,z],white);
    }
    m.round(.417,1.01,[-7.572,3,15.74],teal,[0,0,pi/2]);
    m.round(.32,.217,[-7.082,3,15.74],navy,[0,0,pi/2]);
    m.round(.36,.152,[-8.133,3,15.74],steel,[0,0,pi/2]);
    for(let i=0;i<8;i++)m.round(.447,.033,[-7.924+.084*i,3,15.74],navy,[0,0,pi/2]);
    m.box([.326,.209,.44],[-7.504,3.461,15.74],teal);
    m.box([.386,.036,.461],[-7.504,3.576,15.74],steel);
    for(const x of [-.149,.149])m.round(.299,.049,[-6.18+x,3.385,13.87],navy,[0,0,pi/2]);
    // 卷筒顶切线在导向轮上缘转向深水。支臂焊接到独立甲板底座。
    m.box([1.25,.16,.89],[-6.18,2.18,14.85],navy);
    m.box([1.25,.057,.89],[-6.18,2.29,14.85],steel);
    for(const x of [-6.66,-5.7])for(const z of [14.61,15.12])m.cyl(.071,.064,[x,2.35,z],white);
    for(const dx of [-.275,.275]){
      const x=-6.18+dx;
      m.beam([x,2.31,14.58],[x,3.385,13.87],.095,steel);
      m.beam([x,3.385,15.06],[x,3.385,13.87],.108,steel);
      m.beam([x,3.385,15.06],[x,2.31,15.06],.108,steel);
      m.box([.235,.088,.765],[x,2.344,14.84],steel);
      m.round(.181,.146,[x,3.385,13.87],white,[0,0,pi/2]);
      m.cyl(.096,.12,[-6.18+dx*1.46,3.385,13.87],safety,[0,0,pi/2]);
    }
    m.round(.261,.36,[-6.18,3.385,13.87],steel,[0,0,pi/2]);
    m.cyl(.101,.81,[-6.18,3.385,13.87],navy,[0,0,pi/2]);
    m.beam([-6.18,3.645,15.74],[-6.18,3.645,13.87],.055,'#273844');
    m.beam([-6.18,3.385,13.61],[-6.18,0,13.61],.055,'#273844');
    // 投饵料塔与输料管，水面抛料器坐标与群体仿真的吸引中心一致。
    for(const dx of [-.69,.69])m.beam([-4+dx,2,-15.88],[-4+dx,4,-15.88],.12,steel);
    m.cyl(.98,2.7,[-4,4.98,-15.88],white);m.cyl(1,.34,[-4,5.66,-15.88],teal);
    m.orb([1,.32,1],[-4,6.32,-15.88],white);m.cyl(.36,.25,[-4,6.71,-15.88],steel);
    m.cyl(.6,.65,[-4,3.42,-15.88],steel);
    m.cyl(.14,1.03,[0,2.07,-14.96],steel);
    m.beam([-4,3.42,-15.88],[-4,3.42,-14.25],.13,steel);
    m.beam([-4,3.42,-14.25],[-1,.68,-10],.13,steel);
    m.beam([-1,.68,-10],[0,.68,-2.6],.09,steel);m.cyl(.68,.45,[0,.58,-2.6],safety);
    m.cyl(.74,.46,[0,.16,-2.6],steel);
    m.cyl(.742,.13,[0,.239,-2.6],teal);
    m.cyl(.66,.1,[0,-.082,-2.6],white);
    m.cyl(.49,.09,[0,-.17,-2.6],teal);
    m.cyl(.36,.023,[0,-.226,-2.6],white);
    m.cyl(.76,.086,[0,.32,-2.6],white);
    m.cyl(.34,.12,[0,.824,-2.6],steel);
    for(let i=0;i<12;i++)m.cyl(.034,.075,[.52*Math.sin(i*pi/6),.838,-2.6+.52*Math.cos(i*pi/6)],steel);
    // 摄像云台、水质探头及增氧管路。
    m.cyl(.224,.124,[5.72,2.16,-15.8],steel);
    m.cyl(.155,.35,[5.72,2.34,-15.8],navy);
    for(let k=0;k<4;k++)m.cyl(.026,.046,[5.72+.178*Math.sin(pi*.5*k),2.233,-15.8+.178*Math.cos(pi*.5*k)],white);
    m.cyl(.098,4.1,[5.72,4.1,-15.8],white);m.beam([5.72,6.13,-15.8],[5.72,6.13,-14.6],.11,white);
    m.box([.68,.48,1],[5.72,6,-14.32],white);m.orb([.26,.28,.23],[5.72,5.91,-13.83],navy);
    m.box([1.43,1.28,.85],[6.8,2.72,-15.72],teal);
    // 水质探头线由箱顶接头引出，从内栏上方越过后下垂。电缆与黄色栏杆分色。
    const probe=new THREE.CatmullRomCurve3([[7.158,3.56,-15.627],[7.158,3.724,-15.624],[7.17,3.79,-15.47],
      [7.386,3.641,-14.86],[7.391,3.617,-14.37],[7.37,3.51,-14.17],[7.319,3.095,-14.04],
      [7.19,1.02,-13.79],[6.8,-5.63,-12.5]].map(x=>new THREE.Vector3(...x)));
    cage.add(new THREE.Mesh(new THREE.TubeGeometry(probe,65,.038,9,false),
      new THREE.MeshStandardMaterial({color:'#12354b',roughness:.31})));
    // 探头在栏杆内缘由挂架卸力，电缆在过栏处加护套。
    m.box([.298,.068,.355],[7.34,2.121,-14.97],steel);
    for(const dx of [-.105,.105])for(const dz of [-.134,.134])m.cyl(.022,.042,[7.34+dx,2.164,-14.97+dz],navy);
    m.cyl(.055,.92,[7.34,2.6,-14.94],steel);
    for(const h of [2.64,3.016])m.round(.077,.09,[7.34,h,-14.94],navy);
    m.beam([7.34,3.016,-14.94],[7.328,3.016,-14.044],.036,steel);
    m.beam([7.34,2.64,-14.94],[7.328,3.016,-14.16],.027,steel);
    m.round(.091,.111,[7.315,3.016,-14.034],navy);
    m.round(.062,.29,[7.31,2.986,-14.024],steel,[-.12,0,.066]);
    for(const h of [2.86,3.125])m.round(.073,.035,[7.31+(h-3)*.06,h,-14.023-(h-3)*.12],safety);
    m.cyl(.059,.15,[6.8,-5.549,-12.5],steel);
    m.cyl(.22,.88,[6.8,-6,-12.5],white);
    const diffusers=new THREE.Group();cage.add(diffusers);
    const tubes=parts(diffusers);
    for(const x of [-4,4]){
      m.round(.48,1.3,[x,2.76,15.88],teal);
      for(const y of [2.19,3.31])m.round(.504,.075,[x,y,15.88],steel);
      m.orb([.155,.155,.155],[x,3.38,14.33],white);
      m.round(.182,.16,[x,3.207,14.32],steel);
      m.round(.172,.052,[x,3.38,14.56],steel,[pi/2,0,0]);
      m.beam([x,3.38,15.88],[x,3.38,14.33],.12,white);
      // 套管活动节与曝气横管同步提起，避免穿过浅网底。
      m.beam([x,3.38,14.33],[x,-5.66,13.72],.138,teal);
      tubes.beam([x,0,13.72],[x,4.1,13.72],.099,white);
      tubes.beam([x,0,13.72],[x,0,-3.9],.143,teal);
      // 末端拉索卡箍随网底调整线长，不把曝气杆与鱼群活动区隔断。
      for(const z of stayAnchors){
        tubes.cyl(.205,.19,[x,0,z],steel,[pi/2,0,0]);
        tubes.box([.49,.078,.19],[x,-.12,z],white);
        tubes.cyl(.087,.14,[x,-.21,z],navy);
      }
      for(let j=0;j<7;j++){
        const z=-3.85+j*.82;
        tubes.cyl(.182,.15,[x,.17,z],steel);
        tubes.cyl(.221,.065,[x,.269,z],white);
        tubes.cyl(.188,.036,[x,.318,z],navy);
        for(let i=0;i<6;i++){
          const a=i*pi/3;
          tubes.cyl(.031,.015,[x+.119*Math.sin(a),.337,z+.119*Math.cos(a)],teal);
        }
      }
    }
    tubes.finish();
    const hangers=new THREE.Group();cage.add(hangers);
    const stays=parts(hangers);
    for(const x of [-4,4])for(const z of stayAnchors){
      stays.beam([x,0,z],[x,-1,z],.052,white);
      stays.beam([x-.29,-1,z],[x+.29,-1,z],.065,teal);
    }
    stays.finish();
    // 循环泵机座、进水滤网和回水弯管。供电切换后由支路功率驱动出水动画。
    m.box([2.65,.18,1.43],[6.55,2.18,15.67],steel);
    m.round(.48,1.54,[6.91,2.76,15.64],teal,[0,0,pi/2]);
    for(let j=0;j<11;j++)m.round(.51,.042,[6.41+.097*j,2.76,15.64],navy,[0,0,pi/2]);
    m.box([1.76,.12,1.131],[6.978,2.311,15.64],teal);
    for(const x of [6.23,7.71])for(const z of [15.149,16.132])m.cyl(.062,.07,[x,2.395,z],steel);
    m.round(.62,.74,[5.93,2.84,15.64],white,[0,0,pi/2]);
    m.round(.27,.81,[5.93,3.42,15.64],white);
    m.round(.207,2.5,[5.93,3.79,14.39],white,[pi/2,0,0]);
    m.round(.207,.482,[5.93,3.61,12.985],white,[.711,0,0]);
    m.round(.22,.089,[5.93,3.454,12.85],steel,[.711,0,0]);
    m.round(.187,.031,[5.93,3.41,12.81],navy,[.711,0,0]);
    m.cyl(.242,.83,[5.93,3.81,14.32],teal,[pi/2,0,0]);
    m.beam([5.56,2.82,15.64],[5.01,2.82,15.64],.2,navy);
    // 吸水管在外栏上方转折。内栏处出水管用独立抱箍和双立柱固定。
    m.beam([5.01,2.82,15.64],[5.01,3.59,15.64],.2,navy);
    m.beam([5.01,3.59,15.64],[5.01,3.59,17.44],.2,navy);
    m.beam([5.01,3.59,17.44],[5.01,-2.56,17.44],.2,navy);
    for(const z of [15.64,17.44])m.orb([.201,.201,.201],[5.01,3.59,z],navy);
    for(const dx of [-.217,.217]) m.beam([5.93+dx,2.1,15.21],[5.93+dx,3.79,15.21],.054,steel);
    for(const z of [14,14.64,15.21])m.cyl(.266,.093,[5.93,3.79,z],steel,[pi/2,0,0]);
    m.cyl(.36,1.14,[5.01,-2.72,17.44],steel);
    // 海水吸入管在平台外缘通过抱箍与甲板连接。
    for(const y of [.86,2.18]){
      m.cyl(.255,.17,[5.01,y,17.44],steel);
      m.beam([5.01,y,17.42],[5.01,y,16.7],.127,white);
    }
    // 摄像头镜筒、俯仰支架及镜片，指向本笼水域。
    for(const dx of [-.34,.34])m.box([.076,.55,.73],[5.72+dx,5.93,-14.42],steel);
    m.round(.27,.29,[5.72,5.91,-13.81],navy,[pi/2,0,0]);
    m.round(.21,.04,[5.72,5.91,-13.653],teal,[pi/2,0,0]);
    m.round(.165,.042,[5.72,5.91,-13.63],'#062330',[pi/2,0,0]);
    const fittings=new THREE.Group();cage.add(fittings);
    cameraDetails(fittings,index);
    m.box([.83,.071,1.24],[5.72,6.29,-14.29],white);
    m.box([4,1.14,.22],[0,2.49,17.11],navy);
    sign(cage,p.id,3.93,1.1,[0,2.51,17.226]);
    m.orb([.206,.206,.206],[5.93,3.79,13.14],white);
    m.orb([.212,.212,.212],[5.93,3.76,15.64],white);
    m.finish();
    const waterfall=returnStream(cage);
    const robot=new THREE.Group();cage.add(robot);
    const brush=parts(robot);
    // 两道承压边框包住检修盖，外侧滚刷沿网面转动，歧管跨过防护栏接到喷嘴。
    brush.box([1.47,.82,.55],[0,0,0],navy);
    for(const y of [-.383,.383]){
      brush.box([1.161,.077,.19],[0,y,.361],steel);
      brush.box([1.159,.022,.046],[0,y,.461],white);
    }
    for(const x of [-.545,.545]){
      brush.box([.061,.775,.174],[x,0,.355],steel);
      brush.box([.027,.73,.068],[x,0,.431],safety);
      for(const y of [-.376,-.183,.195,.376])brush.cyl(.022,.035,[x,y,.489],white,[pi/2,0,0]);
    }
    for(const x of [-.65,.65])brush.cyl(.31,1.14,[x,0,0],navy);
    brush.box([1.027,.678,.15],[0,0,.366],teal);
    for(let i=0;i<6;i++)brush.box([.051,.56,.16],[i*.16-.41,0,.403],navy);
    for(const x of [-.65,.65])for(const y of [-.43,-.26,-.09,.08,.25,.42])brush.cyl(.33,.087,[x,y,0],steel);
    for(const x of [-.46,.46]){
      brush.beam([x,.307,.42],[x,.307,.508],.094,navy);
      brush.beam([x,.307,.507],[x,.307,.525],.073,steel);
      brush.beam([x,.307,.526],[x,.307,.542],.055,'#fff2bb');
    }
    for(const side of [-1,1]){
      const x=side*.65;
      for(const y of [-.566,.566]){
        brush.round(.348,.064,[x,y,0],steel);
        brush.round(.267,.085,[x,y,0],navy);
        brush.round(.158,.114,[x,y,0],safety);
        brush.round(.094,.122,[x,y,0],steel);
      }
      const tube=new THREE.CatmullRomCurve3([[side*.13,.35,.23],[side*.13,.511,.337],[side*.36,.501,.41],
        [side*.54,.482,.41],[side*.951,.48,.339],[side*1.106,.433,.224],[side*1.131,.264,.129]].map(p=>new THREE.Vector3(...p)));
      robot.add(new THREE.Mesh(new THREE.TubeGeometry(tube,30,.033,10,false),
        new THREE.MeshStandardMaterial({color:'#afbfc9',roughness:.27,metalness:.53})));
      for(const y of [-.267,-.153,-.08,.08,.153,.267])
        brush.round(.067,.048,[side*1.036,y,-.025],y>0?steel:white);
    }
    brush.box([.932,.215,.044],[0,.143,.486],steel);
    for(const dx of [-.417,.417])for(const y of [.21,.077])brush.cyl(.013,.023,[dx,y,.509],white,[pi/2,0,0]);
    brush.finish();
    const rollers=[];
    for(const x of [-.65,.65]){
      const roller=new THREE.Group();roller.position.x=x;robot.add(roller);
      const teeth=parts(roller);
      for(let i=0;i<9;i++){
        const theta=i*tau/9;
        teeth.cyl(.036,1.1,[.34*Math.cos(theta),0,.34*Math.sin(theta)],i%3?navy:safety);
      }
      teeth.finish();rollers.push(roller);
    }
    sign(robot,'CW-'+String(index+1).padStart(2,'0')+'   清网机',.79,.161,[0,.143,.51]);
    // 清网机的供电缆连接甲板收缆端，沿网内侧留出弧垂。两侧滚刷工作时同步喷洗。
    const cable=new THREE.BufferGeometry(),rope=new THREE.BufferAttribute(new Float32Array(51),3);
    cable.setAttribute('position',rope);
    const leash=new THREE.Line(cable,new THREE.LineBasicMaterial({color:'#e7b540'}));leash.frustumCulled=false;cage.add(leash);
    const jets=new THREE.InstancedMesh(new THREE.SphereGeometry(.028,6,4),new THREE.MeshBasicMaterial({color:'#aeedff',opacity:.5,transparent:true,depthWrite:false}),112);
    jets.frustumCulled=false;jets.renderOrder=5;robot.add(jets);
    const mist=new THREE.Object3D();
    const nozzles=parts(robot);
    nozzles.cyl(.108,.18,[0,.515,0],navy);
    for(const sign of [-1,1]){
      nozzles.round(.058,.787,[sign*1.131,.015,.129],steel);
      for(const y of [-.36,.36]){
        nozzles.box([.35,.052,.076],[sign*.967,y,.129],navy);
        nozzles.cyl(.082,.062,[sign*1.131,y,.129],safety);
      }
      for(const h of [-.24,0,.24]){
        // 弯头朝向网面。喷口至触网点的轴线向内收拢至滚刷外缘。
        nozzles.beam([sign*1.131,h+.082,.129],[sign*1.206,h+.086,-.015],.04,steel);
        nozzles.orb([.05,.05,.05],[sign*1.206,h+.086,-.015],navy);
        nozzles.beam([sign*1.206,h+.086,-.015],[sign*1.147,h+.003,-.106],.04,safety);
        nozzles.beam([sign*1.147,h+.003,-.106],[sign*1.101,h-.052,-.171],.028,white);
      }
    }
    nozzles.finish();
    // 三对喷流先沿喷头轴线打到网面，回流水雾沿网切向外扩并缓慢上浮，停泵即停。
    function jetPoint(j,f,target){
      const side=j%2?-1:1,seed=j*7.813;
      const spray=Math.min(1,2.2*f),drift=Math.max(0,(2.2*f-1)/1.2);
      const breadth=.015*spray+.061*drift;
      target.set(side*(1.101-.142*spray+drift*(.315+.104*Math.sin(seed))+breadth*Math.cos(seed*7)),
        .24*(j%3-1)-.052-.148*spray+breadth*1.8*Math.sin(seed*3)+.224*drift*drift,
        -.171-.188*spray+drift*(.049+.034*Math.sin(seed*5)));
    }
    const wash=new THREE.Vector3();
    const plumePos=new THREE.BufferAttribute(new Float32Array(3*336),3);
    const plumeGeo=new THREE.BufferGeometry();plumeGeo.setAttribute('position',plumePos);
    const plume=new THREE.Points(plumeGeo,new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,
      vertexShader:`void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*p;
        gl_PointSize=clamp(83./max(.5,-p.z),2.,33.);
      }`,
      fragmentShader:`void main(){
        vec2 d=2.*gl_PointCoord-1.;
        float a=pow(max(0.,1.-dot(d,d)),2.);
        gl_FragColor=vec4(.76,.97,1.,a*.306);
      }`
    }));
    plume.frustumCulled=false;plume.renderOrder=4;robot.add(plume);
    const ring=new THREE.Mesh(new THREE.RingGeometry(16.39,16.78,6),new THREE.MeshBasicMaterial({color:'#81fff0',side:THREE.DoubleSide,transparent:true,opacity:.91,depthWrite:false}));
    ring.rotation.x=-pi/2;ring.position.y=2.21;ring.visible=false;cage.add(ring);
    // 总览选择采用亮边和深色衬边。水下设备特写不显示选择面。
    const rim=new THREE.Mesh(new THREE.RingGeometry(15.92,16.79,6),
      new THREE.MeshBasicMaterial({color:'#6bffed',transparent:true,opacity:.96,side:THREE.DoubleSide,depthWrite:false,toneMapped:false}));
    const inset=new THREE.Mesh(new THREE.RingGeometry(15.51,16.95,6),
      new THREE.MeshBasicMaterial({color:'#00334e',transparent:true,opacity:.76,side:THREE.DoubleSide,depthWrite:false,toneMapped:false}));
    rim.renderOrder=9;inset.renderOrder=8;rim.visible=false;
    rim.add(inset);ring.add(rim);
    const alert=new THREE.Mesh(new THREE.RingGeometry(15.02,16.53,6),
      new THREE.MeshBasicMaterial({color:'#ff9935',transparent:true,opacity:.94,side:THREE.DoubleSide,depthWrite:false,toneMapped:false}));
    const haze=new THREE.Mesh(new THREE.RingGeometry(14.2,16.84,6),
      new THREE.MeshBasicMaterial({color:'#fd6927',transparent:true,opacity:.33,side:THREE.DoubleSide,depthWrite:false,toneMapped:false}));
    haze.renderOrder=6;alert.add(haze);
    alert.visible=false;alert.renderOrder=7;alert.rotation.x=-pi/2;alert.position.y=1.83;cage.add(alert);
    const setDepth=net(cage),spray=particles(cage);
    // 水面以下三根牵引缆随网底位置收放。
    const lines=new THREE.Group();cage.add(lines);
    const cables=parts(lines);
    cables.beam([-6.18,0,13.61],[-6.18,-1,13.61],.055,steel);
    for(const a of [0,4*pi/3])cables.beam(at(a,16.31,0),at(a,16.31,-1),.047,steel);
    cables.finish();
    let travel=0;
    const setDetail=cageDetail(cage);
    return {cage,ring,rim,alert,robot,diffusers,update(u,t,dt,near,waveHeight) {
      if(alert.visible)alert.material.opacity=.84+.16*Math.cos(3.1*t);
      setDetail(near);
      // 远景保留网架、鱼群、回水流与功率驱动的海面泡沫，不绘制水下微小构件。
      fittings.visible=diffusers.visible=hangers.visible=robot.visible=lines.visible=leash.visible=near;
      diffusers.position.y=-diffuserDepth(u.depth);
      hangers.position.y=diffusers.position.y;
      hangers.scale.y=u.depth+diffusers.position.y;
      if(u.kw.cleaning>0)rollers.forEach((r,i)=>r.rotation.y+=(i?-1:1)*dt*2.3*u.kw.cleaning);
      waterfall(u.kw.pump,t,near,waveHeight);
      if(u.kw.cleaning>0)travel+=dt*.35*Math.min(1,u.kw.cleaning/5);
      const height=3.15+1.86*Math.cos(travel);
      const wall=-16.9*Math.sqrt(3)/2*(1-.06*height/u.depth);
      robot.position.set(4*Math.sin(travel),-height,wall+.37);
      robot.rotation.x=-Math.atan(.06*16.9*Math.sqrt(3)/2/u.depth);
      const anchor=robot.position;
      for(let i=0;i<=16;i++){
        const f=i/16;
        rope.setXYZ(i,f*anchor.x,2.12+f*(anchor.y+.53-2.12),-14.96+f*(anchor.z+14.96)+.52*Math.sin(f*pi));
      }
      rope.needsUpdate=true;
      jets.visible=plume.visible=near&&u.kw.cleaning>0;
      if(plume.visible){
        for(let j=0;j<plumePos.count;j++){
          jetPoint(j,(t*1.48+j*.61803)%1,wash);
          plumePos.setXYZ(j,wash.x,wash.y,wash.z);
        }
        plumePos.needsUpdate=true;
      }
      if(jets.visible)for(let j=0;j<jets.count;j++){
        const f=(j*.618+t*1.65)%1;
        jetPoint(j,f,mist.position);
        mist.scale.setScalar((.54+.38*Math.cos(j*7))*(1-.54*f));mist.updateMatrix();jets.setMatrixAt(j,mist.matrix);
      }
      if(jets.visible)jets.instanceMatrix.needsUpdate=true;
      drum.rotation.x=u.depth/.6;lines.scale.y=u.depth;setDepth(u.depth,near,robot,jets.visible&&dt>0);spray(u,t,ring.visible&&!rim.visible,near);
    }};
  });
  return cages;
}
