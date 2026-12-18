/** 三维标注排版。引线保留真实投影，文字始终按可用屏宽排版，避免旋转后藏到侧栏。 */
import * as THREE from 'three';
import { names } from './farm.js';
import { signed, oxygenReading } from './alerts.js';
import { CONFIG } from '../config.js';
import { pens } from '../sim/farm.js';

const clamp = THREE.MathUtils.clamp;
const position = new THREE.Vector3();
const xPx = x => (x+1)*innerWidth/2;
const yPx = y => (1-y)*innerHeight/2;
/** 把屏幕像素位置转回锚点所在深度，使 CSS2D 标签和三维引线共用同一终点。 */
function screenToLocal(out, x, y, z, camera, parent) {
  out.set(2*x/innerWidth-1, 1-2*y/innerHeight, z).unproject(camera);
  return parent.worldToLocal(out);
}

export function createAnnotations(platform,rectifier,camera) {
  const scene=document.querySelector('#viewport'),stage=document.querySelector('.stage-overlay');
  const leaders=document.createElementNS('http://www.w3.org/2000/svg','svg');
  leaders.setAttribute('aria-hidden','true');leaders.classList.add('leaders');scene.append(leaders);
  const links=new Map();
  for (const [id,d] of platform.devices) {
    const path=document.createElementNS(leaders.namespaceURI,'path');
    path.setAttribute('stroke',d.labelElement.style.getPropertyValue('--device-color'));
    path.dataset.source=id;
    leaders.append(path);links.set(id,path);
  }
  const markers=pens.map((p,i)=>{
    const b=document.createElement('button');
    b.className='pen-pin';b.dataset.openPen=i;b.hidden=true;
    b.setAttribute('aria-label','查看'+p.id+'号网箱配电');scene.append(b);
    return b;
  });
  // 两列按部件编号安排。锚点始终跟随零件，避开居中模型和底部操作条。
  const columns=[[1,4,5,7,8,9,13,14],[2,3,6,10,11,12]];
  function exploded(bounds) {
    if (rectifier.explodedAmount<=.85) return;
    const slim=bounds.width<545;
    const widePhone=innerHeight<530&&innerWidth<=1150;
    const shortPortrait=innerWidth<=1150&&!widePhone&&innerHeight<640;
    const inset=clamp(bounds.width*.027,2,34);
    // 横屏两列向外展开，左列八个部件可用到复位键左侧的留白。
    const half=Math.min(bounds.width,innerHeight*(widePhone?1.78:1.14))*.5-inset;
    for(const [column,ids] of columns.entries()){
      const side=column?1:-1;
      const outer=innerWidth*.5+side*half;
      const top=widePhone?bounds.top+(column?49:31):shortPortrait?
        bounds.top+52+.33*(innerHeight-530):Math.max(125,bounds.top+(slim?88:93),innerHeight*.202);
      const bottom=widePhone?bounds.bottom-58:shortPortrait?
        Math.min(bounds.bottom-131,top+7*36):Math.min(innerHeight*.78,bounds.bottom-(innerWidth<=1150?189:109));
      ids.forEach((id,row)=>{
        const part=rectifier.parts[id-1];
        const anchor=part.pin.position;
        position.copy(anchor).applyMatrix4(part.pin.parent.matrixWorld).project(camera);
        const width=part.labelElement.offsetWidth||(slim?30:122);
        const x=outer-side*width/2;
        const pitch=(bottom-top)/(ids.length-1),margin=Math.max(0,pitch-36);
        const shift=id===10?-Math.min(48,(bottom-top)*.076,margin):id===9?-Math.min(21,(bottom-top)*.031,margin):id===12?-Math.min(96,(bottom-top)*.153,margin):0;
        const y=top+pitch*row+shift;
        screenToLocal(part.label.position,x,y,position.z,camera,part.label.parent);
        const elbow=screenToLocal(position,outer-side*(width+Math.min(20,inset)),y,position.z,camera,part.label.parent);
        const end=part.label.position;
        const coords=part.line.geometry.attributes.position;
        coords.setXYZ(0,anchor.x,anchor.y,anchor.z);
        coords.setXYZ(2,elbow.x,elbow.y,elbow.z);
        if(id===10){
          // 取法兰下沿和储能鳍片之间的投影间隙，海洋能引线绕至模型右侧再落到文字。
          const projectY=(x,y,z)=>yPx(position.set(x,y,z).applyMatrix4(part.pin.parent.matrixWorld).project(camera).y);
          const gap=(projectY(5.45,1.9,-.94)+projectY(3.6,2.385+part.group.position.y,2.8+part.group.position.z))*.5;
          position.copy(anchor).applyMatrix4(part.pin.parent.matrixWorld).project(camera);
          const z=position.z,px=xPx(position.x),py=yPx(position.y);
          const lane=Math.min(py-5,Math.max(py-innerHeight*.07,gap));
          screenToLocal(position,outer-side*(width+Math.min(20,inset)),lane,z,camera,part.label.parent);
          coords.setXYZ(2,position.x,position.y,position.z);
          screenToLocal(position,px,lane,z,camera,part.label.parent);
        }else if(id===11&&slim){
          // 窄屏上先水平引出储能端口，再向下连到编号，和下方插头的引线保持间距。
          position.copy(anchor).applyMatrix4(part.pin.parent.matrixWorld).project(camera);
          const x0=xPx(position.x),x1=outer-side*(width+Math.min(20,inset));
          screenToLocal(position,x0+clamp((x1-x0)*.40,0,28),yPx(position.y),position.z,camera,part.label.parent);
        }else if(id===9||id===12){
          position.copy(anchor).applyMatrix4(part.pin.parent.matrixWorld).project(camera);
          const offset=Math.max(7,Math.min(bounds.width*.018,innerHeight*.018));
          screenToLocal(position,xPx(position.x)+(id===12?38:0),yPx(position.y)+(id===12?-.1:1)*offset,position.z,camera,part.label.parent);
        }
        coords.setXYZ(1,position.x,position.y,position.z);
        coords.setXYZ(3,end.x,end.y,end.z);
        coords.needsUpdate=true;
      });
    }
  }
  // 汇流演示一次只标记当前机构，数值和流向与表内同一仿真帧绑定。
  const caption=document.createElement('div'),cue=document.createElementNS(leaders.namespaceURI,'path');
  caption.className='process-tag';caption.hidden=true;scene.append(caption);
  cue.setAttribute('stroke','#9af1f9');leaders.append(cue);
  const focus=[[-3.6,.9,4.74],[-3.5,2.83,-.65],[-4,2.18,1.68],[3.6,.9,4.84]];
  const titles=['三路合计','功率变换','母线汇流','双向储能'];
  const output=document.createElement('div'),loadLine=document.createElementNS(leaders.namespaceURI,'path');
  output.className='process-tag outlet';output.hidden=true;scene.append(output);
  loadLine.setAttribute('stroke','#e1edf3');leaders.append(loadLine);
  function detail(view,bounds,frame){
    caption.hidden=output.hidden=true;cue.style.display=loadLine.style.display='none';
    if(view.state!=='RECTIFIER'||view.busy||rectifier.explodedAmount>.05)return;
    const i=rectifier.step-1,power=frame.storage.powerKw;
    const sub=[frame.bus.renewableKw.toFixed(1)+' kW','效率 '+(100*frame.rectifier.efficiency).toFixed(1)+'%',frame.bus.voltageV.toFixed(1)+' V',
      (Math.abs(power)<.01?'待机 ':power>0?'充电 ':'放电 ')+signed(power)+' kW'][i];
    const small=bounds.width<685,short=innerHeight<530;
    const offset=Math.min(bounds.width,innerHeight*(short?1.88:1.15))/2-(small?59:73);
    const cx=innerWidth/2+(i===3?1:-1)*offset;
    let cy=small?bounds.top+(innerWidth<=1150?88:112):innerHeight*[.736,.237,.312,.708][i];
    if(short)cy=innerHeight*(i===0||i===3?.656:.329);
    const place=(el,x,y,title,value)=>{
      const text='<span>'+title+'</span><strong>'+value+'</strong>';
      if(el.innerHTML!==text)el.innerHTML=text;
      el.style.transform='translate(-50%,-50%) translate('+x+'px,'+y+'px)';
      el.hidden=false;
    };
    const project=p=>{
      position.set(...p).applyMatrix4(rectifier.group.matrixWorld).project(camera);
      return {x:xPx(position.x),y:yPx(position.y),z:position.z};
    };
    const visible=p=>Math.abs(p.z)<1&&p.x>=bounds.left&&p.x<=bounds.right&&p.y>=bounds.top&&p.y<=bounds.bottom;
    const mark=p=>' L'+p.x+','+p.y+' m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0';
    const draw=(line,commands)=>{line.setAttribute('d',commands);line.style.display='';};
    // 功率变换引线随工况指向出力最大的变换模块，夜间不会落在待机通道。
    let target=focus[i];
    if(i===1){
      const kw=id=>frame.devices.find(d=>d.id===id).powerKw;
      const source=[kw('wind'),kw('pv'),kw('wave')+kw('tidal')];
      const peak=Math.max(...source);
      target=peak>.01?[[-3.5,-1.25,1][source.indexOf(peak)],2.83,-.65]
        :power<-.01?[3.6,2.55,3.075]:[0,2.16,1.1];
    }
    const anchor=project(target);
    const lead=(x,y)=>'M'+x+','+y;
    if(i===0){
      const ends=[-3.6,-1.2,1.2].map(x=>project([x*1.27,-.51,5.97]));
      if(ends.every(visible)){
        const rail=Math.min(innerHeight*.798,Math.max(...ends.map(p=>p.y))+11);
        if(small&&innerHeight>670)cy=Math.min(rail+39,innerHeight-252);
        if(!small||innerHeight>670)draw(cue,lead(cx,cy)+' V'+rail+' H'+ends[2].x+ends.map(p=>lead(p.x,rail)+mark(p)).join(''));
      }
    }else if(visible(anchor)){
      if(i===3&&small&&!short)cy=Math.min(anchor.y+88,innerHeight-254);
      const bend=small?' V'+(cy+(i===3?-34:34)):' H'+(cx+(i===3?-78:78));
      draw(cue,lead(cx,cy)+bend+mark(anchor));
    }
    caption.classList.toggle('storage-tag',i===3);
    cue.setAttribute('stroke',i!==3?'#9af1f9':power<-.01?'#ffd080':power>.01?'#57e8c5':'#b7cbd6');
    place(caption,cx,cy,'0'+(i+1)+'　'+titles[i],sub);
    if(i===3){
      const p=project([5.77,2.34,-.94]);
      const ox=cx,oy=small&&!short?bounds.top+85:Math.max(bounds.top+74,innerHeight*.225);
      place(output,ox,oy,'直流负载输出',frame.bus.totalLoadKw.toFixed(1)+' kW');
      if(visible(p))draw(loadLine,lead(ox,oy)+' V'+(oy+34)+mark(p));
    }
  }
  // 在三维锚点外绕开文字和标题。普通视图只显示用户指向的能源舱与异常源。
  function layout(view,energy,frame,topView){
    const state=view.state,home=state==='OVERVIEW';
    const full=energy&&(home||state==='GRID');
    const bounds=stage.getBoundingClientRect();
    if(state==='EXPLODED')exploded(bounds);
    detail(view,bounds,frame);
    const small=bounds.width<670;
    const narrow=innerWidth<=1150;
    const widePhone=innerHeight<530&&narrow;
    const top=bounds.top+(widePhone?46:narrow?57:68),bottom=bounds.bottom-(widePhone?68:narrow?140:94);
    const mid=(bounds.left+bounds.right)/2;
    const positions=widePhone?{
      rectifier:[0,.33],wind:[0,0],storage:[0,.66],pv:[1,.33],
      loads:[1,0],wave:[0,1],tidal:[1,1],diesel:[1,.66]
    }:small?{
      rectifier:[1,0],wind:[0,.105],storage:[0,0],pv:[1,.105],
      wave:[0,1],tidal:[1,1],loads:[0,.902],diesel:[1,.902]
    }:{
      wind:[0,.157],storage:[0,.46],wave:[0,.935],loads:[.5,.086],pv:[1,.432],
      diesel:[1,.585],tidal:[1,.86],rectifier:[.5,.17]
    };
    const boxes=[];
    let loadAnchor;
    for(const [id,d] of platform.devices) {
      const leader=links.get(id);
      const alarm=d.labelElement.classList.contains('alarm');
      d.label.visible=false;
      if(view.busy||!(full||home&&d.previewUntil>performance.now()||(home||state==='GRID')&&alarm))continue;
      position.copy(d.anchor).project(camera);
      if(Math.abs(position.z)>1)continue;
      const x=xPx(position.x),y=yPx(position.y);
      if(x<bounds.left-6||x>bounds.right+6||y<bounds.top||y>bounds.bottom)continue;
      const [u,v]=positions[id];
      const w=(d.labelElement.offsetWidth|| (small?132:165))/2+2;
      const offset=widePhone&&small?0:Math.min(34,Math.max(0,(bounds.width-innerHeight*1.03)/2));
      let tx=u===.5?mid:u===0?bounds.left+w+offset:bounds.right-w-offset;
      let ty=top+(bottom-top)*v;
      // 竖屏上下成对的标签至少隔开一行，避免按占比排布时误判为重叠。
      if(small&&!widePhone&&v>0&&v<1){
        const gap=innerWidth<=670&&full?39:32;
        ty=clamp(ty,top+gap,bottom-gap);
      }
      if(!small&&!widePhone&&id==='loads'){tx=mid+Math.min(121,bounds.width*.143);ty=top+5;}
      if(!small&&!widePhone&&full&&id==='rectifier'){tx=mid-Math.min(94,bounds.width*.095);ty=top+37;}
      if(!full&&id==='rectifier'){
        tx=clamp(x-innerHeight*.097,bounds.left+w,bounds.right-w);
        ty=clamp(y-innerHeight*.202,top,bottom);
      }
      if(boxes.some(b=>Math.abs(b.x-tx)<b.w+w&&Math.abs(b.y-ty)<(small?30:37)))continue;
      boxes.push({x:tx,y:ty,w,sourceX:x,sourceY:y});
      screenToLocal(d.label.position,tx,ty,position.z,camera,d.label.parent);
      d.label.visible=true;
      // 竖屏左右告警只隔一个短间隙，引线从各自标签内向设备落下，避免在间隙里回折交叉。
      let dx=!full&&small?clamp(x,tx-w+11,tx+w-11):
        u===.5||!full&&id==='rectifier'?tx:tx+(u===0?1:-1)*(w+14);
      // 平台负载线从上方或侧下方折向主舱，避开网箱笼号和横屏光伏读数。
      let dogleg='';
      if(id==='loads'){
        loadAnchor={x,y};
        if(widePhone)dx=mid+Math.min(165,bounds.width*.22);
        else if(small)dx=mid-bounds.width*.14;
        dogleg=' V'+(small&&!widePhone?y+Math.min(72,bounds.width*.075):y);
      }
      const trace='M'+tx+','+ty+' L'+dx+','+ty+dogleg+' L'+x+','+y+' m-2.5 0a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0';
      if(leader.getAttribute('d')!==trace)leader.setAttribute('d',trace);
    }
    // 完成锚点测量后再统一调整显示状态，避免多路告警反复触发布局。
    for(const [id,d] of platform.devices)links.get(id).style.display=d.label.visible?'':'none';
    // 斜视保持甲板干净，俯视点名各笼，展开能流再显示每笼实供。
    const plan=home&&topView&&!full;
    markers.forEach((button,i)=>{
      const data=frame.pens[i];
      const low=(home||state==='GRID')&&!full&&data.oxygen<CONFIG.farm.oxygenTarget;
      const moving=home&&!full&&!low&&data.kw.lift>.01&&data.motion!==0;
      button.classList.toggle('hypoxia',low);
      const preview=home&&!full&&button.classList.contains('preview');
      button.classList.toggle('moving',moving);
      if(!(low||moving||preview||full||plan)||view.busy){button.hidden=true;return;}
      const p=pens[i];
      position.set(p.x,1.6,p.z).project(camera);
      let x=xPx(position.x),y=yPx(position.y);
      const compact=bounds.width<670||widePhone||low&&bounds.width<920||plan&&!low&&!moving,w=(low||moving)?(compact?43:77):compact?21:46;
      if(Math.abs(position.z)>1||x<bounds.left+w||x>bounds.right-w||y<top||y>bottom+20){button.hidden=true;return;}
      // 优先落在网箱中心，若与侧标交叠，在网箱内小幅挪动。空间不足时保留可点击笼号。
      // 320 像素竖屏上作业标牌可能恰好压住光伏的引线终点，沿左右余量微调。
      if(small&&!full&&(moving||low)){
        for(const b of boxes){
          if(b.sourceY!==undefined&&Math.abs(y-b.sourceY)<19&&Math.abs(x-b.sourceX)<w+10&&Math.abs(x-b.sourceX)>w-12){
            const outward=Math.sign(x-b.sourceX);
            x=clamp(b.sourceX+outward*(w+10),bounds.left+w+5,bounds.right-w-5);
          }
        }
      }
      const gap=low||moving?(compact?34:42):compact?26:32;
      // 主舱屋顶靠近背面的网箱。优先让笼号避开负载线终点，再考虑原位。
      const findOffset=(clear=false)=>[0,12,-12,22,-22,32,-32].find(dy=>y+dy>=top&&y+dy<=bottom+20&&
        !(clear&&Math.abs(x-loadAnchor.x)<w+7&&Math.abs(y+dy-loadAnchor.y)<(compact?17:20))&&
        !boxes.some(b=>Math.abs(b.x-x)<b.w+w&&Math.abs(b.y-y-dy)<gap));
      let offset=loadAnchor&&!topView?findOffset(true)??findOffset():findOffset();
      // 极窄横屏两侧的四行设备占满纵向空间，给最外侧网箱留出向内半个笼号的微调余量。
      if(offset===undefined&&widePhone){
        x+=Math.sign(mid-x)*14;
        offset=findOffset();
      }
      if(offset===undefined){button.hidden=true;return;}
      y+=offset;boxes.push({x,y,w});
      const power=data.total.toFixed(1)+' kW';
      const motion=data.motion<0?'提网':'下放';
      const text=low?p.id+' 低氧'+(compact?'':'  '+oxygenReading(data.oxygen)+' mg/L'):moving?p.id+' '+motion+(compact?'':'  '+data.depth.toFixed(1)+' m'):compact?p.id:p.id+'  '+power;
      const alt=low?p.id+' 溶氧低于 '+CONFIG.farm.oxygenTarget+' mg/L，查看增氧系统':moving?p.id+' 正在'+motion+'，查看卷扬设备':p.id+' 号网箱实供 '+power+'，查看配电';
      if(button.getAttribute('aria-label')!==alt)button.setAttribute('aria-label',alt);
      const tip=low?'溶氧 '+data.oxygen.toFixed(3)+' mg/L · 阈值 '+CONFIG.farm.oxygenTarget+' mg/L':moving?motion+' · 卷扬 '+data.kw.lift.toFixed(1)+' kW':p.id+' · '+power;
      if(button.title!==tip)button.title=tip;
      if(button.textContent!==text)button.textContent=text;
      button.style.transform='translate(-50%,-50%) translate('+x+'px,'+y+'px)';
      button.hidden=false;
    });
  }
  return layout;
}

/** 整笼视角只在指向某一项时显示其选框。触屏命中区域与悬停复用同一投影。 */
export function equipmentPicker(platform,camera,canvas){
  const node=document.createElement('div');
  node.className='equipment-pointer';node.hidden=true;node.setAttribute('aria-hidden','true');
  document.querySelector('#viewport').append(node);
  const centers={feeding:[0,1.4,-2.6],lift:[-6.18,2.9,15.38],pump:[6,2.86,15.2],
    communication:[5.57,4.97,-14.9],oxygen:[-4,.08,-1.38],cleaning:null};
  let current=null;
  const mark=new THREE.Vector3();
  function project(index,id){
    const {cage,robot}=platform.cages[index];
    if(centers[id])mark.set(...centers[id]);else mark.copy(robot.position);
    mark.applyMatrix4(cage.matrixWorld).project(camera);
    return {x:xPx(mark.x),y:yPx(mark.y),visible:Math.abs(mark.z)<1};
  }
  function hit(index,x,y){
    let found=null,best=Math.max(17,Math.min(30,innerHeight*.025));
    for(const id of Object.keys(centers)){
      const p=project(index,id),d=Math.hypot(x-p.x,y-p.y);
      if(p.visible&&d<best){best=d;found=id;}
    }
    return found;
  }
  function show(id){
    if(current===id)return;
    document.querySelector('.branch-table .pointed')?.classList.remove('pointed');
    current=id;
    canvas.style.cursor=id?'pointer':'';
    if(id){
      document.querySelector('.branch-table [data-job="'+id+'"]')?.classList.add('pointed');
      node.textContent=names[id];
    }else node.hidden=true;
  }
  function update(index){
    if(!current)return;
    const p=project(index,current);
    const field=document.querySelector('.stage-overlay').getBoundingClientRect();
    node.hidden=!p.visible||p.y<field.top+58||p.y>field.bottom-54||p.x<field.left+47||p.x>field.right-47;
    if(!node.hidden)node.style.transform='translate(-50%,-100%) translate('+p.x+'px,'+(p.y-22)+'px)';
  }
  return {hit,show,update};
}
