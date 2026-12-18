/** 总览与网箱面板。所有用电数值按同一帧的母线实供分配，能量来源只列全站结构。 */
import { resourceIdle } from '../sim/devices.js';
import { icon } from './icons.js';
import { CONFIG, COLORS } from '../config.js';
import { pens, branchIds } from '../sim/farm.js';
import { cutout, number as n, signed, usableEnergy, oxygenReading } from './alerts.js';
export const names={ feeding:'自动投喂',oxygen:'深水增氧',pump:'循环水泵',cleaning:'网衣清洗',communication:'监控通信',lift:'同步卷扬' };
/** 单机特写和分路表使用同一套待机、运行和限供判定。 */
export function branchMode(u,id){
  const active=u.kw[id]>.01;
  return u.kw[id]+.01<u.request[id]?active?'限功率':'失供':!active?'待机':({
    feeding:u.activeFeed?'投喂':'待机',lift:u.motion===0?'到位':u.motion<0?'提网':'下放',communication:'在线',pump:u.pumpEco?'节能':'运行',oxygen:u.boost?'强化':'运行'
  }[id]||'运行');
}

const keys=['wind','pv','wave','tidal'];
const icons=['wind','sun','waves','tidal'];
const f=key=>'<strong data-field="'+key+'">—</strong>';
const stat=(title,key)=>'<div class="stat-row"><span>'+title+'</span>'+f(key)+'</div>';
function section(key,title,hint,content,cls=''){
  return '<section class="panel-section '+cls+'"><div class="section-heading"><h2>'+icon(key)+title+'</h2><small>'+hint+'</small></div>'+content+'</section>';
}
const readout=(label,key,unit)=>'<div class="readout"><span>'+label+'</span><div>'+f(key)+' <small>'+unit+'</small></div></div>';
const link=(text,route)=>'<button class="inline-link" data-go="'+route+'">'+text+icon('chevron')+'</button>';
const chooser=()=>'<div class="pen-switch">'+pens.map((p,i)=>'<button data-pen="'+i+'">'+p.id+'</button>').join('')+'</div>';
const totalPower=()=>'<div class="readouts">'+readout('总发电','generation','kW')+readout('总负载','load','kW')+'</div>';
const chart=id=>'<div class="chart" data-chart="'+id+'"></div>';
const trend=key=>'<div class="trace"><svg viewBox="0 0 300 64" preserveAspectRatio="none" role="img" aria-label="发电与负载趋势"><defs><linearGradient id="fill-'+key+'" x2="0" y2="1"><stop stop-color="#44deed" stop-opacity=".27"/><stop offset="1" stop-color="#44deed" stop-opacity="0"/></linearGradient></defs><path class="area" fill="url(#fill-'+key+')"/><path class="signal"/><path class="demand"/><circle r="2.4"/></svg></div>';

/** 供电概览保留启动以来的实际采样，不伪造历史曲线。 */
export function dashboard(){
  return {
    left:section('bolt','供电与负载',link('调度','GRID'),totalPower()+
      '<div class="trace-key"><span>发电</span><span>负载</span><small>损耗 '+f('conversion-total')+'</small><small class="span-time"></small></div>'+trend('balance'),'balance-card')
      +section('pulse','多源汇入',f('renewable-label'),
        '<div class="mix-bar">'+[...keys,'diesel'].map(id=>'<i data-mix="'+id+'" style="background:'+COLORS[id]+'"></i>').join('')+'</div>'+
        keys.map((id,i)=>'<button class="energy-source" data-select="'+id+'" style="--source:'+COLORS[id]+'">'+icon(icons[i])+'<span>'+['风力发电','太阳能','波浪能','海流能'][i]+'</span>'+f('source-'+id)+'<small>kW</small><em data-share="'+id+'"></em></button>').join('')+
        '<button class="standby" data-select="diesel">备用柴油机组 '+f('diesel-kw')+'</button>','source-card')
      +section('battery','储能与母线','<button class="inline-link" data-select="storage" aria-label="查看磷酸铁锂储能">'+f('storage-mode')+icon('chevron')+'</button>',
        '<div class="battery-data">'+chart('soc')+'<div>'+stat('母线电压','v-bus')+stat('储能功率','signed-storage')+stat('可用电量','energy-usable')+'</div></div>'+
        '<button class="rect-link" data-select="rectifier">'+icon('bolt')+'整流汇流装置'+icon('chevron')+'</button>','battery-card'),
    right:section('drop','养殖水环境',link('水下观察','DIVE'),
      '<div class="readouts water-values">'+readout('平均溶氧','do','mg/L')+readout('水温','temp','°C')+readout('盐度','salinity','PSU')+readout('酸碱度','ph','pH')+'</div>','water-card')
      +section('hex','网箱运行',link('作业控制','FARM'),
        '<div class="pen-table"><div class="pen-head"><span>笼号</span><span>网深 m</span><span>溶氧 mg/L</span><span>供电 kW</span><span></span></div>'+
        pens.map((p,i)=>'<button data-open-pen="'+i+'"><span><i></i>'+p.id+'</span>'+f('depth-'+i)+f('do-'+i)+f('kw-'+i)+icon('chevron')+'</button>').join('')+'</div>','pens-card')
      +section('gauge','作业用电','六笼合计 '+f('farming-total'),
        '<div class="ops-summary">'+['feeding','oxygen','lift','communication','pump','cleaning'].map(id=>'<button data-job="'+id+'"><span>'+icon(id)+names[id]+'</span>'+f('load-'+id)+'</button>').join('')+'</div>'+
        '<div class="shared-load" title="冷库制冷、生活区用电、平台与航标照明">公共设施'+f('shared-total')+'</div>'+
        '<button class="standby" data-select="loads">全平台负载明细 '+f('load-detail')+icon('chevron')+'</button>','jobs-card')
  };
}

/** 甲板和水下使用同一个目标笼以及同一组合闸状态。 */
export function penPanels(dive) {
  const control=(id,label)=>'<button data-work="'+id+'">'+(id==='auto'?'':icon(({feed:'feeding',clean:'cleaning',boost:'oxygen'})[id]||id))+'<span>'+label+'</span></button>';
  const operations=section('hex','作业控制',control('auto','恢复自动'),
    '<div class="job-switches">'+control('feed','投喂')+control('boost','增氧')+control('clean','清网')+'</div>'+
    '<div class="stat-row"><span>网衣升降</span>'+f('lift-state')+'</div><div class="depth-bar" aria-label="网衣深度，范围 8 至 14 米"><i></i></div>'+
    '<div class="job-switches">'+control('up','提网')+control('stop','停止')+control('down','下放')+'</div>','operations-card');
  return {
    left:section('hex','当前网箱',f('pen-name'),chooser()+
      '<div class="readouts">'+readout('本笼实供','pen-kw','kW')+readout('累计用电','pen-kwh','kWh')+'</div>')+
      section('bolt','分路供电','',
        '<div class="branch-table"><div><span>设备</span><span>状态</span><span>实供 kW</span></div>'+
        branchIds.map(id=>'<button data-job="'+id+'"><span>'+icon(id)+names[id]+'</span>'+f('mode-'+id)+f('branch-'+id)+icon('chevron')+'</button>').join('')+'</div>')+
      section('pulse','全站供需','<span class="span-time"></span>'+link('整流汇流','RECTIFIER'),totalPower()+trend('balance')+
        stat('母线电压','v-bus')+stat('储能功率','direction')+stat('全站变换损耗','loss')+stat('功率平衡误差','balance-error')),
    right:section('drop','水质与环境',f('water-state'),
        '<div class="readouts water-values">'+readout('溶解氧','do','mg/L')+readout('水温','temp','°C')+readout('盐度','salinity','PSU')+readout('酸碱度','ph','pH')+'</div>'+
        '<div class="oxygen-history"><div><span data-field="oxygen-span"></span>'+f('oxygen-delta')+'</div><svg viewBox="0 0 300 32" preserveAspectRatio="none" role="img" aria-label="本笼溶氧变化"><path/><circle r="2.4"/></svg></div>'+
        '<div class="water-pair">'+stat('笼内流速','current')+stat('水下能见度','visibility')+'</div>')+
      operations+
      section('fish','鱼群分布',f('fish-n')+
        '<div class="projection"><button data-project="side" aria-pressed="true">水深</button><button data-project="top" aria-pressed="false">俯视</button></div>',
        '<canvas id="school-map" role="img" width="600" height="180"></canvas>'+
        stat('<span data-field="zone-caption"></span>','food-school')+stat('平均游速','fish-speed')+stat('平均水深','fish-depth')+stat('投喂累计','feed-kg')+stat('摄像云台','camera-mode'),'school-card')
  };
}

/** 实时供需曲线固定右边界，保留 60 秒的实际观测窗口。 */
function updateTrend(history) {
  const svg=document.querySelector('.trace svg'); if(!svg||!history.length)return;
  const rows=history.slice(-61);
  // 纵轴随实际区间移动，最小跨度 50 kW，避免微小波动被夸大。标注上下限。
  const high=Math.ceil((Math.max(...rows.map(r=>Math.max(r.generation,r.load)))+10)/10)*10;
  const low=Math.max(0,Math.min(high-50,Math.floor((Math.min(...rows.map(r=>Math.min(r.generation,r.load)))-10)/10)*10));
  svg.parentElement.dataset.low=low;
  svg.parentElement.dataset.high=high;
  const end=rows.at(-1).simTimeSec;
  const span=end-rows[0].simTimeSec;
  const timeSpan=Math.max(5,span);
  const key=document.querySelector('.span-time');
  const caption=span?'近 '+span+' s':'采样中';
  if(key)key.textContent=caption;
  svg.setAttribute('aria-label',caption+' · 发电与负载趋势');
  const x=i=>298-(end-rows[i].simTimeSec)*270/timeSpan, y=value=>60-(value-low)/(high-low)*55;
  const path=key=>rows.map((r,i)=>(i?'L':'M')+x(i).toFixed(1)+','+y(r[key]).toFixed(1)).join('');
  const signal=path('generation');
  svg.querySelector('.area').setAttribute('d',signal+'L298 64H'+x(0)+'Z');
  svg.querySelector('.signal').setAttribute('d',signal);
  svg.querySelector('.demand').setAttribute('d',path('load'));
  const dot=svg.querySelector('circle');dot.setAttribute('cx',298);dot.setAttribute('cy',y(rows.at(-1).generation));
}

/** 使用已采集的 600 秒历史，按已有时长展开，启动前的区间不补点。纵轴至少跨 0.30 mg/L。 */
function oxygenTrend(history,i,put){
  if(!history.length)return;
  const svg=document.querySelector('.oxygen-history svg');
  const len=history.length,values=history.map(h=>h.oxygen[i]);
  const high=Math.max(...values),low=Math.min(...values);
  const center=(low+high)/2,span=Math.max(.3,high-low);
  const dy=values.at(-1)-values[0];
  const end=history.at(-1).simTimeSec,seconds=end-history[0].simTimeSec;
  const stride=Math.max(1,Math.ceil(len/300));
  put('oxygen-span',seconds?'溶氧变化 · 近 '+(seconds>=599?'10 分钟':seconds>=120?n(seconds/60)+' 分钟':seconds+' s'):'溶氧变化 · 采样中');
  const last=29-26*(.5+(values.at(-1)-center)/span);
  let path='';
  for(let j=0;j<len;j++){
    if(j%stride!==0&&j!==len-1)continue;
    const x=297-294*(end-history[j].simTimeSec)/Math.max(5,seconds);
    const y=29-26*(.5+(values[j]-center)/span);
    path+=(j?'L':'M')+x.toFixed(1)+','+y.toFixed(1);
  }
  svg.querySelector('path').setAttribute('d',path);
  svg.querySelector('circle').setAttribute('cx',297);
  svg.querySelector('circle').setAttribute('cy',last);
  const label=svg.closest('.oxygen-history');
  label.dataset.low=String(values.at(-1)<CONFIG.farm.oxygenTarget);
  label.title='已采样 '+len+' 点 · '+n(low,2)+' 至 '+n(high,2)+' mg/L';
  put('oxygen-delta',(Math.abs(dy)<.005?'0.00':(dy>0?'+':'')+n(dy,2))+' mg/L');
}

/** 位置剖面来自鱼体质心。左右为笼内横距，橙色虚线为投喂区，亮点逐尾绘制。 */
function schoolMap(fish,u){
  const canvas=document.querySelector('#school-map');
  if(!canvas.clientWidth)return;
  const w=canvas.clientWidth,h=canvas.clientHeight;
  const top=canvas.dataset.axis==='top';
  const key=u.id+' · '+fish.length+' 尾 · '+(top?'网箱俯视，朝向能源岛':'水深剖面，0 至 '+n(u.depth)+' 米');
  canvas.setAttribute('aria-label',key);canvas.title=key+'。每点一尾，亮度随重叠数量变化。';
  if(canvas.width!==w*2||canvas.height!==h*2){canvas.width=w*2;canvas.height=h*2;}
  const c=canvas.getContext('2d');
  c.setTransform(2,0,0,2,0,0);c.clearRect(0,0,w,h);
  const mid=top?w*.34:w*.54,base=top?h/2:6;
  const sx=top?(h-7)/29.3:(w-52)/34,sy=top?sx:(h-13)/u.depth;
  const x=v=>mid+v*sx,y=v=>base+v*sy;
  const line=(a,b,d,e)=>{c.beginPath();c.moveTo(a,b);c.lineTo(d,e);c.stroke();};
  c.textBaseline='middle';c.font='11px Bahnschrift, Microsoft YaHei';
  c.fillStyle='#abcada';c.strokeStyle='#47809970';c.lineWidth=1;
  if(top){
    c.beginPath();
    for(let i=0;i<6;i++){
      const a=i*Math.PI/3;
      c.lineTo(x(16.9*Math.cos(a)),y(16.9*Math.sin(a)));
    }
    c.closePath();c.strokeStyle='#569dae';c.stroke();c.strokeStyle='#47809970';
    line(x(-16.9),y(0),x(16.9),y(0));line(x(0),y(-14.64),x(0),y(14.64));
    c.fillText('↑ 能源岛',w*.62,h*.27);
    c.fillStyle='#8ce6ef';c.fillText('笼内横距 34 m',w*.62,h*.73);
  }else{
    for(const v of [0,u.depth*.5,u.depth]){
      line(x(-16.9),y(v),x(16.9),y(v));
      c.fillText(n(v,v===0?0:1)+' m',1,y(v));
    }
    for(const v of [-16.9,-8.45,0,8.45,16.9])line(x(v),y(0),x(v*.94),y(u.depth));
  }
  // 平面密度光斑仅表达投影聚集度，避免把散点误读成声呐测量。
  c.globalCompositeOperation='lighter';
  for(const f of fish){
    const px=x(f.x),py=y(top?f.z:-f.y);
    const r=top?3.3:6;
    const grad=c.createRadialGradient(px,py,0,px,py,r);
    grad.addColorStop(0,'#12567770');grad.addColorStop(1,'#0e5d7e00');
    c.fillStyle=grad;c.fillRect(px-r,py-r,2*r,2*r);
    c.fillStyle='#7ee8eabe';
    c.beginPath();c.arc(px,py,top?.84:1.18,0,Math.PI*2);c.fill();
  }
  c.globalCompositeOperation='source-over';
  // 饵点覆盖在鱼群上层，深色衬底让橙线在鱼群密集时仍保持对比。
  const guide=()=>{
    if(top){c.beginPath();c.arc(mid,y(-2.6),5*sx,0,2*Math.PI);c.stroke();}
    else line(x(-5),y(1.93),x(5),y(1.93));
  };
  c.setLineDash([3,3]);
  if(u.activeFeed){
    c.strokeStyle='#18282d';c.lineWidth=3.6;guide();
    if(top){
      c.beginPath();c.arc(mid,y(-2.6),2.8,0,2*Math.PI);c.setLineDash([]);c.stroke();
      c.fillStyle='#ffb551';c.fill();c.setLineDash([3,3]);
    }else{
      c.fillStyle='#ffce7e';c.fillText('饵区',x(5)+5,y(1.93));
    }
  }
  c.strokeStyle=u.activeFeed?'#ffb551':'#93bec150';c.lineWidth=1.5;guide();
  c.setLineDash([]);
}

export function updateFarm(frame,history,view,put,school) {
  const {pens:units,bus,storage,devices}=frame;
  const data=Object.fromEntries(devices.map(d=>[d.id,d]));
  const u=units[view.pen||0],home=view.state==='OVERVIEW';
  const value=k=>home?units.reduce((s,p)=>s+p[k],0)/units.length:u[k];
  put('do',oxygenReading(value('oxygen')));put('temp',n(value('temp')));put('ph',n(value('ph'),2));put('salinity',n(value('salinity')));
  put('v-bus',n(bus.voltageV)+' V');put('signed-storage',signed(storage.powerKw)+' kW');
  put('conversion-total',n(bus.conversionLossKw)+' kW');
  put('energy-usable',usableEnergy(storage.availableKwh,0));
  updateTrend(history);
  if(home){
    document.querySelector('.battery-card').dataset.mode=storage.mode;
    put('renewable-label','可再生 '+n(bus.totalGenerationKw?bus.renewableKw/bus.totalGenerationKw*100:0,1)+'%');
    for(const id of [...keys,'diesel']){
      const device=data[id],share=bus.totalGenerationKw?100*device.powerKw/bus.totalGenerationKw:0;
      document.querySelector('[data-mix="'+id+'"]').style.width=share+'%';
      if(id!=='diesel'){
        put('source-'+id,n(device.powerKw));
        document.querySelector('[data-share="'+id+'"]').textContent=n(share,1)+'%';
        const row=document.querySelector('[data-select="'+id+'"]');
        const idle=resourceIdle(device,frame.environment);
        row.classList.toggle('warning',device.alarm);
        row.classList.toggle('recovering',!!device.recovering);
        row.classList.toggle('unpowered',idle);
        const caption=({wind:'风电',pv:'光伏',tidal:'海流',wave:'波浪'})[id];
        const stop=cutout(device,frame.environment);
        row.querySelector('span').textContent=device.fault?caption+'故障':stop?caption+(device.powerKw?'单机切出':'切出'):idle?caption+'待机':device.recovering?caption+'观察':device.alarm?caption+'波动':
          ({wind:'风力发电',pv:'太阳能',tidal:'海流能',wave:'波浪能'})[id];
        row.title=device.alarm?device.alarmReason:idle?'当前资源不足，设备处于待机状态':device.name;
      }
    }
    put('diesel-kw',data.diesel.powerKw>0?n(data.diesel.powerKw)+' kW':'待机');
    units.forEach((unit,i)=>{
      const row=document.querySelector('.pen-table [data-open-pen="'+i+'"]');
      row.classList.toggle('low',unit.oxygen<CONFIG.farm.oxygenTarget);
      row.classList.toggle('hoisting',!!unit.motion&&unit.kw.lift>.01);
      put('depth-'+i,n(unit.depth));put('do-'+i,oxygenReading(unit.oxygen));put('kw-'+i,n(unit.total));});
    for(const l of frame.loads)put('load-'+l.id,n(l.powerKw)+' kW');
    document.querySelector('.ops-summary [data-job=lift]').classList.toggle('hoisting',units.some(u=>u.motion&&u.kw.lift>.01));
    const cages=units.reduce((sum,unit)=>sum+unit.total,0);
    put('farming-total',n(cages)+' kW');
    put('shared-total',n(Math.max(0,bus.totalLoadKw-cages))+' kW');
    put('load-detail',n(bus.totalLoadKw)+' kW');
    return;
  }
  oxygenTrend(history,view.pen,put);
  put('pen-name',u.id);put('pen-kw',n(u.total));put('pen-kwh',n(u.energyKwh,2));
  put('direction',(storage.powerKw<-.01?'放电 ':storage.powerKw>.01?'充电 ':'待机 ')+signed(storage.powerKw)+' kW');
  put('loss',n(bus.conversionLossKw)+' kW');put('current',n(u.current,2)+' m/s');put('visibility',n(u.visibility)+' m');
  put('water-state',u.oxygen>=CONFIG.farm.oxygenTarget?'溶氧正常':'低于 '+CONFIG.farm.oxygenTarget.toFixed(1)+' mg/L');
  put('feed-kg',n(u.feedKg,2)+' kg');put('camera-mode',u.kw.communication>0?'在线':'失供');
  const fish=school.sim.fish;
  schoolMap(fish,u);
  const near=fish.filter(f=>Math.hypot(f.x,f.y+1.93,f.z+2.6)<5).length;
  put('food-school',near+' 尾 · '+n(100*near/fish.length,0)+'%');
  // 竖屏操作时保留设备功率、累计量与摄食区响应。复用侧栏的同一物理帧与计数。
  const meter=document.querySelector('#feed-meter');
  if(meter){
    meter.hidden=!u.activeFeed&&!u.feedKg&&!u.feeding;
    if(!meter.hidden){
      const status=u.activeFeed?'投喂':u.feeding?'限供':'待机';
      meter.textContent=status+' '+n(u.kw.feeding,2)+' kW　累计 '+n(u.feedKg,2)+' kg　饵区 '+near+'/'+fish.length+' 尾';
    }
  }
  document.querySelector('[data-field="food-school"]').classList.toggle('feeding',u.activeFeed);
  put('zone-caption',u.activeFeed?'饵点 5 m 内':'投喂区 5 m 内 · 停喂');
  put('fish-n',fish.length+' 尾');put('fish-speed',n(fish.reduce((s,f)=>s+Math.hypot(f.vx,f.vy,f.vz),0)/fish.length,2)+' m/s');
  put('fish-depth',n(fish.reduce((s,f)=>s-f.y,0)/fish.length,2)+' m');
  for(const id of branchIds){
    const mode=branchMode(u,id);
    const branch=document.querySelector('.branch-table [data-job="'+id+'"]');
    branch.style.setProperty('--share',(u.total>0?100*u.kw[id]/u.total:0)+'%');
    branch.dataset.state=mode==='失供'||mode==='限功率'?'limited':mode==='待机'?'idle':'active';
    branch.title=names[id]+' · 占本笼 '+n(u.total>0?100*u.kw[id]/u.total:0)+'%';
    put('mode-'+id,mode);put('branch-'+id,n(u.kw[id],2));
  }
  put('lift-state',n(u.depth,2)+' m  ·  '+(u.motion?u.kw.lift?u.motion<0?'提网中':'下放中':'等待供电':'已锁定'));
  document.querySelector('.depth-bar i').style.width=((u.depth-CONFIG.farm.shallow)/(CONFIG.farm.depth-CONFIG.farm.shallow)*100)+'%';
  for(const b of document.querySelectorAll('[data-pen]')){
    b.classList.toggle('active',+b.dataset.pen===view.pen);
    b.setAttribute('aria-pressed',String(+b.dataset.pen===view.pen));
  }
  for(const b of document.querySelectorAll('[data-work]')){
    const id=b.dataset.work;
    const active={feed:u.feeding,boost:u.boost,clean:u.cleaning,pump:u.pumpEco,up:u.motion<0,down:u.motion>0}[id];
    b.classList.toggle('active',!!active);
    b.disabled=(id==='stop'&&!u.motion)||(id==='up'&&u.depth<=CONFIG.farm.shallow)||(id==='down'&&u.depth>=CONFIG.farm.depth);
    if(id==='pump'){b.textContent=u.pumpEco?'恢复泵速':'切换节能';b.setAttribute('aria-pressed',String(active));}
    if( id==='feed'||id==='boost'||id==='clean'){
      const label=b.querySelector('span')||b;
      label.textContent=({feed:u.feeding?'停止投喂':'开始投喂',boost:u.boost?'恢复常规':b.closest('#center-actions')?'开启强化增氧':'强化增氧',clean:u.cleaning?'停止清网':'开始清网'})[id];
      b.setAttribute('aria-pressed',String(active));
    }
  }
  const manual=u.feed!==null||u.clean!==null||u.boost||u.motion||u.pumpEco;
  const reset=document.querySelector('.operations-card [data-work="auto"]');
  const heading=reset.closest('.section-heading').querySelector('h2');
  const jobMode=manual?'手动作业':'作业控制';
  if(heading.lastChild.textContent!==jobMode)heading.lastChild.textContent=jobMode;
  reset.disabled=!manual;
  reset.querySelector('span').textContent=manual?'恢复自动':'自动运行';
  reset.title=manual?'恢复本笼的定时作业并停止卷扬':'当前按时段运行';
  document.querySelector('.depth-bar').title='网深 '+n(u.depth,2)+' m · 8 至 14 m';
}
