/** 四态面板控制：遥测来自统一数据帧；视图切换保留页面骨架并释放旧图表。 */
import { resourceIdle, windAt } from '../sim/devices.js';
import { dashboard, penPanels, updateFarm } from './farm.js';
import { icon } from './icons.js';
import { CONFIG, DEVICE_META } from '../config.js';
import { createCharts } from './charts.js';
import { cutout, unitName, LEVEL_NAMES, escapeHtml, number, signed, chargeReading, usableEnergy, reserveTime, oxygenReading, renderDiesel, updateAlarms, renderLogs } from './alerts.js';

const STEPS = [
  { title: '多源输入', text: '风电、光伏、海洋能分路接入。出力为零时该通道停流，储能接在第四端口。' },
  { title: '整流变换', text: '风电与海洋能经整流变换。光伏有出力时跟踪最大功率点。' },
  { title: '母线汇流', text: '铜排将净功率分配给六座网箱和公共设施。储能参与平衡，母线标称 750 V。' },
  { title: '双向储能', text: '白线向负载供电。绿色箭头指向电池，琥珀色箭头指回母线。' },
];

/** 以下短模板只生成结构；实时值使用textContent填充，避免不断销毁焦点元素。 */
const field = (key, tag = 'strong') => '<' + tag + ' data-field="' + key + '">—</' + tag + '>';
const row = (label, key) => '<div class="stat-row"><span>' + label + '</span>' + field(key) + '</div>';
const section = (title, hint, content) => '<section class="panel-section"><div class="section-heading"><h2>' + title + '</h2><small>' + hint + '</small></div>' + content + '</section>';
const chart = (id, size = '') => '<div class="chart ' + size + '" data-chart="' + id + '" role="img" aria-label="' + ({ soc: '储能电量环形图', energy: '分源发电历史图', sankey: '实时能流桑基图', power: '设备功率波动曲线', characteristic: '设备特性曲线与工作点', bus: '直流母线电压曲线' }[id]) + '"></div>';
const metric = (label, key, unit) => '<div class="metric"><span>' + label + '</span><div class="metric-value">' + field(key, 'span') + ' <small>' + unit + '</small></div></div>';

/** 调度页与设备页共用紧凑导航，切换设备不需要滚到侧栏末尾。 */
function navigation() {
  const options=Object.entries(DEVICE_META).map(([id, meta])=>'<option value="'+id+'">'+meta.name+'</option>');
  return '<select id="device-jump" aria-label="设备导航"><option value="">设备导航</option>'+options.join('')+'<option value="rectifier">整流汇流舱</option></select>';
}

function logSection(deviceId = null) {
  const filter = deviceId ? '' : '<select id="log-filter" aria-label="筛选调度日志"><option value="all">全部记录</option><option value="alarm">波动告警</option><option value="water">水质变化</option><option value="operation">网箱作业</option><option value="diesel">柴油启停</option><option value="dispatch">储能与恢复</option><option value="shedding">故障切负荷</option><option value="coordination">高峰负荷协调</option><option value="curtailment">限功率弃电</option><option value="tension">紧张度变化</option><option value="scenario">场景切换</option></select>';
  const supplyLink=deviceId?'':'<button class="supply-link" data-inspect="storage" hidden></button>';
  const storage=deviceId==='storage';
  const kind=['storage','diesel','loads'].includes(deviceId)?' control-events':'';
  const genset=deviceId==='diesel'?field('genset-state','span'):'';
  const latest=storage?'<button id="log-latest" title="返回最新储能记录" hidden>↑ 最新</button>':'';
  const expand=deviceId&&!storage?'':'<button id="log-toggle" aria-expanded="false" aria-controls="log-window" title="'+
    (storage?'查看全部储能调节记录">全部 ›':'展开告警与调度历史">历史')+'</button>';
  return '<section class="panel-section events'+kind+'"><div class="section-heading"><h2>' + (deviceId==='storage'?'储能调节记录':deviceId==='diesel'?'机组启停记录':deviceId==='loads'?'负载调度记录':deviceId?'本设备告警历史':'告警与调度记录') + '</h2>' + filter + genset + latest + expand+'</div><div id="log-window" class="event-window"><button id="active-jump" type="button"></button><div id="current-alarm"></div>'+supplyLink+'<div id="dispatch-logs" class="log-list"></div></div></section>';
}

/** 全景视图同时显示供需、储能、能量拓扑与可解释的柴油机决策。 */
function overviewPanels() {
  return {
    left: section('能源运行总览', navigation(), '<div class="metric-grid">' + metric('实际总发电', 'generation', 'kW') + metric('实际总负载', 'load', 'kW') + '</div>' + row('变换损耗', 'grid-loss') + row('可再生能源占比', 'renewable-share') + row('协调后的负载需求', 'requested-load') + row('作业协调 / 故障切除', 'load-actions') + row('未满足负荷', 'unserved'))
      + section('储能余量', '磷酸铁锂', '<div class="battery-data">'+chart('soc', 'chart-small')+'<div>' + row('状态', 'storage-mode') + row('母线侧', 'storage-power') + row('电池侧', 'battery-power')+'</div></div>' + row('储能补缺时长', 'hold') + '<p class="muted">充电为正，放电为负 · 单程效率 95%</p>')
      + section('能源构成趋势', field('history-note','span'), chart('energy', 'chart-tall')),
    right: section('实时能流', '母线端功率 · kW', chart('sankey', 'chart-tall') + row('限功率弃电', 'curtailed') + row('功率平衡误差', 'balance-error'))
      + section('能源保障与备用机组', '<button class="inline-link" id="criteria-toggle" aria-controls="diesel-criteria" aria-expanded="false">停机条件 '+icon('chevron')+'</button>', '<div id="diesel-criteria"></div>')
      + logSection(),
  };
}

/** 各设备环境字段使用统一数据源；非发电设备显示运行边界而不是虚构发电特性。 */
function environmentRows(id,unitId) {
  const definitions = {
    wind: [[unitId?'机位风速':'平均风速', 'wind-speed'], ['切入 / 额定 / 切出', 'wind-limits']],
    pv: [['太阳辐照度', 'irradiance'], ['组件温度', 'cell-temp'], ['环境温度', 'ambient-temp'], ['温度系数', 'temperature-coefficient']],
    wave: [['有效波高', 'wave-height'], ['峰值周期', 'wave-period'], ['组内隔离', 'wave-fault'], ['设计捕获效率', 'capture-efficiency']],
    tidal: [['海流速度', 'tidal-speed'], ['转子直径', 'tidal-diameter'], ['切入速度', 'tidal-cut-in'], ['功率系数', 'tidal-cp']],
    storage: [['储能电量', 'soc'], ['额定电量', 'rated-energy'], ['可用电量', 'available-energy'], ['储能补缺时长', 'hold'], ['允许电量区间', 'soc-limits']],
    diesel: [['一号机状态', 'diesel-one'], ['二号机状态', 'diesel-two'], ['一号本轮运行', 'diesel-one-time'], ['二号本轮运行', 'diesel-two-time']],
    loads: [['原始负荷需求', 'original-load'], ['作业功率协调', 'coordination'], ['故障切负荷', 'shed'], ['未满足负荷', 'unserved']],
  };
  return definitions[id].map(([label, key]) => row(label, key)).join('');
}

function devicePanels(deviceId,unitId) {
  const meta = DEVICE_META[deviceId];
  const storage=deviceId==='storage',controlled=storage||deviceId==='diesel'||deviceId==='loads';
  const legend=controlled?
    '<div class="curve-key measured"><span>均值 '+field('window-average')+'</span>'+(storage?'<span>充电</span><span>放电</span>':'')+'</div>':
    '<div class="curve-key" title="告警还考虑标准差、预测偏差和故障"><span>窗口均值</span><span>外侧超出 ±30% 额定功率</span></div>';
  const stats=controlled?
    section('功率波动','调度采样','<div class="metric-triple"><div>10秒幅差'+field('change10')+'<small>额定占比</small></div><div>60秒标准差'+field('std60')+'<small>额定占比</small></div><div>5分钟偏差'+field('deviation')+'<small>相对均值</small></div></div>'):
    section('波动监测', '实时判据', '<div class="metric-triple"><div>10秒变化率' + field('change10') + '<small>阈值 ＞30%</small></div><div>60秒标准差' + field('std60') + '<small>阈值 ＞15%</small></div><div>5分钟预测偏差' + field('deviation') + '<small>阈值 ＞40%</small></div></div>');
  const comparison=deviceId==='diesel'?'额定上限 / 当前':deviceId==='loads'?'非高峰 / 当前':'理论 / 当前';
  const details=storage?section('双向变换',field('storage-mode'),
    '<div class="storage-path"><div>'+icon('bolt')+'直流母线'+field('storage-power')+'</div>'+
    field('storage-arrow','span')+'<div>'+icon('battery')+'电池侧'+field('battery-power')+'</div></div>'+
    row('储能变换损耗','storage-loss')):
    section(deviceId === 'loads' ? '负荷分级与状态' : '子机状态', deviceId === 'loads' ? '通信不可切除' : unitId?field('group-power'):'', '<div id="unit-details"></div>');
  return {
    left: section(unitId?unitName(unitId)+' · 当前':meta.name, navigation(), '<div class="metric-grid">' + metric('实时功率', 'device-power', 'kW') + metric('额定功率', 'device-rated', 'kW') + '</div><div id="device-status" class="stat-row"></div>' + row(deviceId === 'storage' ? '单程充放电效率' : '等效变换效率', 'device-efficiency') + row(deviceId === 'loads' ? '累计用电量' : deviceId === 'storage' ? '累计充放电吞吐量' : '累计送出电量', 'device-energy') + row('有效运行时间', 'device-runtime') + '')
      + section(storage?'电量与续航':'环境与运行参数', '', environmentRows(deviceId,unitId))
      + details,
    right: section((unitId?unitName(unitId)+' · ':storage?'储能':meta.name)+'功率趋势', field('power-window'), chart('power')+legend)
      + section(deviceId === 'storage' || deviceId === 'diesel' ? '运行边界与工作点' : '特性曲线与工作点', comparison, chart('characteristic'))
      + stats
      + logSection(deviceId),
  };
}

/** 原型照片作为结构对照，不将照片标注解释为已经验证的额定参数或认证。 */
function rectifierPanels(state) {
  const portRows = ['wind', 'pv', 'marine', 'storage'].map((id, index) => '<tr><td>' + ['01 风电', '02 光伏', '03 海洋能', '04 储能'][index] + '</td><td>' + field('port-' + id + '-v', 'span') + '</td><td>' + field('port-' + id + '-a', 'span') + '</td><td>' + field('port-' + id + '-p', 'span') + '</td><td>' + field('port-' + id + '-mode', 'span') + '</td></tr>').join('');
  return {
    left: section('母线运行', '', '<div class="metric-grid">' + metric('直流母线', 'bus-voltage', 'V') + metric('变换效率', 'rectifier-efficiency', '%') + '</div>')
      + section('四端口参数', '直流等效', '<table class="port-table" title="波浪与海流共用端口。储能正充负放。分项独立取整。"><thead><tr><th>端口</th><th>V</th><th>A</th><th>kW</th><th>模式</th></tr></thead><tbody>' + portRows + '</tbody></table>')
      + section('母线电压', '750 ± 15 V', chart('bus'))
      + section('功率平衡核验', 'kW', '<div id="balance-equation" class="balance-equation"></div><div class="balance-check" data-field="balance-check"></div>' + row('限功率弃电', 'curtailed')),
    right: section('装置状态',field('thermal-ambient','span'), row('功率模块温度', 'module-temp') + row('散热底板温度', 'base-temp') + row('光伏 MPPT 效率', 'mppt') + row('保护模块', 'protection') + row('通信心跳延迟', 'heartbeat'))
      + (state==='EXPLODED'?section('部件参数','14 项','<div class="part-info" role="tooltip" id="part-inspector"><strong id="part-name">装置结构</strong><p id="part-description">三路发电输入，储能双向接入。</p><small id="part-telemetry">直流母线 750 V</small></div>'):
        section('汇流过程', '<button id="auto-step" class="inline-link" aria-pressed="true"></button>',
          '<div class="step-controls">' + STEPS.map((step, index) =>
            '<button class="step-button" data-step="' + (index + 1) + '" title="' + step.text + '"><i>0' + (index + 1) + '</i><span>' + step.title + '</span>' + field('step-'+(index+1)) + '</button>').join('') +
          '</div><p id="step-description" class="sr-only"></p>'))
      + section('实物原型', '', '<div class="prototype-grid"><button class="prototype-button" data-photo="device_photo.jpg" aria-label="放大装置外观原型"><img src="./assets/device_photo.jpg" alt="整流与储能装置外观"><span>实物外观 ↗</span></button><button class="prototype-button" data-photo="device_exploded.jpg" aria-label="放大装置爆炸图原型"><img src="./assets/device_exploded.jpg" alt="整流与储能装置部件爆炸图"><span>原型爆炸图 ↗</span></button></div>')
,
  };
}

/** 公开面板接口。顶栏、场景、相机事件由main统一绑定，本模块仅负责面板内部交互。 */
export function createPanels({ onSelect, onBack, onStep, onAutoStep, schools } = {}) {
  const left = document.querySelector('#left-panel');
  const right = document.querySelector('#right-panel');
  const dialog = document.querySelector('#photo-dialog');
  const abort = new AbortController();
  let view = null, charts = null, fields = new Map(), last = null, lastRender = -Infinity;
  let logEntries=[];
  let processStep = 1, automatic = true, logFilter = 'all', logKey = '';

  function put(key, value) { (fields.get(key) || []).forEach(element => { element.textContent = value; }); }

  // 状态在暂停切换工况时也会改变，以当前端口值解释柜内线路。
  function explainStep(){
    const el=right.querySelector('#step-description');
    if(!el)return;
    const frame=last?.frame;
    let text=STEPS[processStep-1].text;
    if(frame){
      const pv=frame.devices.find(d=>d.id==='pv');
      if(processStep===2&&pv.powerKw<=.01){
        const offline=pv.fault?'光伏支路已隔离':frame.environment.irradiance<=0?'夜间光伏待机':'光伏待机';
        text=offline+'，跟踪暂停。'+(frame.storage.mode==='discharging'?'储能放电，经双向变换通道补入母线。':'有出力的支路经功率变换接入母线。');
      }
      if(processStep===4){
        const status={charging:'绿色箭头指向电池，余电用于充电。',discharging:'琥珀色箭头指回母线，储能放电补缺。',idle:'储能待机，双向通道无功率传输。'};
        text=status[frame.storage.mode]+(frame.bus.totalLoadKw>.01?'白线通向负载。':'负载暂未获供电。')+
          (frame.diesel.unit1.running?'柴油已并入。':'柴油按需启机。');
      }
    }
    if(el.textContent!==text)el.textContent=text;
    const button=right.querySelector('[data-step="'+processStep+'"]');
    if(button)button.title=text;
  }

  /** 步骤文字与3D选择共用同一编号，自动播放的计时仍由main负责。 */
  function setStep(step) {
    processStep = step;
    right.querySelectorAll('[data-step]').forEach(button => {
      const active = Number(button.dataset.step) === step;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
      if(active)button.setAttribute('aria-describedby','step-description');
      else button.removeAttribute('aria-describedby');
    });
    explainStep();
    const button = right.querySelector('#auto-step');
    if (button) { button.innerHTML = automatic ? icon('pause')+'暂停轮播' : icon('repeat')+'自动轮播'; button.setAttribute('aria-pressed', String(automatic)); }
  }

  /** 只监听侧栏中的按钮，销毁模块时通过AbortController统一解绑。 */
  function click(event) {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.select) onSelect?.(button.dataset.select);
    else if(button.id==='active-jump'){
      const filter=right.querySelector('#log-filter');
      filter.value='all';filter.dispatchEvent(new Event('change',{bubbles:true}));
      right.querySelector('#current-alarm button')?.focus({preventScroll:true});
    }
    else if(button.id==='log-latest'){
      right.querySelector('#log-window').scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
      right.querySelector('#log-toggle').focus({preventScroll:true});
    }
    else if(button.id==='log-toggle'){
      const expanded=right.classList.toggle('events-expanded');
      const storage=view.state==='DEVICE'&&view.deviceId==='storage';
      button.textContent=expanded?'‹ 摘要':storage?'全部 ›':'历史';
      button.title=expanded?'返回摘要':storage?'查看全部储能调节记录':'展开告警与调度历史';
      button.setAttribute('aria-expanded',String(expanded));
      right.scrollTop=0;
      right.querySelector('#log-window').scrollTop=0;
    }
    else if (button.dataset.step) {
      automatic = false; onAutoStep?.(false); setStep(Number(button.dataset.step)); onStep?.(processStep);
    } else if (button.id === 'auto-step') {
      automatic = !automatic; onAutoStep?.(automatic); setStep(processStep);
    } else if (button.dataset.photo) {
      const image = dialog.querySelector('img');
      image.src = './assets/' + button.dataset.photo;
      image.alt = button.querySelector('img').alt + '放大对照';
      dialog.showModal();
    } else if (button.dataset.back) onBack?.();
  }
  left.addEventListener('click', click, { signal: abort.signal });
  left.addEventListener('change',event=>{
    if(event.target.id==='device-jump'&&event.target.value)onSelect?.(event.target.value);
  },{signal:abort.signal});
  right.addEventListener('click', click, { signal: abort.signal });
  right.addEventListener('change', event => {
    if (event.target.id !== 'log-filter') return;
    logFilter = event.target.value; logKey = '';
    right.querySelector('#log-window').classList.toggle('filtered',logFilter!=='all');
    if(!right.classList.contains('events-expanded'))right.querySelector('#log-toggle').click();
    right.querySelector('.event-window').scrollTop=0;
    if (last) update(last.frame, last.history, last.hourly, true);
  }, { signal: abort.signal });
  // 浏览旧日志时固定这一屏的记录。回到顶部后再读最新的五十条，当前告警始终更新。
  right.addEventListener('scroll',event=>{
    if(event.target.id!=='log-window')return;
    const latest=right.querySelector('#log-latest');
    if(latest)latest.hidden=event.target.scrollTop<=0;
    if(event.target.scrollTop<=0&&last&&logEntries.at(-1)?.id!==events(last.frame).at(-1)?.id)
      update(last.frame,last.history,last.hourly,true);
  },{capture:true,signal:abort.signal});
  dialog.querySelector('.dialog-close').addEventListener('click', () => dialog.close(), { signal: abort.signal });
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); }, { signal: abort.signal });

  /** 替换左右内容前释放图表；同一状态重复通知不会重建DOM。 */
  function setView(next) {
    if (view?.state === next.state && view?.deviceId === next.deviceId && view?.unitId===next.unitId) { view.pen = next.pen || 0; return; }
    view = { ...next }; charts?.dispose();
    const content = view.state === 'OVERVIEW' ? dashboard() : view.state === 'GRID' ? overviewPanels()
      : ['FARM','DIVE'].includes(view.state) ? penPanels(view.state === 'DIVE')
      : view.state === 'DEVICE' ? devicePanels(view.deviceId,view.unitId) : rectifierPanels(view.state);
    right.classList.remove('events-expanded');
    left.innerHTML = content.left; right.innerHTML = content.right; left.scrollTop = 0; right.scrollTop = 0;
    for (const heading of document.querySelectorAll('.section-heading h2')) {
      if (!heading.querySelector('svg')) heading.insertAdjacentHTML('afterbegin',icon(/电|端口|装置|汇流/.test(heading.textContent)?'bolt':'pulse'));
    }
    fields = new Map();
    for (const element of [...left.querySelectorAll('[data-field]'), ...right.querySelectorAll('[data-field]')]) {
      if (!fields.has(element.dataset.field)) fields.set(element.dataset.field, []);
      fields.get(element.dataset.field).push(element);
    }
    const criteria=right.querySelector('#criteria-toggle');
    if(criteria)criteria.onclick=()=>{
      const open=right.querySelector('#diesel-criteria').classList.toggle('show-stop');
      criteria.setAttribute('aria-expanded',String(open));
    };
    logKey = ''; logEntries=[];logFilter = 'all'; charts = createCharts(view); setStep(processStep);
    if (last) update(last.frame, last.history, last.hourly, true);
  }

  function events(frame) {
    // 兼容浏览器仍缓存早期数据模块时只有全站日志的帧。
    return view.state==='DEVICE'&&view.deviceId==='storage'&&frame.ems.storageLogs?frame.ems.storageLogs:frame.ems.logs;
  }

  /** 数值与图表至多每250毫秒更新一次，不在每个渲染帧执行ECharts布局。 */
  function update(frame, history = [], hourly = [], force = false) {
    last = { frame, history, hourly };
    const now = performance.now();
    if (!frame || !view || (!force && now - lastRender < 250)) return;
    lastRender = now;
    const scroller=right.querySelector('#log-window');
    const reading=scroller?.scrollTop>0&&logKey&&right.classList.contains('events-expanded');
    const listTop=reading?right.querySelector('#dispatch-logs').getBoundingClientRect().top:0;
    const { storage, bus, environment: e, diesel } = frame;
    const devices = Object.fromEntries(frame.devices.map(device => [device.id, device]));
    const clockSec = frame.clockTimeSec ?? frame.simTimeSec;
    const day=Math.floor(clockSec/86400)+1;
    const paused=document.body.classList.contains('paused');
    document.querySelector('.clock-block small').textContent=paused?(day>1?'暂停 D'+day:'仿真暂停'):day>1?'仿真 D'+day:'仿真推演';
    const clock=document.querySelector('#clock');
    clock.textContent=new Date(clockSec*1000).toISOString().slice(11,19);
    clock.dataset.day=day>1?'D'+day:'';
    clock.title='仿真第 '+day+' 天'+(paused?' · 暂停':'');
    const water=view.state==='DIVE'||view.state==='FARM',pen=frame.pens[view.pen||0];
    const oxygen=document.body.dataset.job==='oxygen';
    document.querySelector('#weather-summary').textContent=water?
      pen.id+' · 水温 '+number(pen.temp)+' ℃ · '+(oxygen?'盐度 '+number(pen.salinity)+' PSU':'溶氧 '+oxygenReading(pen.oxygen)+' mg/L')+' · 流速 '+number(pen.current,2)+' m/s':
      '风速 '+number(e.windSpeed)+' m/s · 浪高 '+number(e.waveHeight)+' m · 流速 '+number(e.tidalVelocity)+' m/s';
    if(document.body.dataset.storage!==storage.mode)document.body.dataset.storage=storage.mode;
    // 顶栏按受影响的设备组和网箱计数，不将同一台故障浮子与其所属设备重复相加。
    const tension=document.querySelector('#tension'),level=frame.ems.tensionLevel;
    const alarms=frame.devices.filter(d=>d.alarm),low=frame.pens.filter(p=>p.oxygen<CONFIG.farm.oxygenTarget);
    const count=alarms.length+low.length,active=alarms.some(d=>!d.recovering&&!resourceIdle(d,e));
    const waiting=alarms.some(d=>!d.recovering&&resourceIdle(d,e));
    const supply='供电'+LEVEL_NAMES[level],severe=['HIGH','CRITICAL'].includes(level);
    // 窄屏没有常驻供电栏。供电紧张时保留储能入口，独立于故障设备计数。
    for(const link of document.querySelectorAll('.supply-link')){
      link.hidden=!severe;
      if(severe){
        const mode=storage.mode==='discharging'?'放电':storage.mode==='charging'?'充电':'待机';
        if(!link.firstChild)link.innerHTML='<span></span><strong></strong>';
        link.firstChild.textContent=supply+' · 储能'+mode;
        link.lastChild.textContent=signed(storage.powerKw)+' kW';
      }
    }
    // 隔离优先。其余项目可能包含低氧与恢复观察，不能全部计为出力波动。
    const fault=alarms.filter(d=>d.fault).length,others=count-fault;
    const kind=low.length?'告警':'波动';
    const event=fault?fault+' 项隔离'+(others?' · 另 '+others+' 项':''):
      active||low.length||waiting?count+' 项'+kind:'恢复观察';
    tension.dataset.level=level==='CRITICAL'||fault?'CRITICAL':severe?level:count?'HIGH':level;
    const jump=right.querySelector('#active-jump');
    if(jump)jump.dataset.level=tension.dataset.level;
    tension.dataset.caption=fault?'隔离 '+fault:count?(active||low.length||waiting?kind+' '+count:'观察'):LEVEL_NAMES[level];
    const message=level==='MEDIUM'&&storage.powerKw<-.01?'关注 · 储能放电':supply;
    tension.dataset.compact=count?tension.dataset.caption+' · '+supply:message;
    tension.setAttribute('aria-label','查看全站告警和能源调度，'+(count?event+'，':'')+supply);
    const summary=fault&&others?fault+' 隔离 +'+others:event;
    tension.textContent='● '+(count?summary+' · '+supply:message);
    tension.title=[...alarms.map(d=>d.name+' '+(d.fault?'隔离':d.recovering?'恢复观察':'波动')),...low.map(p=>p.id+' 低氧'),supply].join(' · ');
    // 变换两端保留相同的精度，便于对照小功率时的损耗。其余视图沿用总表精度。
    const storageDigits=view.state==='DEVICE'&&view.deviceId==='storage'?2:1;
    const common = {
      generation: number(bus.totalGenerationKw), load: number(bus.totalLoadKw),
      'grid-loss': number(bus.conversionLossKw)+' kW',
      'renewable-share': number(bus.totalGenerationKw > 0 ? bus.renewableKw / bus.totalGenerationKw * 100 : 0) + '%',
      'requested-load': number(bus.requestedLoadKw) + ' kW',
      'original-load': number(frame.loads.reduce((sum, load) => sum + load.originalRequestedKw, 0)) + ' kW',
      'load-actions': number(bus.coordinationKw || 0) + ' / ' + number(bus.shedKw) + ' kW',
      coordination: number(bus.coordinationKw || 0) + ' kW', shed: number(bus.shedKw) + ' kW',
      unserved: number(bus.unservedKw) + ' kW',
      'storage-mode': storage.powerKw > 0.01 ? '充电中' : storage.powerKw < -0.01 ? '放电中' : '待机',
      'storage-power': signed(storage.powerKw,storageDigits)+' kW','battery-power': signed(storage.batteryPowerKw,storageDigits) + ' kW',
      hold: reserveTime(storage.holdHours),
      soc: chargeReading(storage.soc), 'available-energy': usableEnergy(storage.availableKwh),
      'soc-limits': CONFIG.storage.minSoc * 100 + '% — ' + CONFIG.storage.maxSoc * 100 + '%',
      curtailed: number(bus.curtailedKw) + ' kW', 'balance-error': number(bus.balanceErrorPct, 4) + '%',
      'history-note': hourly.length<3?'秒级采样':hourly.length>=1440?'近 24 小时':'近 '+(hourly.length-1)+' 分钟',
    };
    Object.entries(common).forEach(([key, value]) => put(key, value));
    // 各页沿用整流舱的电压色带。达到偏差范围的一半后加强读数，越界才标红。
    const voltage=left.querySelector('[data-field="bus-voltage"],[data-field="v-bus"]');
    if(voltage){
      const deviation=Math.abs(bus.voltageV-CONFIG.bus.voltageV),limit=CONFIG.bus.maxVoltageDeviationV;
      voltage.classList.toggle('isolated',deviation>limit);
      voltage.classList.toggle('watch-voltage',deviation>limit/2&&deviation<=limit);
      voltage.title=CONFIG.bus.voltageV+' ± '+limit+' V';
    }
    if (['OVERVIEW','FARM','DIVE'].includes(view.state)) {
      updateFarm(frame,history,view,put,schools[view.pen||0]);
    } else if (view.state === 'GRID') {
      const criteria=right.querySelector('#diesel-criteria'),toggle=right.querySelector('#criteria-toggle');
      toggle.hidden=diesel.unit1.running||diesel.unit2.running;
      criteria.innerHTML=renderDiesel(frame);
    } else if (view.state === 'DEVICE') {
      // 跳时前的曲线属于上一工况，不能与重启的秒级采样拼在同一窗口。
      const gap=history.findLastIndex((sample,i)=>i>0&&sample.clockTimeSec-history[i-1].clockTimeSec>1);
      if(gap>0)history=history.slice(gap);
      const controlled=['storage','diesel','loads'].includes(view.deviceId);
      const group=devices[view.deviceId];
      const unit=group.units.find(u=>u.id===view.unitId);
      const device=unit?{...group,...unit}:group;
      put('group-power','整组 '+number(group.powerKw)+' kW');
      const seconds=history.length-1;
      put('power-window',seconds<1?'开始采样':seconds>=599?'近 10 分钟':seconds>=120?'近 '+number(seconds/60)+' 分钟':'近 '+seconds+' 秒');
      const running=Number(diesel.unit1.running)+Number(diesel.unit2.running);
      put('genset-state',running?running+' 台在运':'全部待机');
      if(controlled){
        const avg=history.reduce((n,r)=>n+r.power[device.id],0)/Math.max(1,history.length);
        put('window-average',(view.deviceId==='storage'?signed(avg,2):number(avg))+' kW');
      }
      Object.entries({
        'device-power': view.deviceId==='storage'?signed(device.powerKw,storageDigits):number(device.powerKw,unit?2:1), 'device-rated': number(device.ratedKw), 'device-efficiency': !controlled&&device.powerKw===0?'—':number(device.efficiency * 100) + '%',
        'device-energy': number(device.energyKwh, 2) + ' kWh', 'device-runtime': device.runTimeSec<60?device.runTimeSec+' 秒':device.runTimeSec<3600?number(device.runTimeSec/60)+' 分钟':number(device.runTimeSec/3600,2)+' 小时',
        'wind-speed': number(unit&&view.deviceId==='wind'?windAt(e.windSpeed,group.units.indexOf(unit)):e.windSpeed) + ' m/s', 'wind-limits': CONFIG.wind.cutIn + ' / ' + CONFIG.wind.ratedSpeed + ' / ' + CONFIG.wind.cutOut + ' m/s',
        irradiance: number(e.irradiance, 0) + ' W/m²', 'cell-temp': number(e.cellTemp) + ' ℃', 'ambient-temp': number(e.ambientTemp) + ' ℃',
        'temperature-coefficient': number(CONFIG.pv.temperatureCoefficient * 100) + '%/℃',
        'wave-height': number(e.waveHeight, 2) + ' m', 'wave-period': number(e.wavePeriod) + ' 秒',
        'wave-fault': devices.wave.units.filter(unit => unit.fault).map(unit => unitName(unit.id)).join('、') || '无',
        'capture-efficiency': CONFIG.wave.captureEfficiency * 100 + '%',
        'tidal-speed': number(e.tidalVelocity, 2) + ' m/s', 'tidal-diameter': CONFIG.tidal.diameterM + ' m', 'tidal-cut-in': CONFIG.tidal.cutIn + ' m/s', 'tidal-cp': CONFIG.tidal.powerCoefficient,
        'diesel-one': diesel.unit1.running ? number(diesel.unit1.powerKw) + ' kW · 供电中' : '备用待机',
        'diesel-two': diesel.unit2.running ? number(diesel.unit2.powerKw) + ' kW · 供电中' : '备用待机',
        'diesel-one-time': number(diesel.unit1.runTimeSec, 0) + ' 秒', 'diesel-two-time': number(diesel.unit2.runTimeSec, 0) + ' 秒',
        change10: number(device.metrics.change10Pct) + '%', std60: number(device.metrics.std60Pct) + '%', deviation: number(device.metrics.deviationPct) + '%',
      }).forEach(([key, value]) => put(key, value));
      const score=device.metrics;
      if(controlled){
        for(const [key,v] of [['change10',score.change10Pct],['std60',score.std60Pct],['deviation',score.deviationPct]]){
          put(key,history.length<2?'—':number(v,v>0&&v<.1?2:1)+'%');
        }
      }else for(const [name,limit] of [['change10',score.change10Pct>100*CONFIG.ems.changeThreshold],
        ['std60',score.std60Pct>100*CONFIG.ems.stdThreshold],['deviation',score.deviationPct>100*CONFIG.ems.predictionThreshold]]){
        right.querySelector('[data-field="'+name+'"]').parentElement.classList.toggle('over-limit',limit);
      }
      const idle=resourceIdle(group,e);
      const stop=cutout(group,e,view.unitId);
      const reading=left.querySelector('[data-field="device-power"]');
      reading.classList.toggle('isolated',!!device.fault);
      reading.classList.toggle('cutout',!!stop&&device.powerKw===0);
      const state=device.fault?'故障隔离':stop?stop:device.recovering?'恢复观察':device.alarm?'出力波动':idle?'资源不足 · 待机':view.deviceId==='diesel'&&!frame.diesel.unit1.running?'备用待机':'运行正常';
      const level=device.fault?'CRITICAL':device.alarm||stop?'MEDIUM':'NORMAL';
      left.querySelector('#device-status').innerHTML='<span>设备状态</span><span class="status-badge" data-level="'+level+'">'+state+'</span>';
      const unitDetails=left.querySelector('#unit-details');
      if(['wave','tidal','wind'].includes(view.deviceId)){
        if(!unitDetails.childElementCount)unitDetails.innerHTML=group.units.map(u=>
          '<button class="unit-row" data-inspect="'+u.id+'" aria-pressed="'+(u.id===view.unitId)+'"><span>'+unitName(u.id)+'</span><span></span><strong></strong>'+icon('chevron')+'</button>').join('');
        group.units.forEach((u,i)=>{
          const button=unitDetails.children[i];
          button.disabled=u.id===view.unitId;
          const cut=cutout(group,e,u.id);
          button.dataset.state=u.fault?'fault':cut?'cutout':u.alarm?'alert':'normal';
          button.children[1].textContent=u.fault?'故障隔离':cut?cut:u.recovering?'恢复观察':u.alarm?'波动':u.powerKw>.01?'供电中':'待机';
          button.children[2].textContent=number(u.powerKw,2)+' kW';
        });
      }else if(view.deviceId==='storage'){
        const loss=Math.abs(storage.batteryPowerKw-storage.powerKw);
        put('storage-arrow',storage.mode==='discharging'?'⟵':storage.mode==='charging'?'⟶':'—');
        // 两端分别舍入后直接相减，可能与真实损耗存在末位差异。悬停可查看四位小数。
        put('storage-loss',loss>0?'≈ '+number(loss,loss<.005?3:2)+' kW':'0.00 kW');
        left.querySelector('[data-field="storage-loss"]').parentElement.title='母线侧 '+number(storage.powerKw,4)+' kW，电池侧 '+number(storage.batteryPowerKw,4)+' kW，损耗 '+number(loss,4)+' kW';
        put('rated-energy',CONFIG.storage.capacityKwh+' kWh');
      }else unitDetails.innerHTML = view.deviceId === 'loads'
        ? frame.loads.map(load => '<div class="stat-row"><span>' + escapeHtml(load.name) + '<br><small>' + (load.sheddable ? '切除优先级 ' + load.priority : '不可主动切除') + '</small></span><strong>' + number(load.powerKw) + ' kW<br><small>' + (load.unservedKw > 0 ? '未满足 ' + number(load.unservedKw) + ' kW' : load.shed ? '已切除' : load.coordinatedKw > 0 ? '作业协调 −' + number(load.coordinatedKw) + ' kW' : '正常供电') + '</small></strong></div>').join('')
        : device.units.map((unit, index) => '<div class="stat-row"><span>' + (index + 1) + '号单元</span><strong>' + number(unit.powerKw) + ' kW · ' + (unit.fault ? '故障' : unit.alarm ? '告警' : '正常') + '</strong></div>').join('');
    } else {
      const r = frame.rectifier;
      explainStep();
      // 温升按面板上可见的两项温度相减；悬停仍提供原始温差。
      const thermal=temp=>number(temp)+' ℃　+'+number(Number(number(temp))-Number(number(e.ambientTemp)))+' ℃';
      Object.entries({
        'step-1':number(bus.renewableKw)+' kW','step-2':number(r.efficiency*100)+'%',
        'step-3':number(bus.voltageV)+' V',
        'step-4':(storage.mode==='charging'?'充电 ':storage.mode==='discharging'?'放电 ':'待机 ')+signed(storage.powerKw)+' kW',
        'bus-voltage': number(bus.voltageV), 'rectifier-efficiency': number(r.efficiency * 100),
        'thermal-ambient':'环境 '+number(e.ambientTemp)+' ℃　温升',
        'module-temp': thermal(r.temperatureC),
        'base-temp': thermal(r.baseTemperatureC),
        mppt: devices.pv.fault?'支路隔离':devices.pv.powerKw<=.01?'待机':number(r.mpptEfficiency * 100) + '%', protection: r.protectionClosed ? '正常闭合' : '故障支路隔离', heartbeat: number(r.heartbeatMs, 0) + ' ms',
        'balance-check': '原值平衡误差 ' + number(bus.balanceErrorPct, 4) + '%' + (bus.balanceErrorPct < 1 ? '' : ' · 异常'),
      }).forEach(([key, value]) => put(key, value));
      for(const [name,temp] of [['module-temp',r.temperatureC],['base-temp',r.baseTemperatureC]]){
        right.querySelector('[data-field="'+name+'"]').title='相对环境温升 '+number(temp-e.ambientTemp,2)+' ℃';
      }
      for (const [id, power] of [['wind', devices.wind.powerKw], ['pv', devices.pv.powerKw], ['marine', devices.wave.powerKw + devices.tidal.powerKw], ['storage', storage.powerKw]]) {
        put('port-' + id + '-v', number(bus.voltageV, 1)); const format=id==='storage'?signed:number;
        put('port-' + id + '-a', format(bus.voltageV>0?power * 1000 / bus.voltageV:0)); put('port-' + id + '-p', format(power));
        put('port-' + id + '-mode', id === 'storage' ? power > 0.01 ? '充电' : power < -0.01 ? '放电' : '待机' : power > 0.01 ? '汇入' : '待机');
      }
      // 放电为输入，充电为输出。保留原始功率做误差核验，显示值舍入后不强行补齐差额。
      const out=storage.powerKw<0,kw=id=>number(devices[id].powerKw);
      const supply=bus.totalGenerationKw+Math.max(0,-storage.powerKw);
      const demand=bus.totalLoadKw+Math.max(0,storage.powerKw)+bus.conversionLossKw;
      const name=out?'放电':'充电';
      const sourceValues=['wind','pv','wave','tidal','diesel'].map(id=>devices[id].powerKw);
      const sinkValues=[bus.totalLoadKw,bus.conversionLossKw];
      (out?sourceValues:sinkValues).push(Math.abs(storage.powerKw));
      const sum=values=>values.reduce((n,v)=>n+Math.round(Number(number(v))*10),0);
      const from=sum(sourceValues)/10,to=sum(sinkValues)/10;
      left.querySelector('#balance-equation').title='分项保留一位小数。未取整的总供给与总消纳分别为 '+number(supply,4)+'、'+number(demand,4)+' kW';
      left.querySelector('#balance-equation').innerHTML=
        '<div>风 '+kw('wind')+'　光 '+kw('pv')+'　浪 '+kw('wave')+'</div>'+
        '<div>流 '+kw('tidal')+'　柴 '+kw('diesel')+'　<span class="storage-value">'+name+' '+number(Math.abs(storage.powerKw))+'</span></div>'+
        '<div>负载 '+number(bus.totalLoadKw)+'　损耗 '+number(bus.conversionLossKw)+'</div>'+
        '<div class="balance-caption">'+(out?'发电 ＋ 放电 ＝ 负载 ＋ 损耗':'发电 ＝ 负载 ＋ 充电 ＋ 损耗')+'</div>'+
        '<strong>分项合计 '+number(from)+(from===to?' = ':' ≈ ')+number(to)+' kW</strong>';
    }
    const alarm = right.querySelector('#current-alarm');
    if(alarm){
      if(updateAlarms(alarm,frame,view.state==='DEVICE'?view.deviceId:null,view.unitId,right.querySelector('#log-toggle'))){
        const section=right.querySelector('.events .section-heading h2');
        const count=alarm.querySelectorAll('.alarm-banner').length;
        if(section&&view.state==='GRID'){
          section.dataset.count=count>1?String(count):'';
          right.querySelector('#active-jump').textContent=count?'当前告警 '+count+' 项':'';
        }
      }
    }
    if(reading){
      const latest=right.querySelector('#log-latest');
      if(latest){
        const pending=events(frame).at(-1)?.id!==logEntries.at(-1)?.id;
        const label=pending?'↑ 新记录':'↑ 最新';
        if(latest.textContent!==label){
          latest.textContent=label;
          latest.title=pending?'查看新到的储能记录':'返回最新储能记录';
        }
      }
      // 实时告警数量变化仍会改变列表起始高度，按历史区原位置补偿。
      const delta=right.querySelector('#dispatch-logs').getBoundingClientRect().top-listTop;
      if(Math.abs(delta)>.5)scroller.scrollTop+=delta;
    }else if(right.querySelector('#dispatch-logs'))showLogs(events(frame));
    charts.update(frame, history, hourly);
  }

  function showLogs(entries){
    const key=[entries.at(-1)?.id,entries.length,logFilter,view.deviceId,view.unitId].join(':');
    if(key===logKey)return;
    logKey=key;logEntries=entries;
    const logs=right.querySelector('#dispatch-logs');
    const type=view.state==='DEVICE'?(['storage','diesel','loads'].includes(view.deviceId)?'all':'alarm'):logFilter;
    const expanded=new Set(Array.from(logs.querySelectorAll('details[open]'),d=>d.dataset.group));
    const focus=logs.contains(document.activeElement)&&document.activeElement.closest('[data-log-id]')?.dataset.logId;
    logs.innerHTML=renderLogs(entries,{type,deviceId:view.state==='DEVICE'?view.unitId||view.deviceId:null});
    for(const d of logs.querySelectorAll('details'))d.open=expanded.has(d.dataset.group);
    if(focus){
      const row=Array.from(logs.querySelectorAll('[data-log-id]')).find(e=>e.dataset.logId===focus);
      (row?.closest('details:not([open])')?.querySelector('summary')||row?.querySelector('button')||row)?.focus({preventScroll:true});
    }
  }

  setView({ state: 'OVERVIEW', deviceId: null, pen: 0 });
  return { setView, update, setStep, showLogs, get logs(){return logEntries;}, dispose() { abort.abort(); charts?.dispose(); } };
}
