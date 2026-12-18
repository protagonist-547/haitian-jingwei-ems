/** 告警与调度展示：只解释标准帧，启停与切负荷决策均由仿真引擎完成。 */
import { CONFIG, DEVICE_META, SCENARIOS } from '../config.js';
import { pens } from '../sim/farm.js';
import { resourceIdle, windAt } from '../sim/devices.js';

export const LEVEL_NAMES = { NORMAL: '正常', MEDIUM: '关注', HIGH: '紧张', CRITICAL: '短缺' };

/** 转义未来真实数据源可能带入的文本，避免遥测内容被当作页面标记。 */
export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
}

/** 数值为空时显示占位，不将未知遥测伪装成零。 */
export function number(value, digits = 1) {
  return Number.isFinite(value) ? value.toFixed(digits) : '—';
}

// 阈值以内的末几千分之一仍然触发低氧。显示两位时避免出现“6.00 低于 6.00”的误读。
export function oxygenReading(value){
  const limit=CONFIG.farm.oxygenTarget;
  return value<limit&&Number(number(value,2))>=limit?'＜'+number(limit,2):number(value,2);
}

/** 电量接近上下限时区分尚有余量和已达边界，避免一位小数掩盖方向。 */
export function chargeReading(soc){
  const {minSoc,maxSoc}=CONFIG.storage;
  const rounded=number(soc*100);
  if(soc>minSoc&&Number(rounded)===minSoc*100)return '＞'+minSoc*100+'%';
  if(soc<maxSoc&&Number(rounded)===maxSoc*100)return '＜'+maxSoc*100+'%';
  return rounded+'%';
}

/** 剩余不到一度时以瓦时显示，余量为零才显示零。 */
export function usableEnergy(kwh,digits=1){
  if(kwh>0&&kwh<1)return (kwh<.001?'＜1':number(kwh*1000,0))+' Wh';
  return number(kwh,digits)+' kWh';
}

/** 储能独自填补可再生电力缺口时的预计时长。 */
export function reserveTime(hours){
  if(hours===null)return '当前无供电缺口';
  if(hours>=1)return number(hours,hours>=24?0:2)+' 小时';
  const seconds=hours*3600;
  if(seconds>=60)return number(seconds/60,1)+' 分钟';
  return (seconds>0&&seconds<1?'＜1':Math.floor(seconds))+' 秒';
}

/** 储能接口统一用正号表示充电。小功率改用两位，防止出现带符号的零。 */
export function signed(value, digits=1) {
  if (!Number.isFinite(value)) return '—';
  if (Math.abs(value) <= .01) return number(0,digits);
  return (value > 0 ? '+' : '') + number(value, Math.abs(value) < .05 ? 2 : digits);
}

/** 单条判据包含当前值、门槛与受限进度，持续时间均来自仿真秒。 */
function criterion(label, passed, value, progress = null) {
  const bar = progress === null ? '' : '<div class="progress-track"><div class="progress-fill" style="width:' + Math.min(100, Math.max(0, progress * 100)) + '%"></div></div>';
  return '<div class="criterion ' + (passed ? 'criterion-pass' : '') + '"><span>' + (passed ? '✓' : '○') + ' ' + label + '</span><span class="criterion-value">' + value + '</span>' + bar + '</div>';
}

/** 完整呈现一号启机、二号增援及三项同时满足的停机判据。 */
export function renderDiesel(frame) {
  const { diesel, storage, bus } = frame;
  const c = diesel.criteria;
  const d = CONFIG.diesel;
  const running = diesel.unit1.running || diesel.unit2.running;
  const rows = [
    criterion('能源状态达到短缺', c.isCritical, LEVEL_NAMES[frame.ems.tensionLevel]),
    criterion('短缺持续 · 一号启机', c.criticalDurationSec >= d.startDelaySec, number(Math.min(c.criticalDurationSec, d.startDelaySec), 0) + ' / ' + d.startDelaySec + ' 秒', c.criticalDurationSec / d.startDelaySec),
    criterion('缺口超限 · 二号增援', diesel.unit1.running && c.deficitExceeds400Kw, number(bus.deficitKw) + (bus.deficitKw>d.unitKw?' > ':' ≤ ') + d.unitKw + ' kW'),
    criterion('停机：储能电量充足', c.socAbove60, number(storage.soc * 100) + (c.socAbove60?' > ':' ≤ ') + d.stopSoc * 100 + '%'),
    criterion('停机：可再生持续盈余', c.surplusDurationSec >= d.surplusStopSec, number(Math.min(c.surplusDurationSec, d.surplusStopSec), 0) + ' / ' + d.surplusStopSec + ' 秒', c.surplusDurationSec / d.surplusStopSec),
    criterion('停机：最短运行时间', running && c.minRunTimeSec >= d.minRunSec, number(Math.min(c.minRunTimeSec, d.minRunSec), 0) + ' / ' + d.minRunSec + ' 秒', c.minRunTimeSec / d.minRunSec),
  ];
  return '<div class="stat-row"><span>能源紧张度</span><span class="status-badge" data-level="' + frame.ems.tensionLevel + '">' + LEVEL_NAMES[frame.ems.tensionLevel] + '</span></div>'
    + '<div class="stat-row"><span>一号机 · ' + d.unitKw + ' kW</span><strong>' + (diesel.unit1.running ? '运行 ' + number(diesel.unit1.powerKw) + ' kW' : '备用待机') + '</strong></div>'
    + '<div class="stat-row"><span>二号机 · ' + d.unitKw + ' kW</span><strong>' + (diesel.unit2.running ? '运行 ' + number(diesel.unit2.powerKw) + ' kW' : '备用待机') + '</strong></div>'
    + '<div class="criteria-list" data-running="'+running+'">' + rows.join('') + '</div>'
    + '<div class="stat-row"><span>综合决策</span><strong>' + escapeHtml(diesel.recommendation) + '</strong></div>'
    + (running||c.isCritical?'<p class="muted">'+(running?'盈余稳定剩余 '+number(c.stopSurplusRemainingSec,0)+' 秒 · 最短运行剩余 '+number(Math.max(0,d.minRunSec-c.minRunTimeSec),0)+' 秒':'一号机启动剩余 '+number(c.startRemainingSec,0)+' 秒')+'</p>':'');
}

/** 编号与三维机体标记一致。 */
export function unitName(id){
  const [type,index]=id.split('-');
  const short={wave:'W',wind:'WT',tidal:'T'}[type];
  return short&&index?short+index.padStart(2,'0'):DEVICE_META[type]?.name||type;
}

/** 用机位风速判断切出，避免把限功率或静风待机误报为保护动作。 */
export function cutout(group,env,unitId=null){
  if(group?.id!=='wind')return '';
  let count=0;
  for(const [i,u] of group.units.entries()){
    if(windAt(env.windSpeed,i)<=CONFIG.wind.cutOut)continue;
    if(u.id===unitId)return '强风切出';
    count++;
  }
  if(unitId||!count)return '';
  return count===group.units.length?'强风切出':'单机切出';
}

/** 先定位唯一故障子机。没有故障时，只有单一子机波动才绑定单机数值。 */
export function alertUnit(device){
  if(!device?.alarm||device.units.length<2)return null;
  const affected=device.units.filter(u=>device.fault?u.fault:u.alarm);
  return affected.length===1?affected[0]:null;
}

function locate(id,operation){
  const source=operation?' data-branch="'+escapeHtml(operation)+'"':'';
  return ' data-inspect="'+escapeHtml(id)+'"'+source;
}

/** 故障与波动均显示来自模型的原因，不从界面推断设备故障。 */
function renderAlarm(frame, deviceId = null, unitId = null) {
  const devices = frame.devices.filter(device => device.alarm && (!deviceId || device.id === deviceId));
  if(unitId){
    const unit=devices[0]?.units.find(u=>u.id===unitId);
    if(!unit?.alarm)return '<div class="empty-state">当前无告警</div>';
    const event=frame.ems.logs.findLast(log=>log.type==='alarm'&&log.deviceId===unitId);
    const stamp=event?'<time class="log-time">'+escapeHtml(event.time)+'</time>':'';
    // 机位与发生时间独占首行。多项原因仅在顿号之间换行。
    const reasons=unit.alarmReason.split('、').map(escapeHtml).join('、<wbr>');
    return '<div class="alarm-banner unit-alert'+(unit.recovering?' recovering':'')+'" role="status">'+
      '<div>'+stamp+'<strong>'+unitName(unitId)+'</strong></div><div>'+reasons+'</div></div>';
  }
  const water=deviceId?'':frame.pens.filter(p=>p.oxygen<CONFIG.farm.oxygenTarget).map(p=>
    '<button class="alarm-banner water-alert"'+locate(p.id)+'><strong>'+escapeHtml(p.id)+' · 溶氧偏低</strong><span>下限 '+number(CONFIG.farm.oxygenTarget,1)+' mg/L</span><b data-oxygen></b></button>').join('');
  if (!devices.length&&!water) return '<div class="empty-state">'+(deviceId?'当前无告警':'全站无活动告警')+'</div>';
  // 先排故障隔离与有功波动，再列低氧、资源待机和恢复观察。保留原始触发原因供详情查看。
  const groups=[[],[],[water],[],[]];
  for(const device of devices){
    const unit=alertUnit(device),target=unit?.id||device.id;
    const name=device.name+(unit?' · '+unitName(target):'');
    const idle=resourceIdle(device,frame.environment);
    const rank=device.fault?0:device.recovering?4:idle?3:1;
    const stop=cutout(device,frame.environment,unit?.id);
    const reason=device.fault?'故障隔离':stop?stop:device.recovering?'恢复观察':idle?
      (device.id==='wind'?'低风速待机':'无光待机'):deviceId?device.alarmReason:'出力波动';
    const style=rank===4?' recovering':rank===3?' waiting':'';
    const tip=(device.recovering?'恢复观察':device.alarmReason)+' · 连续 '+CONFIG.ems.alarmClearSec+' 秒正常消警';
    groups[rank].push('<button class="alarm-banner'+style+'"'+locate(target)+' title="'+escapeHtml(tip)+'">'+
      '<strong>'+escapeHtml(name)+'</strong><span>'+escapeHtml(reason)+'</span><b data-output="'+device.id+'"></b></button>');
  }
  return groups.flat().join('');
}

// 按钮的文字值单独刷新，60 倍速下也不在按下和抬起之间替换点击对象。
export function updateAlarms(list,frame,deviceId=null,unitId=null,fallback=null){
  const html=renderAlarm(frame,deviceId,unitId);
  const changed=list.dataset.cache!==html;
  if(changed){
    const key=list.contains(document.activeElement)&&document.activeElement.dataset.inspect;
    list.innerHTML=html;list.dataset.cache=html;
    if(key)(Array.from(list.children).find(b=>b.dataset.inspect===key)||fallback)?.focus({preventScroll:true});
  }
  for(const value of list.querySelectorAll('[data-oxygen]')){
    const id=value.closest('[data-inspect]').dataset.inspect;
    const pen=frame.pens.find(p=>p.id===id);
    value.textContent=oxygenReading(pen.oxygen)+' mg/L';
  }
  for(const value of list.querySelectorAll('[data-output]')){
    const source=frame.devices.find(d=>d.id===value.dataset.output);
    const target=value.closest('[data-inspect]').dataset.inspect;
    const unit=source.units.find(u=>u.id===target);
    value.textContent=number((unit||source).powerKw,unit?2:1)+' kW';
    if(source.recovering)value.previousElementSibling.textContent=source.alarmReason;
  }
  return changed;
}

/** 筛选调度日志；协调高峰负荷与电源短缺切负荷使用不同类别。 */
export function renderLogs(logs, { type = 'all', deviceId = null } = {}) {
  const matches=logs.filter(log=>(type==='all'||log.type===type)&&
    (!deviceId||log.deviceId===deviceId||log.deviceId.startsWith(deviceId+'-')));
  const unique=matches.filter(log=>log.type!=='alarm'||!matches.some(unit=>
    unit.deviceId.startsWith(log.deviceId+'-')&&unit.time===log.time&&unit.action===log.action&&unit.reason.includes(log.reason)
  ));
  // 全部记录按同一时刻的连续动作合并展示。单类筛选仍返回原始记录，不改动帧内事件。
  const selected=[];
  for(const item of unique){
    const last=selected.at(-1);
    if(type==='all'&&last?.time===item.time){
      if(item.type==='tension'&&last.deviceId==='storage'&&last.type==='dispatch'){
        selected[selected.length-1]={...last,action:last.action+' · 供电'+item.result};
        continue;
      }
      if(last.type==='scenario'&&last.action===SCENARIOS.fault&&item.type==='alarm'&&item.deviceId==='wave-1'){
        selected[selected.length-1]={...item,reason:item.reason.replace('检测到设备故障',last.reason)};
        continue;
      }
    }
    selected.push(item);
  }
  selected.reverse();
  if (!selected.length) {
    const empty={diesel:'近期无启停记录',storage:'近期无储能调节',loads:'近期无负载调度'};
    const message=empty[deviceId]||(deviceId?'近期无告警记录':'暂无符合条件的调度记录');
    return '<div class="empty-state">'+message+'</div>';
  }
  const limit=DEVICE_META.storage.ratedKw*.03;
  const crossDay=deviceId==='storage'&&selected.some(l=>l.time.startsWith('D'));
  const displayTime=t=>crossDay&&!t.startsWith('D')?'D1 '+t:t;
  const minor=log=>log?.deviceId==='storage'&&log.type==='dispatch'&&Math.abs(log.branchKw)<limit;
  const entry=log=>{
    const trace=log.type==='alarm'&&Object.hasOwn(DEVICE_META,log.deviceId.split('-')[0]);
    const cage=(log.type==='water'||log.type==='operation')&&pens.some(p=>p.id===log.deviceId);
    const water=cage&&log.type==='water';
    const storage=log.deviceId==='storage'&&log.type==='dispatch';
    const unit=unitName(log.deviceId),group=log.deviceId.split('-')[0];
    const target=trace?(log.deviceId.includes('-')&&!deviceId?DEVICE_META[group].name+' · ':'')+unit+' · ':'';
    // 小幅跨零与大额补偿分开称呼，保留同秒合并的供电状态和原始日志。
    const action=minor(log)&&log.branchKw<-.01?log.action.replace('储能放电补偿','储能转入放电'):log.action;
    // 设备页沿时间顺序保留调节记录，功率取事件发生时的母线侧读数。
    if(storage&&deviceId==='storage'&&Number.isFinite(log.branchKw)){
      const mode=log.branchKw<-.01?'放电':log.branchKw>.01?'充电':'待机';
      return '<article class="log-entry" data-log-id="'+escapeHtml(log.id)+'" title="'+escapeHtml(log.reason)+'">'+
        '<div class="power-record" data-mode="'+mode+'"><time class="log-time">'+escapeHtml(displayTime(log.time))+'</time><span>'+
        mode+'</span><strong>'+signed(log.branchKw,2)+' kW</strong></div></article>';
    }
    const item=target+(water?action.replace(log.deviceId+' ',log.deviceId+' · '):action);
    const head='<span class="log-time">'+escapeHtml(log.time)+'</span><strong>'+escapeHtml(item)+'</strong>';
    return '<article class="log-entry" data-log-id="'+escapeHtml(log.id)+'">'+((trace||cage||storage)&&log.deviceId!==deviceId?'<button class="log-locate"'+locate(log.deviceId,cage&&!water?log.job||'farm':null)+'>'+head+'</button>':'<div>'+head+'</div>')+
      '<div class="log-reason">原因　'+escapeHtml(log.reason)+'</div><div class="log-result">结果　'+escapeHtml(log.result)+'</div></article>';
  };
  // 只折叠相邻且幅值很小的储能切换，避免遮蔽其他调度。原始条目保留时间、功率和定位入口。
  let html=deviceId?'':'<h3 class="log-subtitle">历史记录 · '+selected.length+'</h3>';
  for(let i=0;i<selected.length;){
    const start=i++;
    // 设备页的最新两条保持展开，与摘要一致。
    if((!deviceId||deviceId==='storage'&&start>=2)&&minor(selected[start]))while(minor(selected[i]))i++;
    const run=selected.slice(start,i);
    if(run.length<3)html+=run.map(entry).join('');
    else{
      const group=escapeHtml(run.at(-1).id);
      const first=displayTime(run.at(-1).time).slice(0,-3),last=displayTime(run[0].time).slice(0,-3);
      const period=first===last?displayTime(run[0].time):first+'–'+(first.slice(0,-5)===last.slice(0,-5)?last.slice(-5):last);
      html+='<details class="log-group" data-group="'+group+'"><summary data-log-id="g'+group+
        '"><span class="log-time">'+escapeHtml(period)+'</span>'+(deviceId?'小幅切换':'储能小幅切换')+' · '+run.length+
        ' 次<small>±'+number(limit,0)+' kW 内</small></summary>'+run.map(entry).join('')+'</details>';
    }
  }
  return html;
}