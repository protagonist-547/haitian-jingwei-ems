/** 鱼群动力学引擎。坐标以笼中心海面为零点，单位 m、s。固定 1/40 秒半隐式欧拉积分。
 * 电力推演可以加速，鱼体保持自然秒游速。能否投料、流速和网底位置由实际供电后的帧决定。
 */
import { diffuserDepth, stayAnchors } from '../sim/farm.js';
import { CONFIG } from '../config.js';
export const fishStep = 1 / 40;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const pitchLimit=Math.tan(Math.PI/9);
const normal=Array.from({length:6},(_,i)=>[Math.cos((i+.5)*Math.PI/3),Math.sin((i+.5)*Math.PI/3)]);
// 用随体长缩放的脊柱胶囊近似鱼身。鱼头半径较小，尾叶只随体摆动，不参与碰撞。
// 先用外接球筛掉远邻，再求两条有限轴线的最近点，沿接触法线按质量分配修正量。
function resolveContact(a,b) {
  const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z,span=a.size+b.size;
  if(dx*dx+dy*dy+dz*dz>.303*span*span)return;
  const dot=a.nx*b.nx+a.ny*b.ny+a.nz*b.nz;
  const av=dx*a.nx+dy*a.ny+dz*a.nz;
  const bv=dx*b.nx+dy*b.ny+dz*b.nz;
  const lo=-.31,hi=.386;
  let u=clamp((av-bv*dot)/Math.max(1e-6,1-dot*dot),lo*a.size,hi*a.size);
  const v=clamp(u*dot-bv,lo*b.size,hi*b.size);
  u=clamp(av+v*dot,lo*a.size,hi*a.size);
  const x=dx+v*b.nx-u*a.nx,y=dy+v*b.ny-u*a.ny,z=dz+v*b.nz-u*a.nz;
  const radius=.157*span,d2=x*x+y*y+z*z;
  if(d2>=radius*radius)return;
  const d=Math.sqrt(d2),nx=d>1e-7?x/d:1,ny=d>1e-7?y/d:0,nz=d>1e-7?z/d:0;
  const aw=b.mass/(a.mass+b.mass),bw=1-aw;
  const shift=radius-d;
  a.x-=aw*shift*nx;a.y-=aw*shift*ny;a.z-=aw*shift*nz;
  b.x+=bw*shift*nx;b.y+=bw*shift*ny;b.z+=bw*shift*nz;
  // 水中接触耗散法向相对动量，切向分量保留，群游时自然擦身转向。
  const impulse=Math.max(0,(a.vx-b.vx)*nx+(a.vy-b.vy)*ny+(a.vz-b.vz)*nz)*1.04;
  a.vx-=aw*impulse*nx;a.vy-=aw*impulse*ny;a.vz-=aw*impulse*nz;
  b.vx+=bw*impulse*nx;b.vy+=bw*impulse*ny;b.vz+=bw*impulse*nz;
}
/** 曝气管和喷口的包围胶囊。快速提网时避让加速度有上限，接触后沿法线分离并消去朝内速度。 */
function avoidPipe(f,pipeY,floor){
  const dx=f.x-(f.x>0?4:-4),dy=f.y-pipeY,dz=Math.min(0,f.z+3.9);
  const r=.33+.59*f.size,d2=dx*dx+dy*dy+dz*dz;
  if(d2>=r*r)return;
  const d=Math.max(1e-8,Math.sqrt(d2));
  let nx=dx/d,ny=dy/d,nz=dz/d;
  // 管下净空不足时向两侧让开，不把鱼向下穿出底网。
  if(d<1e-7||pipeY+r*ny<floor){
    nx=dx>=0?1:-1;ny=nz=0;
    f.x+=nx*(r-Math.abs(dx));
  }else{
    f.x+=nx*(r-d);f.y+=ny*(r-d);f.z+=nz*(r-d);
  }
  const v=Math.min(0,nx*f.vx+ny*f.vy+nz*f.vz);
  f.vx-=v*nx;f.vy-=v*ny;f.vz-=v*nz;
}
// 在投饵浮筒正下方保留半米净空，按体长和最大俯仰角给背鳍与叉尾留出余量。
function keepClear(f,pipeY){
  const dx=f.x-(f.x>0?4:-4);
  if(f.y<pipeY && Math.abs(dx)<1){
    const radius=.043+.61*f.size;
    for(const z of stayAnchors){
      const dz=f.z-z;
      if(Math.abs(dz)>=radius)continue;
      const d=Math.hypot(dx,dz);
      if(d>=radius)continue;
      const nx=d>1e-7?dx/d:1,nz=d>1e-7?dz/d:0;
      f.x+=nx*(radius-d);f.z+=nz*(radius-d);
      const v=Math.min(0,nx*f.vx+nz*f.vz);
      f.vx-=nx*v;f.vz-=nz*v;
    }
  }
  const dist=Math.hypot(f.x,f.z+2.6);
  // 尾鳍和俯仰占用的高度随体长调整，筒底下方预留约 1 米净空。
  const limit=-.68-(.56+.406*f.size)*clamp((2.92-dist)/1.23,0,1);
  if(f.y>limit){f.y=limit;f.vy=Math.min(0,f.vy);}
}

function constrainSpeed(f) {
  const length=Math.hypot(f.vx,f.vy,f.vz);
  const scale=Math.min(1,2.65/Math.max(.01,length));
  f.vx*=scale;f.vz*=scale;
  const limit=Math.hypot(f.vx,f.vz)*pitchLimit;
  f.vy=clamp(f.vy*scale,-limit,limit);
}
export class School {
  constructor(index) {
    let seed=527+index*811;
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    this.t=0;this.rest=0;this.index=index;
    this.fish=Array.from({length:CONFIG.farm.fishPerPen},(_,i)=>{
      const a=rand()*6.283,r=Math.sqrt(rand())*8.3,s=i%4===0?-1:1;
      const size=.86+rand()*.56;
      return { x:r*Math.cos(a),y:-2-rand()*6.5,z:r*Math.sin(a)-.7,
        vx:s*(.65+rand()*.75),vy:rand()*.17-.085,vz:rand()-.5,phase:rand()*6.28,seed:rand()*62,
        size,mass:6*size**3,pace:.82+rand()*.46,bank:0 };
    });
    for(const f of this.fish){
      f.yaw=-Math.atan2(f.vz,f.vx);
      f.pitch=Math.atan2(f.vy,Math.hypot(f.vx,f.vz));
    }
  }

  advance(dt,u){
    this.rest+=Math.max(0,dt);
    while(this.rest>=fishStep-1e-9){this.rest-=fishStep;this.integrate(u);}
  }

  integrate(u){
    const dt=fishStep,t=this.t+=dt,fish=this.fish,feed=u.activeFeed;
    const pipeY=.175-diffuserDepth(u.depth);
    const currentX=u.current*Math.cos(this.index*1.047),currentZ=u.current*Math.sin(this.index*1.047);
    // 所有个体先在同一快照上求力，再一起更新速度和位置，避免遍历顺序造成偏向。
    for(let i=0;i<fish.length;i++){
      const f=fish[i];let ax=0,ay=0,az=0,n=0,sx=0,sy=0,sz=0;
      for(let j=0;j<fish.length;j++){
        if(i===j)continue;
        const b=fish[j],dx=b.x-f.x,dy=b.y-f.y,dz=b.z-f.z,d2=dx*dx+dy*dy+dz*dz;
        if(d2>18)continue;
        if(d2<2.44){
          const repel=Math.max(0,.49*(f.size+b.size)**2-d2)*2.52/(d2+.035);
          sx-=repel*dx;sy-=repel*dy;sz-=repel*dz;
        }
        n++;
        ax+=(b.vx-f.vx)*1.25+dx*.23;
        ay+=(b.vy-f.vy)*.9+dy*.17;
        az+=(b.vz-f.vz)*1.25+dz*.23;
      }
      const k=1/Math.max(1,n);
      ax=ax*k+sx;ay=ay*k+sy;az=az*k+sz;
      const phase=f.seed+t*.53;
      const wx=currentX+.12*Math.sin(t*.7+f.z),wz=currentZ+.09*Math.sin(phase+f.x*.7);
      const rx=f.vx-wx,ry=f.vy,rz=f.vz-wz,relative=Math.max(.06,Math.hypot(rx,ry,rz));
      const speed=Math.max(.1,Math.hypot(f.vx,f.vy,f.vz));
      // 肌肉推进沿体轴，动压阻力为 ρ Cd A |v-u|² / 2，质量随体长三次方增长。
      const drag=1025*.082*.062*f.size*f.size*.5/f.mass;
      // 饵料在水流中扩散，鱼沿不同方向绕食团盘旋，避免所有个体挤向一个点。
      const turn=t*(i%4===0?-.47:.51)+f.seed;
      const foodX=1.82*Math.sin(turn),foodZ=-2.6+1.51*Math.cos(turn),foodY=-1.93+.69*Math.sin(phase*.9);
      const dist=Math.hypot(foodX-f.x,foodZ-f.z,foodY-f.y);
      const cruise=f.pace*(1+.14*Math.sin(phase))*(feed?1.51+.48*clamp((dist-1)/4,0,1):1);
      const thrust=(drag*cruise*cruise+Math.max(0,cruise-speed)*1.5)/speed;
      ax+=f.vx*thrust-drag*relative*rx+.31*Math.sin(phase*.9+t*.4);
      az+=f.vz*thrust-drag*relative*rz+.31*Math.cos(phase+t*.46);
      ay+=f.vy*thrust-drag*relative*ry+.17*Math.sin(phase*1.35)-.98*f.vy;
      if(feed){
        const pull=Math.min(.94,3.45/Math.max(1,dist));
        ax+=(foodX-f.x)*pull;az+=(foodZ-f.z)*pull;ay+=(foodY-f.y)*pull*1.51;
        ax+=.87*Math.cos(turn);az-=.87*Math.sin(turn);
      }else{
        const targetY=-(.35+.14*Math.sin(f.seed+t*.22))*u.depth;
        ay+=.35*(targetY-f.y);
        // 以沿笼切向游动为主，保留独立避让、随机觅食和洋流扰动。
        ax+=.117*(1.85*Math.sin(.27*t+this.index)-f.x)+.098*f.z;
        az+=.112*(2.53*Math.cos(.35*t)-f.z)-.089*f.x;
      }
      // 预估半秒后的管线距离，先转向和上浮，尽量避免硬接触。
      const ahead=f.x+.5*f.vx;
      const dx=ahead-(ahead>0?4:-4),dy=f.y+.5*f.vy-pipeY,dz=Math.min(0,f.z+.5*f.vz+3.9);
      const d2=dx*dx+dy*dy+dz*dz;
      if(d2<4.84){
        const push=Math.max(0,2.2-Math.sqrt(d2))*1.62;
        ax+=dx*push;ay+=Math.max(.21,dy)*push;az+=dz*push;
      }
      if(f.y<pipeY+.3&&Math.abs(dx)<1.8){
        for(const z of stayAnchors){
          const dz=f.z+.5*f.vz-z,margin=1.8-Math.hypot(dx,dz);
          if(margin>0){ax+=dx*margin*2;az+=dz*margin*2;}
        }
      }
      const buoyRange=Math.hypot(ahead,f.z+2.6+.5*f.vz);
      if(buoyRange<3.35)ay-=Math.max(0,f.y+2.23+.26*f.vy)*(3.35-buoyRange)*1.47;
      // 用未来一小段时间的预估位置提前绕开网衣。极端提网时再做几何投影。
      for(const [x,z] of normal) {
        const gap=12.15-(f.x+f.vx*1.35)*x-(f.z+f.vz*1.35)*z;
        if(gap<2.6){ax-=x*(2.6-gap)*1.45;az-=z*(2.6-gap)*1.45;}
      }
      ay+=Math.max(0,1.82-u.depth-f.y)*2.7-Math.max(0,f.y+1.23)*2.9;
      // 鱼群高速争饵时提高纵向阻尼，避免绕饵点突然抬头或向下扎入鱼群。
      if(feed)ay-=.32*clamp((speed-1.15)/.92,0,1)*f.vy;
      const gain=Math.min(1,3.8/Math.max(.01,Math.hypot(ax,ay,az)));
      f.ax=ax*gain;f.ay=ay*gain;f.az=az*gain;
      f.bank+=(clamp((f.vx*az-f.vz*ax)/speed,-1,1)*.31-f.bank)*dt*4.7;
      f.phase+=dt*(4.2+4.1*relative/f.size);
    }
    for(const f of fish){
      f.vx+=f.ax*dt;f.vy+=f.ay*dt;f.vz+=f.az*dt;
      constrainSpeed(f);
      f.x+=dt*f.vx;f.y+=dt*f.vy;f.z+=dt*f.vz;
      const length=Math.max(.0001,Math.hypot(f.vx,f.vy,f.vz));
      f.nx=f.vx/length;f.ny=f.vy/length;f.nz=f.vz/length;
    }
    for(let i=1;i<fish.length;i++)for(let j=0;j<i;j++)resolveContact(fish[i],fish[j]);
    // 快速转向时，速度方向和鱼体朝向存在相位差。再用可见姿态的脊柱做一次接触修正，
    // 避免两尾鱼中心已经错开而吻部和躯干仍相交，随后统一约束网衣和硬件。
    for(const f of fish){
      constrainSpeed(f);
      // 接触冲量立即改变速度，姿态则以有限角速度跟随。水平角取最短转向，避免跨过正负 π 时翻身。
      const horizontal=Math.hypot(f.vx,f.vz);
      const turn=-Math.atan2(f.vz,f.vx)-f.yaw;
      const delta=(turn+Math.PI*3)%(Math.PI*2)-Math.PI;
      f.yaw+=clamp(delta*.36,-dt*3.1,dt*3.1);
      if(Math.abs(f.yaw)>Math.PI)f.yaw-=Math.sign(f.yaw)*2*Math.PI;
      f.pitch+=clamp((Math.atan2(f.vy,horizontal)-f.pitch)*.165,-dt*.98,dt*.98);
      const forward=Math.cos(f.pitch);
      f.nx=forward*Math.cos(f.yaw);f.ny=Math.sin(f.pitch);f.nz=-forward*Math.sin(f.yaw);
    }
    for(let i=1;i<fish.length;i++)for(let j=0;j<i;j++)resolveContact(fish[i],fish[j]);
    for(const f of fish){
      if(f.y<.85-u.depth){f.y=.85-u.depth;f.vy=Math.max(0,f.vy);}
      keepClear(f,pipeY);
      avoidPipe(f,pipeY,.85-u.depth);
      for(const [x,z] of normal){
        const d=f.x*x+f.z*z-12.62;
        if(d>0){
          f.x-=x*d;f.z-=z*d;
          const v=Math.max(0,f.vx*x+f.vz*z);f.vx-=x*v;f.vz-=z*v;
        }
      }
      constrainSpeed(f);
    }
  }
}
