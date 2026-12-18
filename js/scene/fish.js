/** 黄尾鱼形态示意。沿体轴构造非对称截面，背腹变色，独立眼、鳃盖、胸腹鳍、叉尾。
 * 鱼体横波在顶点阶段逐节计算，头部稳定，后半身和尾柄摆幅随游速递增。
 */
import * as THREE from 'three';
import { School } from '../sim/school.js';

const vert=`
attribute vec4 swim;
uniform float inspection;
varying float visibility;
attribute vec3 pigment;
attribute float tissue;
uniform float time;
varying vec3 P,N,base,B;
varying float type;
void main(){
  // 只在镜头近裁切区淡出整条鱼，检查设备时为取景中心留出视线。运动与计数不变。
  vec3 center=(modelViewMatrix*instanceMatrix)[3].xyz;
  float radius=length(center);
  float cover=inspection*(1.-smoothstep(1.1,2.5,length(center.xy)))*(1.-smoothstep(5.,6.7,radius));
  visibility=smoothstep(2.05,3.38,radius)*(1.-cover);
  vec3 p=position; B=p;
  // 鼻尖到叉尾使用完整归一化弧长，尾柄与尾尖连续摆动。转弯时减小尾部横摆，
  // 并按行波斜率的均方近似缩短纵向投影，避免高速姿态把脊柱拉成长钩。
  float s=clamp((.513-p.x)/1.107,0.,1.);
  float phase=swim.x-s*6.55;
  float amp=(.064+.034*min(2.45,swim.y))*(1.-.64*abs(swim.z));
  // 转弯时脊柱中段先向内弯，尾柄随行波滞后扫动。鳃盖绕前缘微微张合。
  float off=amp*pow(s,1.7)*sin(phase)+.34*swim.z*s*s;
  if(tissue<.5 && p.x>.28){
    float gill=(1.-smoothstep(.005,.043,abs(p.x-.305)))*(1.-smoothstep(.036,.098,abs(p.y)));
    p.z*=1.+.051*gill*(.5+.5*sin(swim.x*.53));
    p.y-=.006*smoothstep(.423,.51,p.x)*(1.-smoothstep(-.036,-.013,p.y))*(.6+.4*sin(swim.x*.57));
  }
  // 眼和鳃盖随头部收窄，保持侧扁鱼体。胸鳍末梢随流速向后收拢。
  p.z*=1.-.14*smoothstep(.04,.414,p.x);
  if(tissue==2.){
    float tip=smoothstep(.094,.18,abs(position.z));
    p.x-=.017*tip*swim.y;
    p.z*=1.-.16*tip*swim.y;
  }
  p.z+=off;
  p.x+=2.2*amp*amp*pow(s,4.4);
  float dx=(amp*pow(s,.7)*(6.55*s*cos(phase)-1.7*sin(phase))-.68*swim.z*s)/1.107;
  if(tissue==2.) p.y+=sin(swim.x*.66+1.)*.032*abs(position.z)*5.;
  vec3 n=normalize(vec3(normal.x-dx*normal.z,normal.y,normal.z));
  vec4 world=modelMatrix*instanceMatrix*vec4(p,1.);
  P=world.xyz; N=normalize(mat3(modelMatrix*instanceMatrix)*n);
  base=pigment*vec3(.96+swim.w*.186,.98+swim.w*.094,1.-swim.w*.077); type=tissue;
  gl_Position=projectionMatrix*viewMatrix*world;
}`;
const frag=`
varying vec3 P,N,base,B;
varying float type;
uniform float time,night,submerged;
varying float visibility;
void main(){
  if(visibility<.03)discard;
  vec3 n=normalize(N); if(!gl_FrontFacing && type>1.5)n=-n;
  vec3 eye=normalize(cameraPosition-P),L=normalize(vec3(-.55,1.,.5));
  float side=1.-abs(dot(eye,n));
  float spec=pow(max(0.,dot(reflect(-L,n),eye)),18.);
  float caustic=sin(P.x*4.7+time*1.4+sin(P.z*3.2+.8*time))+sin(P.z*5.6+1.5*cos(P.x*3.9+time));
  vec3 rgb=base*(.72+.29*max(dot(n,L),0.)+.34*smoothstep(.45,1.76,caustic));
  if(type<.5)rgb+=vec3(.54,.83,.91)*(.12*side+.38*spec+.18*pow(max(0.,n.y),9.));
  if(type<.5 && B.x>.269){
    // 吻缘沿下颌向两侧展开。鳃盖弧线和其后的窄阴影过渡到银色胸腹。
    float detail=1.-smoothstep(8.,19.,length(cameraPosition-P));
    float arc=B.x-(.299+3.4*(B.y+.009)*(B.y+.009));
    float gill=(1.-smoothstep(.041,.105,abs(B.y)))*smoothstep(.023,.059,abs(B.z));
    float chin=B.y+.023+.014*min(1.,abs(B.z)*18.);
    float jaw=smoothstep(.409,.47,B.x)*(1.-smoothstep(.0025,.0076,abs(chin)));
    float lip=smoothstep(.447,.49,B.x)*(1.-smoothstep(.0045,.013,abs(chin+.002)));
    float nose=length((B.xy-vec2(.462,.005))*vec2(.66,1.));
    rgb*=1.-detail*(.19*lip+.52*(1.-smoothstep(.002,.0055,nose)));
    rgb+=vec3(.039,.047,.046)*detail*lip*smoothstep(-.001,.002,chin);
    rgb*=1.-detail*(.44*gill*(1.-smoothstep(.001,.009,abs(arc)))+.77*jaw);
    rgb+=vec3(.16,.18,.18)*gill*detail*(1.-smoothstep(.003,.012,abs(arc-.011)));
  }
  if(type<.5 && B.x<.285 && B.x>-.34){
    // 体侧重叠鳞片的微反光。远处衰减，避免缩小时出现摩尔纹。
    vec2 q=B.xy*vec2(65.,86.);
    q.x+=.5*mod(floor(q.y),2.);
    float scale=length((fract(q)-vec2(.48,.42))*vec2(.75,1.));
    rgb+=vec3(.064,.081,.09)*(smoothstep(.28,.41,scale)-.45)*(1.-smoothstep(3.,11.,length(cameraPosition-P)));
    rgb+=vec3(.018,.061,.075)*sin(B.x*45.)*smoothstep(.028,.1,B.y);
  }
  // 高低明度细条纹打破同一批鱼在逆光时过于均匀的腹部底色。
  if(type<.5){
    float edge=smoothstep(.005,.092,abs(B.z));
    rgb*=.847+.157*edge;
    rgb+=vec3(.032,.045,.039)*edge*sin(15.*B.y+36.*B.x);
  }
  float tissueAlpha=1.;
  if(type>1.5){
    // 鳍条从根部放射，掠光和薄膜的透光效果随角度变化，远景抑制细纹闪烁。
    vec2 anchor=B.x<-.365?vec2(-.38,.006):type<2.5&&abs(B.z)>.088?vec2(.275,-.015):B.y<0.?vec2(.15,-.086):vec2(.094,.112);
    float angle=atan(B.y-anchor.y,.001+abs(B.x-anchor.x));
    float ribs=cos(angle*42.+B.x*12.);
    float finDetail=1.-smoothstep(.13,.61,fwidth(angle)*49.);
    float film=smoothstep(.008,.18,distance(B.xy,anchor));
    rgb*=1.+.29*ribs*finDetail;
    float glint=pow(abs(dot(n,normalize(vec3(.32,.85,-.24)))),5.);
    rgb=mix(rgb,vec3(.13,.58,.67),(.039+.28*film)*(.86-.51*side));
    rgb+=vec3(.36,.38,.22)*(.44*side+.55*spec+.26*glint);
    tissueAlpha=clamp(.96-(type<2.5?.42:.24)*film+.14*finDetail*ribs,.46,1.);
  }
  float depth=clamp(-P.y*.056,0.,1.);
  rgb*=vec3(1.-depth*.48,1.-depth*.14,1.-depth*.09);
  rgb*=1.-.37*night;
  rgb*=vec3(.87,.98,1.);
  vec3 fog=mix(vec3(.008,.295,.403),vec3(.02,.17,.25),night);
  float haze=1.-exp(-.076*max(0.,length(cameraPosition-P)-1.75)*submerged);
  gl_FragColor=vec4(mix(rgb,fog,haze),visibility*tissueAlpha);
}`;

/** 鱼体 X 正向为头部。颜色是为水下环境配置的显示色。 */
function geometry(detailed=true) {
  const points=[],colors=[],types=[],indices=[];
  function point(p,c,type=0){
    points.push(...p);colors.push(...c);types.push(type);return types.length-1;
  }
  function fin(points,tip,base,type=3) {
    if(detailed&&type>1){
      // 从鳍根向后缘放射出扇形网格，鳍条之间有微小弧度。尾叶保留连续的 V 形后缘。
      const root=points[0],pivot=point(root,base,type);
      let last=point(points[1],tip,type);
      for(let k=1;k<points.length-1;k++){
        const a=points[k],b=points[k+1];
        for(let i=1;i<=9;i++){
          const f=i/9,bow=Math.sin(f*Math.PI);
          const v=a.map((x,j)=>x+(b[j]-x)*f);
          v[0]+=bow*(type===3&&root[0]<-.32?.012:.006);
          v[2]+=(type===2?Math.sign(root[2]):1)*bow*(.009+.002*Math.sin(f*26.));
          const mix=(k-1+f)/(points.length-2);
          const id=point(v,tip.map((c,j)=>c*(1-mix)+base[j]*mix),type);
          indices.push(pivot,last,id);last=id;
        }
      }
      return;
    }
    const ids=points.map((p,i)=>point(p,i===1?tip:base,type));
    for(let j=1;j<ids.length-1;j++)indices.push(ids[0],ids[j],ids[j+1]);
  }
  const back=[.052,.205,.287],silk=[.72,.87,.89],gold=[.98,.74,.18],bone=[.62,.55,.25],ink=[.012,.047,.073];
  const sections=[
    [.51,.007,.016,-.022],[.491,.03,.032,-.016],[.452,.06,.052,-.008],[.394,.087,.073,0],[.345,.103,.085,.003],
    [.311,.111,.088,.006],[.298,.109,.087,.006],[.292,.111,.089,.006],[.218,.124,.094,.009],
    [.14,.128,.094,.012],[.038,.12,.088,.014],[-.07,.104,.075,.014],[-.19,.074,.054,.012],
    [-.283,.045,.037,.01],[-.356,.027,.021,.007],[-.413,.025,.018,.006],[-.443,.038,.014,.006]
  ];
  // 远景保留轮廓、鳍和尾柄，省去不足一像素的鳞眼；两个模型共用同一组姿态。
  const count=detailed?32:6;
  sections.forEach(([x,h,r,off],i)=>{
    if(!detailed && i%2===1)return;
    for(let j=0;j<count;j++){
      const a=j/count*Math.PI*2,y=Math.sin(a),z=Math.cos(a);
      const bright=THREE.MathUtils.smoothstep(y,-.08,.76);
      let col=silk.map((v,k)=>v+(back[k]-v)*bright);
      if(y<-.18)col=[.9,.956,.95];
      if(Math.abs(y)<.06&&x<.38)col=[.89,.782,.28];
      if(detailed&&i===6&&y<.43&&y>-.93)col=[.49,.65,.68];
      const b=point([x+.024*y*y*(detailed&&i>=5&&i<=7?1:0),off+y*h,z*r],col);
      if(i){
        const k=j===count-1?b-count+1:b+1;
        indices.push(b-count,k-count,b,k-count,k,b);
      }
    }
  });
  // 尾叶分开，形成清晰的 V 形后缘；背鳍和臀鳍的硬棘向后收尖。
  if(detailed){
    // 口裂内面向内收，吻部正对镜头时封住截面，保留上下唇边缘。
    const c=point([.504,-.022,0],ink,1);
    for(let j=0;j<count;j++)indices.push(c,(j+1)%count,j);
  }
  for(const side of [-1,1]){
    fin([[-.38,.005,0],[-.594,.006+side*.171,0],[-.563,.006+side*.10,0],[-.481,.006,0]],gold,[.79,.61,.105]);
    // 根部的深色窄硬棘给透明尾叶留下清晰前缘。
    fin([[-.376,.01,0],[-.59,.006+side*.167,0],[-.429,.006+side*.025,0]],gold,bone,1);
    fin([[.275,-.015,side*.091],[.017,-.087,side*.174],[.158,-.024,side*.131],[.25,.007,side*.092]],gold,[.29,.46,.44],2);
    fin([[.114,-.087,side*.046],[-.022,-.157,side*.064],[.06,-.081,side*.058]],gold,bone,2);
    if(!detailed)continue;
    // 眼球、虹膜、瞳孔与角膜亮点。
    for(const [x,y,z,r,color] of [[.404,.02,.074,.024,ink],[.404,.02,.077,.0205,gold],[.406,.02,.081,.015,ink],[.411,.026,.084,.0049,[1,1,1]]]){
      const c=point([x,y,side*(z+.005)],color,1);
      for(let k=0;k<12;k++){
        const a=k*Math.PI/6;
        point([x+r*Math.cos(a),y+r*Math.sin(a),side*(z-r*.38*Math.cos(a))],color,1);
        indices.push(c,c+1+k,c+1+(k+1)%12);
      }
    }
    fin([[.513,-.023,0],[.435,-.039,side*.054],[.49,-.027,side*.032]],ink,ink,1);
  }
  fin([[.205,.115,0],[.078,.191,0],[-.011,.126,0]],back,[.1,.3,.37]);
  fin([[.04,.115,0],[-.065,.181,0],[-.173,.087,0],[-.334,.036,0]],bone,[.205,.415,.455]);
  fin([[-.028,-.087,0],[-.151,-.135,0],[-.305,-.029,0]],gold,bone);
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  g.setAttribute('pigment',new THREE.Float32BufferAttribute(colors,3));
  g.setAttribute('tissue',new THREE.Float32BufferAttribute(types,1));
  g.setIndex(indices);g.computeVertexNormals();return g;
}

export function createSchools(cages) {
  const uniforms={inspection:{value:0},time:{value:0},night:{value:0},submerged:{value:0}};
  const mat=new THREE.ShaderMaterial({uniforms,alphaToCoverage:true,side:THREE.DoubleSide,vertexShader:vert,fragmentShader:frag});
  const base=geometry(),simple=geometry(false),obj=new THREE.Object3D();
  const schools=cages.map(({cage},index)=>{
    const sim=new School(index),n=sim.fish.length,geo=base.clone(),lod=simple.clone();
    const motion=new THREE.InstancedBufferAttribute(new Float32Array(n*4),4);
    geo.setAttribute('swim',motion);lod.setAttribute('swim',motion);
    const fish=new THREE.InstancedMesh(geo,mat,n);fish.name='黄尾鱼群 '+(index+1);
    fish.instanceMatrix.setUsage(THREE.DynamicDrawUsage);fish.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,-6,0),18);cage.add(fish);
    const mouths=sim.fish.map(()=>new THREE.Vector3());
    return {fish,sim,motion,geo,lod,mouths};
  });
  function update(frame,dt,t,camera,inspection) {
    uniforms.inspection.value=inspection?1:0;
    uniforms.time.value=t;uniforms.submerged.value=camera.position.y<0?1:0;
    const hour=frame.environment.hour;uniforms.night.value=hour<6||hour>=18?1:0;
    schools.forEach(({fish,sim,motion,geo,lod,mouths},i)=>{
      // 切到装置特写时六笼继续推进动力学，只跳过不可见的显卡数据上传。
      sim.advance(dt,frame.pens[i]);
      if(!fish.parent.visible)return;
      fish.geometry=camera.position.distanceTo(fish.parent.position)<39?geo:lod;
      sim.fish.forEach((f,j)=>{
        obj.position.set(f.x,f.y,f.z);obj.scale.setScalar(f.size);
        obj.rotation.set(f.bank,f.yaw,f.pitch,'YZX');
        obj.updateMatrix();fish.setMatrixAt(j,obj.matrix);
        // 与网箱局部坐标一致。入水饵粒只在接近吻端时移除，不用鱼体中心代替口部。
        mouths[j].set(.502,-.024,0).applyMatrix4(obj.matrix);
        motion.setXYZW(j,f.phase,Math.hypot(f.vx,f.vy,f.vz),f.bank,Math.cos(f.seed));
      });
      motion.needsUpdate=true;fish.instanceMatrix.needsUpdate=true;
    });
  }
  return {schools,update};
}
