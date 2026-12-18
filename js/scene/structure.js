/** 海工构件。静态梁柱按部件合并，合批后仍保留笼号与设备级拾取。 */
import * as THREE from 'three';
export const steel='#41677a', safety='#ffb323', white='#e7eff1', navy='#143549', deck='#789399', teal='#00978d';
const up = new THREE.Vector3(0,1,0);
const vector = a => new THREE.Vector3(...a);
const box = new THREE.BoxGeometry(), cylinder = new THREE.CylinderGeometry(1,1,1,12);
const sleeve=new THREE.CylinderGeometry(1,1,1,40);
const fast = new THREE.CylinderGeometry(1,1,1,6), ball=new THREE.SphereGeometry(1,16,12);
// 远距下细栏杆宽度不足一像素，沿用实例矩阵，省去端帽及不可分辨的圆弧切分。
const farGeometry=new Map([[fast,new THREE.CylinderGeometry(1,1,1,5,1,true)],
  [cylinder,new THREE.CylinderGeometry(1,1,1,8)],[sleeve,cylinder],[ball,new THREE.SphereGeometry(1,7,5)]]);
export function cageDetail(cage){
  const parts=[];
  cage.traverse(item=>{
    const near=item.geometry,far=farGeometry.get(near);
    if(far)parts.push({item,near,far});
  });
  let last;
  return detailed=>{
    if(detailed===last)return;
    last=detailed;
    for(const {item,near,far} of parts)item.geometry=detailed?near:far;
  };
}
export const at = (a,r,y) => [Math.cos(a)*r,y,Math.sin(a)*r];
export const offset = (p,x,y,z) => [p[0]+x,p[1]+y,p[2]+z];

/** 用实例矩阵及实例色编码固定形状。同一父组的不同颜色只需一次绘制。 */
export function parts(parent) {
  const parts=new Map(), transform=new THREE.Object3D();
  function add(geometry,color,p,scale,rotation=[0,0,0]) {
    if(!parts.has(geometry)) parts.set(geometry,[]);
    transform.position.set(...p);transform.scale.set(...scale);
    if(rotation.isQuaternion) transform.quaternion.copy(rotation); else transform.rotation.set(...rotation);
    transform.updateMatrix();
    parts.get(geometry).push([transform.matrix.clone(),new THREE.Color(color)]);
  }
  function beam(a,b,r,color=steel,width=0) {
    const start=vector(a),end=vector(b),d=end.clone().sub(start),len=d.length();
    const rot=new THREE.Quaternion().setFromUnitVectors(up,d.normalize());
    add(width?box:fast,color,start.lerp(end,.5).toArray(),[r,len,width||r],rot);
  }
  function rail(a,b,height=1.05,color=white) {
    const start=vector(a),end=vector(b),n=Math.ceil(start.distanceTo(end)/2.5);
    for(let i=0;i<=n;i++) {
      const p=start.clone().lerp(end,i/n).toArray();
      beam(p,offset(p,0,height,0),.045,color);
    }
    for(const y of [height,height*.5])beam(offset(a,0,y,0),offset(b,0,y,0),.047,color);
  }
  return {
    box:(s,p,c,r)=>add(box,c,p,s,r),cyl:(r,h,p,c,rot)=>add(cylinder,c,p,[r,h,r],rot),
    round:(r,h,p,c,rot)=>add(sleeve,c,p,[r,h,r],rot),
    orb:(s,p,c)=>add(ball,c,p,s),beam,rail,
    finish(){
      for(const [geometry,items] of parts){
        const material=new THREE.MeshStandardMaterial({roughness:.56,metalness:.23});
        const mesh=new THREE.InstancedMesh(geometry,material,items.length);
        items.forEach(([matrix,color],i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,color);});
        mesh.castShadow=true;mesh.receiveShadow=true;
        parent.add(mesh);
      }
      parts.clear();
    }
  };
}

/** 甲板编号直接绘制在模型表面，能随镜头缩放、透视及遮挡。 */
export function sign(parent,text,w,h,p,angle=0,bg='#06304a',flat=false) {
  const canvas=document.createElement('canvas'); canvas.width=512;canvas.height=Math.round(512*h/w);
  const ctx=canvas.getContext('2d');
  ctx.fillStyle=bg;ctx.fillRect(0,0,512,canvas.height);
  ctx.font='bold '+(canvas.height*.74)+'px Bahnschrift, Microsoft YaHei';
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='white';ctx.fillText(text,256,canvas.height*.54,474);
  const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=4;
  const plane=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({map,toneMapped:false}));
  plane.position.set(...p);plane.rotation.order='YXZ';plane.rotation.y=angle;plane.rotation.x=flat?-Math.PI/2:0;
  parent.add(plane);
  return plane;
}
