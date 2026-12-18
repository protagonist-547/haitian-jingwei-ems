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
import { cutout, unitName, signed, chargeReading, usableEnergy, alertUnit, updateAlarms, escapeHtml } from './ui/alerts.js';
const world = createWorld(document.querySelector('#viewport'));
const platform = createPlatform({ onSelect: id=>{
  const unit=alertUnit(frame.devices.find(d=>d.id===id));
  select(id,unit?.id);
} }); world.scene.add(platform.group);
const rectifier = createRectifier({ onSelect: () => select('rectifier'), onHover: showHover });
const fish = createSchools(platform.cages);
drawIcons();
const $ = selector=>document.querySelector(selector);
let pen=0, topView=false, energy=false, activeJob=null;
// 手机视图就地切笼，保持水下或同一作业视角。
const penPicker=$('#pen-jump');
const compactScreen=matchMedia('(max-width:1150px)');
// 两翼收起后仍可从标题切笼。打开数据抽屉时不让背后的选择器获取焦点。
function syncPenPicker(){
  const {view,panel}=document.body.dataset;
  penPicker.hidden=!(view==='FARM'||view==='DIVE')||!!panel||
    !compactScreen.matches&&!document.body.classList.contains('sidebars-hidden');
}
pens.forEach((p,i)=>penPicker.add(new Option(p.id,String(i))));
penPicker.onchange=()=>route(view.state,Number(penPicker.value),activeJob);
const weatherPicker=$('#weather-select');
// 窄屏工况下拉菜单与桌面按钮保持相同来源，切换屏幕方向不丢失工况。
for(const b of document.querySelectorAll('[data-weather]'))weatherPicker.add(new Option(b.textContent.trim(),b.dataset.weather));
weatherPicker.onchange=()=>setScenario({weather:weatherPicker.value});
// 关闭按钮并入抽屉首栏，告警置顶时跟随告警栏，收起后归还给视图工具组。
const drawerClose=$('[data-close-panel]');
// 矮屏进入作业抽屉先看操作键。调整实际顺序，使键盘焦点、关闭键和视觉顺序相同。
const shortDrawer=matchMedia('(max-width:1150px) and (max-height:529px)');
function orderWork(){
  const operations=$('.operations-card');
  if(!operations)return;
  const water=$('.oxygen-history').closest('section');
  const first=shortDrawer.matches?operations:water;
  const panel=first.parentElement;
  if(panel.firstElementChild!==first)panel.prepend(first);
}
shortDrawer.addEventListener('change',()=>{orderWork();placeClose();});
// 面板标题滚出可视区时，固定的入口用关闭符号提示能从原位置收起。
for(const button of document.querySelectorAll('.phone-controls button')){
  const panel=document.getElementById(button.getAttribute('aria-controls'));
  panel.addEventListener('scroll',()=>button.classList.toggle('scrolled',panel.scrollTop>30),{passive:true});
}
function placeClose(){
  const side=document.body.dataset.panel;
  const panel=side&&$('#'+side+'-panel');
  const events=side==='right'&&(panel.classList.contains('events-expanded')||
    document.body.dataset.view==='GRID'&&panel.querySelector('.alarm-banner'));
  const parent=panel?.querySelector((events?'.events ':'')+'.section-heading')||$('.view-tools');
  if(drawerClose.parentElement!==parent)parent.append(drawerClose);
}
function drawer(side){
  if(side)document.body.dataset.panel=side;
  else delete document.body.dataset.panel;
  syncPenPicker();
  placeClose();
  for(const b of document.querySelectorAll('.phone-controls button')){
    b.setAttribute('aria-expanded',String(side===b.dataset.panel));
    // 抽屉盖住场景标题后，将笼号移到固定的作业入口，滚动后也能核对。
    if(b.dataset.panel==='right'&&['FARM','DIVE'].includes(document.body.dataset.view)){
      b.lastChild.textContent=side==='right'?pens[pen].id+' 作业':'作业控制';
    }
  }
}
compactScreen.addEventListener('change',()=>drawer());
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
let unitId=null,origin=null,incident=null;
function rememberView(){
  return {state:view.state,energy,topView,camera:view.capture(),panel:document.body.dataset.panel,
      pen,unitId,activeJob,incident,origin,
      filter:$('#log-filter')?.value,open:$('#log-toggle')?.getAttribute('aria-expanded')==='true',
      groups:Array.from(document.querySelectorAll('.log-group[open]'),d=>d.dataset.group),
      logs:$('#log-toggle')&&$('#log-window').scrollTop>0?panels.logs:null,
      scroll:$('#log-window')?.scrollTop||0,
      left:$('#left-panel').scrollTop,right:$('#right-panel').scrollTop};
}
function select(id,unit=null,record=null,from=null) {
  const entry=platform.devices.get(id);if(!entry)return;
  // 记录进入设备前的观察角度、能流开关和告警列表，分机互切不覆盖来源。
  if(from)origin=from;
  else if(view.state==='GRID'||view.state==='OVERVIEW'){
    origin=rememberView();
  }else if(!(['RECTIFIER','EXPLODED'].includes(view.state)&&id==='rectifier'||view.state==='DEVICE'&&id!=='rectifier')){
    origin=null;
  }
  unitId=unit;incident=record;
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
  if(origin&&(view.state==='DEVICE'||view.state==='RECTIFIER'||view.state==='FARM')){
    const base=origin,viewed=incident?.id;
    drawer();
    origin=base.origin;unitId=base.unitId;activeJob=base.activeJob;incident=base.incident;
    energy=base.energy;topView=base.topView;pen=base.pen;
    view.restore(base.camera);
    if(base.open&&!base.filter)$('#log-toggle').click();
    if(base.filter&&(base.open||base.filter!=='all')){
      const filter=$('#log-filter');
      filter.value=base.filter;filter.dispatchEvent(new Event('change',{bubbles:true}));
      if(!base.open)$('#log-toggle').click();
    }
    if(base.panel&&innerWidth<=1150)drawer(base.panel);
    // 外层侧栏与内层日志分别滚动，二者都要在恢复筛选、展开和抽屉状态之后还原。
    if(base.logs)panels.showLogs(base.logs);
    for(const d of document.querySelectorAll('.log-group'))d.open=base.groups.includes(d.dataset.group);
    $('#left-panel').scrollTop=base.left;$('#right-panel').scrollTop=base.right;
    if($('#log-window'))$('#log-window').scrollTop=base.scroll;
    if(viewed&&base.state==='GRID'){
      const row=Array.from(document.querySelectorAll('.log-entry')).find(e=>e.dataset.logId===String(viewed));
      row?.classList.add('revisited');
      row?.querySelector('.log-locate')?.focus({preventScroll:true});
    }
  }else if(view.state==='EXPLODED')route('RECTIFIER',pen,null,origin);
  else if(view.state==='DIVE'||activeJob)route('FARM');
  else route('OVERVIEW');
}
function route(state, index=pen, job=null, from=null, record=null) {
  if (!Number.isInteger(index)||!pens[index]) return;
  // 从总览或调度进入任一网箱时保留俯仰角和能流状态，网箱没有作业告警时也能原路返回。
  if(state==='FARM'&&!from&&(view.state==='GRID'||view.state==='OVERVIEW'))from=rememberView();
  if(state==='FARM'&&!from&&view.state==='FARM'&&job&&!activeJob)from=rememberView();
  origin=from;unitId=null;incident=record;
  pen=index; topView=false; energy=false;
  drawer();
  const id=state==='FARM'?'farm':state==='DIVE'?'dive':state==='RECTIFIER'?'rectifier':null;
  activeJob=state==='FARM'&&Object.hasOwn(stations,job)?job:null;
  if(activeJob){
    const {target,eye}=stations[activeJob];
    view.go('FARM','farm',new THREE.Vector3(...target),new THREE.Vector3(...eye),pen,false,job);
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
  clearPreview();
  document.body.dataset.view=state;
  const home=state==='OVERVIEW',grid=state==='GRID',farm=state==='FARM',dive=state==='DIVE';
  const machine=state==='RECTIFIER'||state==='EXPLODED';
  world.setMode(state);
  panels.setView({state,deviceId,pen,unitId});
  if(farm||dive)orderWork();
  platform.highlightUnit(unitId);
  flows.setFocus(deviceId);
  rectifier.setFocused(machine);rectifier.setExploded(state==='EXPLODED');
  rectifier.setDimmed(state==='DEVICE');inspectedPart=0;showHover(null);
  const name=DEVICE_META[deviceId]?.name||'多源整流与储能装置';
  const titles={OVERVIEW:'离岸养殖平台',GRID:'能源调度',FARM:pens[pen].id+'  养殖作业',DIVE:pens[pen].id+'  水下观察',EXPLODED:'装置结构拆解'};
  // 调度与总览处于同一级，标题栏已标明当前位置。详情卡保留上下文返回。
  document.body.dataset.job=activeJob||'';
  const tool=$('#flow-switch');
  tool.lastChild.textContent=grid?'读数':'能流';
  tool.title=grid?'展开设备与网箱功率':'查看各路能流';
  const drawers=[$('.phone-controls [data-panel=left]'),$('.phone-controls [data-panel=right]')];
  const labels=grid?['供电数据','告警与能流']:machine?['端口参数',state==='EXPLODED'?'部件参数':'汇流过程']:
    state==='DEVICE'?['设备参数',({storage:'储能功率',diesel:'机组功率',loads:'负载功率'})[deviceId]||'波动监测']:home?['供电数据','网箱运行']:['供电数据','作业控制'];
  drawers.forEach((b,i)=>b.lastChild.textContent=labels[i]);
  // 顶部标题始终可回全景。只在有来源的详情保留返回，拆解与下潜在画面下沿收起。
  $('#back').hidden=!(state==='DEVICE'||farm&&(activeJob||origin)||origin&&state==='RECTIFIER');
  $('#back').lastChild.textContent=incident&&origin?.state==='GRID'?'返回记录':
    farm&&origin?.state==='OVERVIEW'?'返回总览':farm&&origin?.state==='GRID'?'返回调度':'返回';
  penPicker.value=String(pen);
  syncPenPicker();
  $('#stage-title').textContent=unitId?unitName(unitId)+'　'+({wave:'波浪浮子',wind:'风电机组',tidal:'海流涡轮'})[deviceId]:titles[state]||name;
  for(const b of document.querySelectorAll('[data-route]')){
    const chosen=b.dataset.route===(machine?'RECTIFIER':state==='DEVICE'?(origin?.state==='GRID'?'GRID':'OVERVIEW'):state);
    b.classList.toggle('active',chosen);b.setAttribute('aria-pressed',String(chosen));
  }
  $('#flow-switch').hidden=!(home||grid||farm);
  $('#top-switch').hidden=!(home||grid);
  $('#top-switch').classList.toggle('active',topView);
  $('#top-switch').setAttribute('aria-pressed',String(topView));
  platform.cages.forEach((c,i)=>{c.ring.visible=farm&&i===pen;});
  $('#center-actions').innerHTML=dive?'<button data-go="FARM">'+icon('platform')+'返回甲板</button><button data-work="feed"></button><div id="feed-meter" hidden></div>':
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
    $('#center-actions').innerHTML='<div class="process-data"></div>'+operation+(origin&&origin.state!=='FARM'?'<button data-go="FARM">整笼</button>':'');
    $('#flow-switch').hidden=true;
  }
  if(state==='DEVICE'&&unitId){
    $('#center-actions').innerHTML='<div class="process-data"></div><button data-inspect="'+deviceId+'">'+icon('top')+'整组</button>';
  }
  if(state==='RECTIFIER'||state==='DEVICE'&&deviceId==='storage')$('#center-actions').insertAdjacentHTML('afterbegin','<div class="process-data"></div>');
  syncFlow();refresh();
}
function syncFlow() {
  $('#flow-switch').classList.toggle('active',energy);
  $('#flow-switch').setAttribute('aria-pressed',String(energy));
  document.body.classList.toggle('show-readings',energy);
  flows.group.visible=view.state==='GRID'||energy&&['OVERVIEW','FARM'].includes(view.state);
  for(const b of flows.branches)b.tube.visible=b.jacket.visible=b.points.visible=view.state!=='FARM'||b.index<8||b.index===8+pen;
}
const updateLabels=createAnnotations(platform,rectifier,world.camera);
function updateReadout(){
  const node=$('#center-actions .process-data');
  if(node&&unitId){
    const group=frame.devices.find(d=>d.id===view.deviceId),u=group.units.find(v=>v.id===unitId);
    const stop=cutout(group,frame.environment,u.id);
    const status=u.fault?'故障隔离':stop?stop:u.recovering?'恢复观察':u.alarm?'出力波动':u.powerKw>.01?'供电中':'待机';
    node.classList.toggle('recovering',!!u.recovering);
    node.classList.toggle('cutout',!!stop);
    node.dataset.fault=u.fault?'true':'false';
    node.innerHTML='<span>'+unitName(u.id)+' · '+status+'</span><strong>'+u.powerKw.toFixed(2)+' kW</strong>'+
      '<small>'+(incident?'记录 '+escapeHtml(incident.time)+'　':'')+'整组 '+group.powerKw.toFixed(1)+' kW　<span class="storage-value">'+(frame.storage.powerKw<-.01?'放电 ':frame.storage.powerKw>.01?'充电 ':'待机 ')+signed(frame.storage.powerKw)+' kW</span></small>';
  }else if(node&&view.deviceId==='storage'){
    node.classList.toggle('storage-now',!incident);
    const kw=frame.storage.powerKw;
    const status=v=>v<-.01?'放电 ':v>.01?'充电 ':'待机 ';
    const prior=incident&&Number.isFinite(incident.branchKw)?
      '<span class="prior-reading">记录 '+escapeHtml(incident.time)+'　'+status(incident.branchKw)+signed(incident.branchKw,2)+' kW</span>':'';
    node.innerHTML=prior+'当前 · '+status(kw)+'<strong class="storage-value">'+signed(kw,2)+' kW</strong>'+
      '<small>储能电量 '+chargeReading(frame.storage.soc)+'　可用 '+usableEnergy(frame.storage.availableKwh)+'</small>';
  }else if(node) node.innerHTML=activeJob ? equipmentText(activeJob,frame.pens[pen],frame.bus.voltageV,incident) : processText(processStep,frame);
}
function refresh(){
  frame=source.frame;
  // 总览的琥珀色外沿和溶氧读数取同一个样本，悬停的青色内沿独立显示。
  const overview=view.state==='GRID'||view.state==='OVERVIEW';
  for(const [i,c] of platform.cages.entries())c.alert.visible=overview&&frame.pens[i].oxygen<CONFIG.farm.oxygenTarget;
  panels.update(frame,source.history,source.hourly,true);
  updateReadout();
  if(document.body.dataset.panel)placeClose();
  if(!$('#site-watch').hidden)updateWatch();
}
// 站内告警在当前画面展开。进入告警对象之前记录方位，退出后恢复同一处设备或网箱。
function updateWatch(){
  updateAlarms($('#watch-list'),frame,null,null,$('#watch-all'));
}
function showWatch(open){
  $('#tension').setAttribute('aria-expanded',String(open));
  $('#site-watch').hidden=!open;
  if(open)updateWatch();
  else{$('#watch-list').replaceChildren();delete $('#watch-list').dataset.cache;}
}
document.addEventListener('pointerdown',e=>{
  if(!$('#site-watch').hidden&&!e.target.closest('#tension,#site-watch'))showWatch(false);
});
document.addEventListener('focusin',e=>{
  if(!$('#site-watch').hidden&&!e.target.closest('#tension,#site-watch'))showWatch(false);
});
document.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  const d=b.dataset;
  if(d.project){
    $('#school-map').dataset.axis=d.project;
    document.querySelectorAll('[data-project]').forEach(el=>el.setAttribute('aria-pressed',String(el===b)));
    refresh();
  }else if(d.inspect){
    const watched=b.closest('#site-watch');
    if(watched)showWatch(false);
    const from=watched?rememberView():null;
    // 同秒可以有多条作业。用日志编号取当时的分路功率，保留快照直至退出本次查看。
    const logId=b.closest('[data-log-id]')?.dataset.logId;
    const record=logId?panels.logs.find(log=>String(log.id)===logId):null;
    const cage=pens.findIndex(p=>p.id===d.inspect);
    if(cage>=0){
      const base=from||rememberView();
      route('FARM',cage,d.branch||'oxygen',base,record);
      return;
    }
    const id=d.inspect.split('-')[0];
    const unit=['wave','tidal','wind'].includes(id)&&frame.devices.find(v=>v.id===id)?.units.some(u=>u.id===d.inspect)?d.inspect:null;
    select(id,unit,record,from);
  }else if(b.id==='tension'){
    showWatch($('#site-watch').hidden);
    if(!$('#site-watch').hidden)$('#site-watch button').focus({preventScroll:true});
  }else if(b.id==='log-toggle')placeClose();
  else if(b.id==='watch-all'){
    showWatch(false);
    if(document.body.classList.contains('sidebars-hidden'))$('#sidebar-toggle').click();
    if(view.state!=='GRID')route('GRID');
    if(innerWidth<=1150)drawer('right');
    const filter=$('#log-filter');
    if(filter.value!=='all'){filter.value='all';filter.dispatchEvent(new Event('change',{bubbles:true}));}
    if(!$('#right-panel').classList.contains('events-expanded'))$('#log-toggle').click();
    placeClose();
    $('#log-window').scrollTop=$('#right-panel').scrollTop=0;
  }else if(d.route||d.go)route(d.route||d.go);
  else if(d.pen!==undefined)route(view.state,+d.pen,activeJob);
  else if(d.openPen!==undefined){
    const job=b.classList.contains('hypoxia')||b.classList.contains('low')?'oxygen':b.matches('.moving,.hoisting')?'lift':null;
    route('FARM',+d.openPen,job);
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
const hub=platform.devices.get('rectifier');
// 只勾出整流舱的壳体，不对整座能源岛叠加选中色。
const shellHighlight=new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(10.46,3.39,5.79)),
  new THREE.LineBasicMaterial({color:'#70fff8',toneMapped:false}));
shellHighlight.position.set(0,1.61,-.1);shellHighlight.userData.deviceId='rectifier';
platform.rectifierMount.add(shellHighlight);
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
  if(!raycaster.ray.intersectPlane(surface,contact)){contact.x=Infinity;return -1;}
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
  // 主舱上方留出桅杆与桥面，指向装置及入口时才短暂显示空间引线。
  if(e.target.closest('[data-device-id=rectifier],[data-select=rectifier],[data-route=RECTIFIER]')||
    e.target===canvas&&Math.abs(contact.x)<10&&Math.abs(contact.z-1)<11)hub.previewUntil=Infinity;
  // 从机舱移向屏幕标记会短暂离开主舱。在鼠标穿过这段距离时保留点击目标。
  else if(hub.previewUntil===Infinity)hub.previewUntil=performance.now()+430;
  if(index<0)previewPen(null);
  else queuePreview(index);
}
document.addEventListener('pointermove',inspectPen);
document.addEventListener('focusin',e=>{
  const row=e.target.closest('[data-open-pen]');
  if(view.state==='OVERVIEW')previewPen(row?+row.dataset.openPen:null);
});
function clearPreview(){previewPen(null);picker.show(null);hub.previewUntil=0;}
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
$('#back').onclick=back;
addEventListener('keydown', e => { if(e.key!=='Escape'||$('#photo-dialog').open)return;
  if(!$('#site-watch').hidden){showWatch(false);$('#tension').focus();}
  else if($('#log-toggle[aria-expanded="true"]'))$('#log-toggle').click();
  else if(document.body.dataset.panel)drawer();
  else if(document.body.classList.contains('sidebars-hidden'))$('#sidebar-toggle').click();
  else back(); });
$('#sidebar-toggle').onclick = () => {
  const hidden=document.body.classList.toggle('sidebars-hidden');
  drawer();
  const button=$('#sidebar-toggle');
  button.setAttribute('aria-pressed',String(hidden));
  button.title=hidden?'退出沉浸模式':'沉浸模式';
  button.dataset.icon=hidden?'collapse':'expand';
  button.innerHTML=icon(button.dataset.icon);
  // 沉浸时，键盘也只遍历仍在画面中的控制项。
  for(const panel of document.querySelectorAll('.side-panel'))panel.inert=hidden;
};
// 工况只通过数据源接口修改，负载高峰独立叠加；暂停不推进任何物理积分。
function setScenario(update) {
  source.setScenario(update);weatherPicker.value=source.scenario.weather;refresh();
  document.querySelectorAll('[data-weather]').forEach(b => b.classList.toggle('active', b.dataset.weather === source.scenario.weather));
  document.querySelector('#peak').classList.toggle('active', source.scenario.peak);
  document.querySelector('#peak').setAttribute('aria-pressed', String(source.scenario.peak));
}
function setSpeed(value) { source.setSpeed(Number(value)); document.querySelector('#speed-value').textContent = `${source.speed}×`; }
function togglePause() {
  source.running?source.stop():source.start();
  document.body.classList.toggle('paused',!source.running);
  const button=$('#pause');
  button.textContent=source.running?'Ⅱ':'▶';
  button.title=source.running?'暂停仿真':'继续仿真';
  button.setAttribute('aria-label',button.title);
  refresh();
}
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
  shellHighlight.visible=view.state==='OVERVIEW'&&!view.busy&&hub.previewUntil>now;
  for(const [i,unit] of platform.cages.entries()){
    unit.cage.visible=(!remote||view.busy)&&(!inCage||i===pen);
    unit.stencil.visible=!topView;
  }
  // 网衣与鱼体使用当前物理帧，最高倍速下避免以面板的刷新周期跳动。
  const physical=source.frame;
  fish.update(physical,source.running?dt:0,elapsed,world.camera,inCage&&activeJob!==null);
  flows.update(frame,source.running?dt:0,elapsed);
  if(!remote||view.busy||view.state==='DEVICE')platform.update(frame,source.running?dt:0,physical.pens,world.camera,elapsed,fish.schools);
  const {cage,robot,diffusers}=platform.cages[pen];
  if(activeJob)view.followPart(dt,cage,activeJob,robot,diffusers);
  view.update(dt);
  view.track(dt,fish.schools[pen].sim,cage);
  world.update(frame,dt,elapsed,flows.group.visible);
  view.contain(cage,physical.pens[pen].depth);
  world.camera.updateMatrixWorld();
  updateLabels(view,energy,frame,topView);picker.update(pen);world.render();
  fpsFrames++; fpsTime += dt;
  if (fpsTime >= 1) { fps = Math.round(fpsFrames / fpsTime); document.querySelector('#fps').textContent = `${fps} 帧/秒`; fpsFrames = 0; fpsTime = 0; }
  requestAnimationFrame(animate);
}
changeView({state:'OVERVIEW',deviceId:null});
window.emsApp = { fish, world, view, platform, source, flows, rectifier, panels, select, back, setStep, setAutoStep, setScenario, setSpeed, togglePause, diagnostics: () => ({ fps, state: view.state, devices: platform.devices.size, balanceErrorPct: frame?.bus.balanceErrorPct, soc: frame?.storage.soc, drawCalls: world.renderer.info.render.calls, triangles: world.renderer.info.render.triangles }) };
requestAnimationFrame(animate);
// 在总览已绘制后预取调度图表，打开分支时复用同一加载请求。
requestAnimationFrame(()=>requestAnimationFrame(prepareCharts));
