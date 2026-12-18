// 应用协调器：统一三维拾取、视图切换和帧更新，不在界面内计算物理量。
import * as THREE from 'three';
import { createWorld } from './scene/world.js';
import { createViewController } from './scene/camera.js';
import { createPlatform } from './scene/platform.js';
import { createRectifier, createDistantHousing } from './scene/rectifier.js';
import { createFlows } from './scene/flows.js';
import { SimulatedSource } from './data/source.js';
import { stations, equipmentText, processText } from './ui/inspection.js';
import { names } from './ui/farm.js';
import { createAnnotations, equipmentPicker } from './ui/anchors.js';
import { createPanels } from './ui/panels.js';
import { prepareCharts } from './ui/charts.js';
import { createSchools } from './scene/fish.js';
import { drawIcons, icon } from './ui/icons.js';
import { pens } from './sim/farm.js';
import { CONFIG, DEVICE_META } from './config.js';
import { unitName, signed } from './ui/alerts.js';
const world = createWorld(document.querySelector('#viewport'));
const platform = createPlatform({ onSelect: id=>{
  const fault=frame.devices.find(d=>d.id===id)?.units.find(u=>u.fault);
  select(id,fault?.id);
} }); world.scene.add(platform.group);
const rectifier = createRectifier({ onSelect: () => select('rectifier'), onHover: showHover });
const fish = createSchools(platform.cages);
drawIcons();
const $ = selector=>document.querySelector(selector);
let pen=0, topView=false, energy=false, activeJob=null;
const weatherPicker=$('#weather-select');
// 窄屏工况下拉菜单与桌面按钮保持相同来源，切换屏幕方向不丢失工况。
for(const b of document.querySelectorAll('[data-weather]'))weatherPicker.add(new Option(b.textContent.trim(),b.dataset.weather));
weatherPicker.onchange=()=>setScenario({weather:weatherPicker.value});
function drawer(side){
  if(side)document.body.dataset.panel=side;
  else delete document.body.dataset.panel;
  for(const b of document.querySelectorAll('.phone-controls button'))b.setAttribute('aria-expanded',String(side===b.dataset.panel));
}
matchMedia('(max-width:1150px)').addEventListener('change',()=>drawer());
const housing=createDistantHousing();
platform.rectifierMount.add(rectifier.group,housing);
const view = createViewController(world, { onChange: changeView, onFade: (id, k) => { platform.setFocus(id, k); if (view.state === 'EXPLODED') platform.devices.get('rectifier').label.visible = false; } });
let last = null, elapsed = 0, fpsFrames = 0, fpsTime = 0, fps = 0;
// 开场从已有网深发起一次 A05 提网。走与按钮相同的计量和限位逻辑，随时可停。
const source = new SimulatedSource();
source.operate(4,'up');
source.start();
const flows = createFlows(platform.devices); world.scene.add(flows.group);
let frame = source.frame, lastDisplayAt = 0;
let processStep = 1, autoStep = true, stepElapsed = 0;
// 点击设备使用各自的观察中心与镜头偏移，装置具有独立视图。
let unitId=null,origin=null,incident='';
function rememberOverview(){
  return {state:view.state,energy,topView,camera:view.capture(),panel:document.body.dataset.panel,
      filter:$('#log-filter')?.value,open:$('#log-toggle')?.getAttribute('aria-expanded')==='true',
      scroll:$('#log-window')?.scrollTop||0,
      left:$('#left-panel').scrollTop,right:$('#right-panel').scrollTop};
}
function select(id,unit=null,time='') {
  const entry=platform.devices.get(id);if(!entry)return;
  // 记录进入设备前的观察角度、能流开关和告警列表，分机互切不覆盖来源。
  if((view.state==='GRID'||view.state==='OVERVIEW')&&id!=='rectifier'){
    origin=rememberOverview();
  }else if(view.state!=='DEVICE'||id==='rectifier')origin=null;
  unitId=unit;incident=time;
  drawer();
  topView=false;energy=false;activeJob=null;
  if (id === 'rectifier') {
    const state = view.state === 'RECTIFIER' ? 'EXPLODED' : 'RECTIFIER';
    view.go(state, id, new THREE.Vector3(0, state === 'EXPLODED' ? 7.4 : 6.7, 6), state === 'EXPLODED' ? new THREE.Vector3(11, 9, 36) : new THREE.Vector3(12, 10, 21));
  }else if(unit){
    const i=Number(unit.split('-')[1])-1;
    const [aim,eye]=id==='wave'?[[platform.floats[i].position.x,1.01,56.22],[11.68,10.52,13.72]]:
      id==='tidal'?[[i?4.6:-4.6,-11.6,-2.85],[6,3,15]]:
        [[i?46.4:-46.4,21,-44.5],[28,13,90]];
    view.go('DEVICE',id,new THREE.Vector3(...aim),new THREE.Vector3(...eye));
  }else view.go('DEVICE', id, entry.target || entry.anchor, entry.cameraOffset);
}
function back() {
  if(origin&&(view.state==='DEVICE'||view.state==='FARM'&&activeJob)){
    const base=origin;
    origin=unitId=activeJob=null;incident='';energy=base.energy;topView=base.topView;
    view.go(base.state,null,null,null,pen,topView,base.camera);
    if(base.open||base.filter&&base.filter!=='all'){
      const filter=$('#log-filter');
      filter.value=base.filter;filter.dispatchEvent(new Event('change',{bubbles:true}));
      if(!base.open)$('#log-toggle').click();
    }
    if(base.panel&&innerWidth<=1150)drawer(base.panel);
    // 外层侧栏与内层日志分别滚动，二者都要在恢复筛选、展开和抽屉状态之后还原。
    $('#left-panel').scrollTop=base.left;$('#right-panel').scrollTop=base.right;
    if($('#log-window'))$('#log-window').scrollTop=base.scroll;
  }else if(view.state==='EXPLODED')route('RECTIFIER');
  else if(view.state==='DIVE'||activeJob)route('FARM');
  else route('OVERVIEW');
}
function route(state, index=pen, job=null) {
  if (!Number.isInteger(index)||!pens[index]) return;
  origin=unitId=null;incident='';
  pen=index; topView=false; energy=state==='GRID';
  drawer();
  const id=state==='FARM'?'farm':state==='DIVE'?'dive':state==='RECTIFIER'?'rectifier':null;
  activeJob=state==='FARM'&&Object.hasOwn(stations,job)?job:null;
  if(activeJob){
    const {target,eye}=stations[activeJob];
    view.go('FARM','farm',new THREE.Vector3(...target),new THREE.Vector3(...eye),pen);
  }else view.go(state,id,null,null,pen);
}
// 汇流步骤使用真实时间，独立于仿真倍速，便于逐步讲解。
function setStep(step) {
  processStep=step;stepElapsed=0;rectifier.setStep(step);panels.setStep(step);
  if(view.state==='RECTIFIER')updateReadout();
}
function setAutoStep(value) { autoStep = value; stepElapsed = 0; }
let inspectedPart=0;
function showHover(data) {
  const tooltip = document.querySelector('#model-tooltip'); tooltip.hidden = !data || innerWidth>1150; if (!data) return;
  inspectedPart=data.id;
  tooltip.replaceChildren();
  if($('#part-name')){
    $('#part-inspector').dataset.selected=data.id;
    $('#part-name').textContent=String(data.id).padStart(2,'0')+'   '+data.name;
    $('#part-description').textContent=data.description;
    $('#part-telemetry').textContent=data.telemetry;
  }
  if(tooltip.hidden)return;
  for (const [tag, text] of [['strong', data.name], ['span', data.description], ['small', data.telemetry]]) { const el = document.createElement(tag); el.textContent = typeof text === 'object' ? JSON.stringify(text) : text; tooltip.append(el); }
  tooltip.style.left = `${Math.min(innerWidth - 310, (data.x || innerWidth / 2) + 16)}px`; tooltip.style.top = `${Math.min(innerHeight - 180, (data.y || innerHeight / 2) + 12)}px`;
}
// 平台、设备与水下共用一个场景；返回保留上次操作的笼位。
function changeView({state,deviceId}) {
  previewPen(null);picker.show(null);
  document.body.dataset.view=state;
  const home=state==='OVERVIEW',grid=state==='GRID',farm=state==='FARM',dive=state==='DIVE';
  const machine=state==='RECTIFIER'||state==='EXPLODED';
  world.setMode(state);
  panels.setView({state,deviceId,pen,unitId,incident});
  platform.highlightUnit(unitId);
  flows.setFocus(deviceId);
  rectifier.setFocused(machine);rectifier.setExploded(state==='EXPLODED');
  rectifier.setDimmed(state==='DEVICE');inspectedPart=0;showHover(null);
  const name=DEVICE_META[deviceId]?.name||'多源整流与储能装置';
  const titles={OVERVIEW:'离岸养殖平台',GRID:'能源调度',FARM:pens[pen].id+'  养殖作业',DIVE:pens[pen].id+'  水下观察',EXPLODED:'装置结构拆解'};
  $('#back').hidden=home;$('#overview').hidden=home||grid||farm||state==='DEVICE'||state==='RECTIFIER';
  $('#stage-title').textContent=unitId?unitName(unitId)+'　'+({wave:'波浪浮子',wind:'风电机组',tidal:'海流涡轮'})[deviceId]:titles[state]||name;
  for(const b of document.querySelectorAll('[data-route]')){
    const chosen=b.dataset.route===(machine?'RECTIFIER':state==='DEVICE'?origin?.state||'OVERVIEW':state);
    b.classList.toggle('active',chosen);b.setAttribute('aria-pressed',String(chosen));
  }
  $('#flow-switch').hidden=!(home||grid||farm);
  $('#top-switch').hidden=!(home||grid);
  $('#top-switch').classList.toggle('active',topView);
  $('#top-switch').setAttribute('aria-pressed',String(topView));
  platform.cages.forEach((c,i)=>{c.ring.visible=farm&&i===pen;});
  $('#center-actions').innerHTML=dive?'<button data-go="FARM">'+icon('platform')+'返回甲板</button><button data-work="feed"></button>':
    farm?'<button data-go="DIVE">'+icon('fish')+'下潜观鱼</button>':
    machine?'<button id="center-explode">'+icon('top')+(state==='EXPLODED'?'收起结构':'拆解装置')+'</button>':'';
  // 同一笼内切换特写会复用分路表，逐项同步选择状态，返回整笼时一并清空。
  for(const button of document.querySelectorAll('.branch-table [data-job]')){
    const current=button.dataset.job===activeJob;
    button.classList.toggle('emphasis',current);
    button.setAttribute('aria-pressed',String(current));
  }
  if(activeJob) {
    $('#stage-title').textContent=pens[pen].id+'  '+names[activeJob];
    const operation=activeJob==='lift'?'<button data-work="up">提网</button><button data-work="stop">停止</button><button data-work="down">下放</button>':
      activeJob==='communication'?'<button data-go="DIVE">'+icon('camera')+'水下观察</button>':
      '<button data-work="'+stations[activeJob].action+'"></button>';
    $('#center-actions').innerHTML='<div class="process-data"></div>'+operation+'<button data-go="FARM">整笼</button>';
    $('#flow-switch').hidden=true;
  }
  if(state==='DEVICE'&&unitId){
    $('#center-actions').innerHTML='<div class="process-data"></div><button data-inspect="'+deviceId+'">'+icon('top')+'整组</button>';
  }
  if(state==='RECTIFIER')$('#center-actions').insertAdjacentHTML('afterbegin','<div class="process-data"></div>');
  syncFlow();refresh();
}
function syncFlow() {
  $('#flow-switch').classList.toggle('active',energy);
  $('#flow-switch').setAttribute('aria-pressed',String(energy));
  flows.group.visible=energy&&['OVERVIEW','FARM','GRID'].includes(view.state);
  for(const b of flows.branches)b.tube.visible=b.jacket.visible=b.points.visible=view.state!=='FARM'||b.index<8||b.index===8+pen;
}
const updateLabels=createAnnotations(platform,rectifier,world.camera);
function updateReadout(){
  const node=$('#center-actions .process-data');
  if(node&&unitId){
    const group=frame.devices.find(d=>d.id===view.deviceId),u=group.units.find(v=>v.id===unitId);
    const status=u.fault?'故障隔离':u.recovering?'恢复观察':u.alarm?'出力波动':u.powerKw>.01?'供电中':'待机';
    node.classList.toggle('recovering',!!u.recovering);
    node.dataset.fault=u.fault?'true':'false';
    node.innerHTML='<span>'+unitName(u.id)+' · '+status+'</span><strong>'+u.powerKw.toFixed(2)+' kW</strong>'+
      '<small>'+(incident?'记录 '+incident+'　':'')+'整组 '+group.powerKw.toFixed(1)+' kW　储能 '+signed(frame.storage.powerKw)+' kW</small>';
  }else if(node) node.innerHTML=activeJob ? equipmentText(activeJob,frame.pens[pen],frame.bus.voltageV,incident) : processText(processStep,frame);
}
function refresh(){
  frame=source.frame;
  // 总览的琥珀色外沿和溶氧读数取同一个样本，悬停的青色内沿独立显示。
  const overview=view.state==='GRID'||view.state==='OVERVIEW';
  for(const [i,c] of platform.cages.entries())c.alert.visible=overview&&frame.pens[i].oxygen<CONFIG.farm.oxygenTarget;
  panels.update(frame,source.history,source.hourly,true);
  updateReadout();
}
document.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  const d=b.dataset;
  if(d.project){
    $('#school-map').dataset.axis=d.project;
    document.querySelectorAll('[data-project]').forEach(el=>el.setAttribute('aria-pressed',String(el===b)));
    refresh();
  }else if(d.inspect){
    const cage=pens.findIndex(p=>p.id===d.inspect);
    if(cage>=0){
      const base=rememberOverview();
      route('FARM',cage,'oxygen');origin=base;incident=d.incident||'';
      return;
    }
    const id=d.inspect.split('-')[0];
    const unit=['wave','tidal','wind'].includes(id)&&frame.devices.find(v=>v.id===id)?.units.some(u=>u.id===d.inspect)?d.inspect:null;
    select(id,unit,d.incident||'');
  }else if(d.route||d.go)route(d.route||d.go);
  else if(d.pen!==undefined)route(view.state,+d.pen,activeJob);
  else if(d.openPen!==undefined){
    const job=b.classList.contains('hypoxia')||b.classList.contains('low')?'oxygen':b.classList.contains('moving')?'lift':null;
    const base=job?rememberOverview():null;
    route('FARM',+d.openPen,job);origin=base;
  }
  else if(d.job){
    const inMotion=d.job==='lift'&&view.state==='OVERVIEW'?frame.pens.findIndex(p=>p.motion!==0):-1;
    route('FARM',inMotion<0?pen:inMotion,activeJob===d.job?null:d.job);
  }
  else if(d.work){source.operate(pen,d.work);refresh();}
  else if(b.id==='center-explode')select('rectifier');
  else if(b.hasAttribute('data-close-panel'))drawer();
  else if(d.panel){
    drawer(document.body.dataset.panel===d.panel?null:d.panel);
  }
});
$('#flow-switch').onclick=()=>{energy=!energy;syncFlow();};
$('#reset-camera').onclick=()=>view.reset();
$('#top-switch').onclick=()=>{previewPen(null);topView=!topView;view.go(view.state,null,null,null,pen,topView);};
// 仅将短距离点击识别为选择，避免轨道拖动结束时误入设备。
const raycaster = new THREE.Raycaster(), pointer = new THREE.Vector2(); let down = null;
const canvas = world.renderer.domElement;
const picker=equipmentPicker(platform,world.camera,canvas);
// 台账与场景双向定位。悬停只点亮轮廓，不改变镜头、运行网箱或仿真状态。
let preview=null, pending=null, delayId;
function previewPen(index) {
  clearTimeout(delayId);pending=null;
  if(preview===index)return;
  if(preview!==null){
    const {ring,rim}=platform.cages[preview];
    ring.visible=rim.visible=false;ring.position.y=2.21;
  }
  preview=index;
  if(index!==null){
    const {ring,rim}=platform.cages[index];
    ring.visible=rim.visible=true;ring.position.y=3.19;
  }
  for(const el of document.querySelectorAll('[data-open-pen]')){
    el.classList.toggle('preview',index===Number(el.dataset.openPen));
  }
  canvas.style.cursor=index===null?'':'pointer';
}
function queuePreview(index) {
  if(preview===index){clearTimeout(delayId);pending=null;return;}
  if(pending===index)return;
  clearTimeout(delayId);pending=index;
  delayId=setTimeout(()=>previewPen(index),80);
}
const surface=new THREE.Plane(new THREE.Vector3(0,1,0),-1.65),contact=new THREE.Vector3();
function penAtPointer(e){
  pointer.set(e.clientX/innerWidth*2-1,1-e.clientY/innerHeight*2);
  raycaster.setFromCamera(pointer,world.camera);
  if(!raycaster.ray.intersectPlane(surface,contact))return -1;
  return pens.findIndex(p=>{
    const x=Math.abs(contact.x-p.x),z=Math.abs(contact.z-p.z);
    return z<15.7&&Math.sqrt(3)*x+z<31.4;
  });
}
function inspectPen(e){
  if(view.busy||e.buttons||e.pointerType==='touch')return;
  if(view.state==='FARM'&&!activeJob){
    const row=e.target.closest('.branch-table [data-job]');
    picker.show(row?row.dataset.job:e.target===canvas?picker.hit(pen,e.clientX,e.clientY):null);
    return;
  }
  if(view.state!=='OVERVIEW')return;
  const row=e.target.closest('[data-open-pen]');
  const index=row?+row.dataset.openPen:e.target===canvas?penAtPointer(e):-1;
  if(index<0)previewPen(null);
  else queuePreview(index);
}
document.addEventListener('pointermove',inspectPen);
document.addEventListener('focusin',e=>{
  const row=e.target.closest('[data-open-pen]');
  if(view.state==='OVERVIEW')previewPen(row?+row.dataset.openPen:null);
});
function clearPreview(){previewPen(null);picker.show(null);}
document.addEventListener('pointerleave',clearPreview);
window.addEventListener('blur',clearPreview);
canvas.addEventListener('pointerdown',e=>{ clearPreview();down={x:e.clientX,y:e.clientY}; });
canvas.addEventListener('pointerup', e => {
  if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return;
  pointer.set(e.clientX / innerWidth * 2 - 1, -e.clientY / innerHeight * 2 + 1); raycaster.setFromCamera(pointer, world.camera);
  if(document.body.dataset.panel){drawer();return;}
  if(view.busy||view.state==='DIVE')return;
  if(view.state==='FARM'&&!activeJob){
    const job=picker.hit(pen,e.clientX,e.clientY);
    if(job){route('FARM',pen,job);return;}
  }
  if(['RECTIFIER','EXPLODED'].includes(view.state)){
    if(raycaster.intersectObject(rectifier.group,true).length)select('rectifier');
    return;
  }
  for(const hit of raycaster.intersectObject(platform.group,true)){
    let parent=hit.object;
    while(parent?.visible)parent=parent.parent;
    if(parent||hit.object.material?.opacity<.3)continue;
    let item=hit.object;
    while(item&&item.userData.deviceId===undefined&&item.userData.pen===undefined)item=item.parent;
    if(item?.userData.pen!==undefined){route('FARM',item.userData.pen);return;}
    if(item?.userData.deviceId){
      const {deviceId,unitId:hitUnit}=item.userData;
      const group=frame.devices.find(d=>d.id===deviceId);
      const faulty=group?.units.find(u=>u.fault);
      const unit=['wave','wind','tidal'].includes(deviceId)&&(view.state==='DEVICE'||faulty)?hitUnit||faulty?.id:null;
      select(deviceId,unit);return;
    }
  }
  const i=penAtPointer(e);if(i>=0)route('FARM',i);
});
document.querySelector('#back').onclick = back; document.querySelector('#overview').onclick = () => route('OVERVIEW');
addEventListener('keydown', e => { if(e.key!=='Escape'||$('#photo-dialog').open)return;
  if($('#log-toggle[aria-expanded="true"]'))$('#log-toggle').click();
  else if(document.body.dataset.panel)drawer();
  else if(document.body.classList.contains('sidebars-hidden'))$('#sidebar-toggle').click();
  else back(); });
$('#sidebar-toggle').onclick = () => {
  drawer();$('#sidebar-toggle').setAttribute('aria-pressed',String(document.body.classList.toggle('sidebars-hidden')));
};
// 工况只通过数据源接口修改，负载高峰独立叠加；暂停不推进任何物理积分。
function setScenario(update) {
  source.setScenario(update);weatherPicker.value=source.scenario.weather;refresh();
  document.querySelectorAll('[data-weather]').forEach(b => b.classList.toggle('active', b.dataset.weather === source.scenario.weather));
  document.querySelector('#peak').classList.toggle('active', source.scenario.peak);
  document.querySelector('#peak').setAttribute('aria-pressed', String(source.scenario.peak));
}
function setSpeed(value) { source.setSpeed(Number(value)); document.querySelector('#speed-value').textContent = `${source.speed}×`; }
function togglePause() { source.running ? source.stop() : source.start(); document.querySelector('#pause').textContent = source.running ? 'Ⅱ' : '▶'; document.querySelector('#pause').setAttribute('aria-label', source.running ? '暂停仿真' : '继续仿真'); }
document.querySelectorAll('[data-weather]').forEach(b => b.onclick = () => setScenario({ weather: b.dataset.weather }));
document.querySelector('#peak').onclick = () => setScenario({ peak: !source.scenario.peak });
document.querySelector('#speed').oninput = e => setSpeed(e.target.value);
document.querySelector('#pause').onclick = togglePause;
const panels = createPanels({ schools: fish.schools, onSelect: select, onBack: back, onStep: setStep, onAutoStep: setAutoStep });
canvas.addEventListener('pointermove', e => {
  if (view.state !== 'EXPLODED') return; pointer.set(e.clientX / innerWidth * 2 - 1, -e.clientY / innerHeight * 2 + 1); raycaster.setFromCamera(pointer, world.camera);
  const hit = raycaster.intersectObject(rectifier.group, true).find(h => h.object.userData.partId);
  const data = rectifier.hover(hit || null); if (data) showHover({ ...data, x: e.clientX, y: e.clientY }); else showHover(null);
});
function animate(now) {
  // 首次回调采用浏览器的帧时间戳。编译或页面恢复时不能产生负步长。
  const dt = last===null ? 0 : Math.max(0,Math.min(.1,(now-last)/1000));
  last=now;elapsed+=source.running?dt:0;
  source.advance(dt);
  // 同屏数值锁存同一帧，确保图表、设备标签与能流不因不同刷新频率产生歧义。
  if (now - lastDisplayAt >= 250) {
    lastDisplayAt = now; refresh();
  }
  if(view.state==='RECTIFIER'){
    if(source.running&&autoStep){
      stepElapsed+=dt;
      if(stepElapsed>=4)setStep(processStep%4+1);
    }
    $('.step-controls').style.setProperty('--step-progress',autoStep?stepElapsed/4:1);
  }
  rectifier.update(frame,dt,source.running);
  if(inspectedPart && view.state==='EXPLODED' && lastDisplayAt===now){
    const {telemetry}=rectifier.describe(inspectedPart);
    $('#part-telemetry').textContent=telemetry;
    if(!$('#model-tooltip').hidden)$('#model-tooltip small').textContent=telemetry;
  }
  const remote=view.state==='RECTIFIER'||view.state==='EXPLODED'||view.state==='DEVICE';
  const inCage=(view.state==='DIVE'||activeJob==='cleaning'||activeJob==='oxygen')&&!view.busy;
  platform.rectifierMount.visible=!inCage&&view.state!=='DEVICE';
  housing.visible=!remote&&world.camera.position.distanceTo(platform.rectifierMount.position)>82;
  rectifier.group.visible=!housing.visible;
  for(const [i,unit] of platform.cages.entries())unit.cage.visible=(!remote||view.busy)&&(!inCage||i===pen);
  // 网衣与鱼体使用当前物理帧，最高倍速下避免以面板的刷新周期跳动。
  const physical=source.frame;
  fish.update(physical,source.running?dt:0,elapsed,world.camera,inCage&&activeJob!==null);
  flows.update(frame,source.running?dt:0,elapsed);
  if(!remote||view.busy||view.state==='DEVICE')platform.update(frame,source.running?dt:0,physical.pens,world.camera,elapsed);
  const {cage,robot,diffusers}=platform.cages[pen];
  if(activeJob)view.followPart(dt,cage,activeJob,robot,diffusers);
  view.update(dt);
  view.track(dt,fish.schools[pen].sim,cage);
  world.update(frame,dt,elapsed,flows.group.visible);
  view.contain(cage,physical.pens[pen].depth);
  world.camera.updateMatrixWorld();
  updateLabels(view,energy,frame);picker.update(pen);world.render();
  fpsFrames++; fpsTime += dt;
  if (fpsTime >= 1) { fps = Math.round(fpsFrames / fpsTime); document.querySelector('#fps').textContent = `${fps} 帧/秒`; fpsFrames = 0; fpsTime = 0; }
  requestAnimationFrame(animate);
}
changeView({state:'OVERVIEW',deviceId:null});
window.emsApp = { fish, world, view, platform, source, flows, rectifier, panels, select, back, setStep, setAutoStep, setScenario, setSpeed, togglePause, diagnostics: () => ({ fps, state: view.state, devices: platform.devices.size, balanceErrorPct: frame?.bus.balanceErrorPct, soc: frame?.storage.soc, drawCalls: world.renderer.info.render.calls, triangles: world.renderer.info.render.triangles }) };
requestAnimationFrame(animate);
// 在总览已绘制后预取调度图表，打开分支时复用同一加载请求。
requestAnimationFrame(()=>requestAnimationFrame(prepareCharts));
