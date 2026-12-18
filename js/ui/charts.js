/** 本地图表：四态切换时销毁旧实例，所有曲线只使用统一仿真帧与真实推进的历史。 */
import { unitName, number, chargeReading } from './alerts.js';
import { CONFIG, COLORS, DEVICE_META } from '../config.js';
import { windPower, pvPower, wavePower, tidalPower, platformLoads } from '../sim/devices.js';

const sourceIds = ['wind', 'pv', 'wave', 'tidal', 'diesel'];
const textColor = '#8eacbc';
const discharge='#ffd080',charge='#57e8c5';
const storageColor=kw=>kw<-.01?discharge:kw>.01?charge:'#b7cbd6';
const gridColor = '#264353';

/** 通用坐标图，单位写在坐标轴上，关闭数据过渡避免高倍速累积动画。 */
function coordinateOption(xName, yName = 'kW') {
  return {
    animation: false,
    textStyle: { fontFamily: 'Microsoft YaHei', color: textColor, fontSize: 10 },
    grid: { left: 39, right: 16, top: 28, bottom: 28 },
    tooltip: { trigger: 'axis', confine: true, backgroundColor: '#071c2ef5', borderColor: '#315d6e', textStyle: { color: '#d5e7ef', fontSize: 11 }, valueFormatter: value => number(value) },
    xAxis: { type: 'value', name: xName, nameLocation: 'middle', nameGap: 21, nameTextStyle: { fontSize: 9 }, axisLine: { lineStyle: { color: gridColor } }, axisLabel: { color: textColor, fontSize: 9 }, splitLine: { show: false } },
    yAxis: { type: 'value', name: yName, nameTextStyle: { color: textColor, fontSize: 9 }, axisLabel: { color: textColor, fontSize: 9 }, splitLine: { lineStyle: { color: gridColor, opacity: 0.35 } } },
  };
}

// 仅设备曲线和调度页需要复杂图表，避免阻塞首屏三维场景。
let library;
export function prepareCharts(){
  return library??=import('../../vendor/echarts/echarts.esm.min.js').catch(error=>{
    // 网络中断时保留物理仿真与数值读数，避免次级图表使整页不可操作。
    console.error('图表模块加载失败',error);
    return null;
  });
}

/** 总览和调度共用原生电量环，圆周归一为 100，剩余弧段只表示刻度。 */
function chargeGauge(el){
  el.setAttribute('role','img');
  el.innerHTML='<svg viewBox="0 0 100 100" fill="none" stroke-width="7.5" aria-hidden="true">'+
    '<circle cx="50" cy="50" r="40.25" stroke="#173c48"/>'+
    '<circle cx="50" cy="50" r="40.25" pathLength="100" transform="rotate(-90 50 50)"/></svg><b></b><small>SOC</small>';
  const arc=el.querySelector('circle:last-child'),value=el.querySelector('b');
  return fraction=>{
    const soc=fraction*100,label=chargeReading(fraction);
    arc.setAttribute('stroke',soc<20?COLORS.alarm:'#47e6bd');
    arc.setAttribute('stroke-dasharray',soc+' 100');
    if(value.textContent!==label){
      value.textContent=label;
      el.setAttribute('aria-label','储能荷电状态 '+label);
    }
  };
}

/** 分钟级能源构成，横轴表示连续推演小时，场景切时不会令曲线回退。 */
function energyOption(history, minutes) {
  // 开机不足两分钟时，取同一数据源的秒级窗口，避免五种功率只落在一个时刻。
  const dense=minutes.length<3;
  const hourly=dense?history:minutes;
  // 秒级时钟只提供类别键，堆叠仅发生在纵轴功率；所有能源在同一分钟起止。
  const option=coordinateOption(dense?'推演时长 / 秒':'推演时长 / 时:分');
  const names={wind:'风电',pv:'光伏',wave:'波浪',tidal:'海流',diesel:'柴油'};
  const times=hourly.map(sample=>{
    const delta=sample.simTimeSec-CONFIG.clock.initialHour*3600;
    if(dense)return String(delta);
    const m=Math.floor(delta/60);
    return Math.floor(m/60)+':'+String(m%60).padStart(2,'0');
  });
  Object.assign(option.xAxis,{type:'category',boundaryGap:false,data:times});
  // 均分为四段并保留末端，不额外强制显示离末点过近的整分刻度。
  const ticks=new Set(Array.from({length:5},(_,i)=>Math.round((times.length-1)*i/4)));
  Object.assign(option.xAxis.axisLabel,{interval:index=>ticks.has(index),hideOverlap:true});
  option.legend={top:0,itemWidth:7,itemHeight:5,itemGap:5,textStyle:{color:textColor,fontSize:10},data:[...Object.values(names),'负载']};
  option.grid.top=42;option.grid.right=24;option.grid.bottom=33;
  option.series=sourceIds.map(id=>({
    name:names[id],type:'line',stack:'发电',showSymbol:hourly.length===1,symbolSize:4,
    lineStyle:{ width:1.1,color:COLORS[id] },itemStyle:{color:COLORS[id]},areaStyle:{color:COLORS[id],opacity:.33},
    data:hourly.map(sample=>sample[id]),
  }));
  option.series.push({name:'负载',type:'line',showSymbol:hourly.length===1,symbolSize:4,lineStyle:{color:COLORS.loads,width:1.5,type:'dashed'},itemStyle:{color:COLORS.loads},data:hourly.map(sample=>sample.load)});
  return option;
}

/** 储能充放电在同一时刻只出现在母线的一侧，避免桑基图形成循环。 */
function sankeyOption(frame) {
  const nodes = [{ name: '直流母线', label:{formatter:'母线',position:'inside',backgroundColor:'#102d40',padding:[2,4],borderRadius:2}, itemStyle: { color: '#a8d6e0' } }];
  const links = [];
  const add = (name, value, color, incoming) => {
    if (value <= 0.001) return;
    // 数值直接标在支路旁，仍按实功率绘制流宽，不能放大小支路来凑显眼程度。
    const battery=name.startsWith('储能');
    const label={formatter:name+' '+number(value),color:battery?color:'#d8e8ef'};
    nodes.push({name,label,itemStyle:{color}});
    links.push({ source: incoming ? name : '直流母线', target: incoming ? '直流母线' : name, value });
  };
  sourceIds.forEach(id => {
    const device = frame.devices.find(item => item.id === id);
    add({ wind: '风电', pv: '光伏', wave: '波浪', tidal: '海流', diesel: '柴油' }[id], device.powerKw, COLORS[id], true);
  });
  if (frame.storage.powerKw < 0) add('储能放电', -frame.storage.powerKw, '#ffb356', true);
  else add('储能充电', frame.storage.powerKw, COLORS.storage, false);
  frame.loads.forEach(load => add(load.name.replace('系统', '').replace('机器人', '').replace('与卫星通信', '通信').replace('平台与航标', ''), load.powerKw, COLORS.loads, false));
  add('变换损耗', frame.bus.conversionLossKw, '#67849b', false);
  return {
    animation: false,
    tooltip: { trigger: 'item', confine: true, formatter: item => (item.dataType === 'edge' ? item.data.source + ' → ' + item.data.target : item.name) + '：' + number(item.value) + ' kW' },
    series: [{ type: 'sankey', left: 4, right: 90, top: 7, bottom: 7, nodeWidth: 8, nodeGap: innerHeight<795?13:16, labelLayout:{moveOverlap:"shiftY"}, layoutIterations: 12, data: nodes, links, draggable: false, emphasis: { focus: 'adjacency' }, label: { color: '#d8e8ef', fontSize: innerWidth<1480?10:11 }, lineStyle: { color: 'source', opacity: 0.34, curveness: 0.5 }, itemStyle: { borderWidth: 0 } }],
  };
}

/** 启动后先用秒标尺展示真实采样，随后按分钟展开到完整的十分钟。 */
function historyAxis(frame,history,unit) {
  const end=frame.simTimeSec,age=end-(history[0]?.simTimeSec??end);
  const scale=age>=120?60:1;
  const span=scale===60?Math.ceil(age/60):[5,10,15,20,30,45,60,90,120].find(v=>v>=age);
  const option=coordinateOption('距当前 / '+(scale===60?'分钟':'秒'),unit);
  Object.assign(option.xAxis,{min:-span,max:0,minInterval:1,splitNumber:5});
  // 坐标轴固定在图底部。含负值时刻度不穿过曲线，首末两格也保持相同间距。
  const count=span%4===0?4:span%3===0?3:span%5===0?5:span<=4?span:4;
  option.xAxis.interval=span/count;
  option.xAxis.axisLine.onZero=false;
  option.xAxis.axisLabel.hideOverlap=true;
  return {option,when:sample=>(sample.simTimeSec-end)/scale};
}

/** 秒级功率曲线同时标记均值与超过额定30%变化量的参考告警区。 */
function powerOption(frame, history, deviceId,unitId) {
  const group=frame.devices.find(item=>item.id===deviceId);
  const device=unitId?{...group,...group.units.find(u=>u.id===unitId),name:unitName(unitId)}:group;
  const {option,when}=historyAxis(frame,history,'kW');
  option.grid.bottom=34;
  const points=history.map(sample=>[when(sample),sample.power[unitId||deviceId]]);
  const mean = points.reduce((sum, point) => sum + point[1], 0) / Math.max(1, points.length);
  const threshold = device.ratedKw * CONFIG.ems.changeThreshold;
  // 可调设备按实际工作范围取景。只有自然发电源绘制额定功率变化告警参考区。
  const controlled=['storage','diesel','loads'].includes(deviceId);
  const curveColor=device.recovering?COLORS.recovering:device.alarm?COLORS.alarm:
    deviceId==='storage'?storageColor(device.powerKw):COLORS[deviceId];
  const peak=Math.max(mean,...points.map(p=>p[1])),trough=Math.min(mean,...points.map(p=>p[1]));
  const inset=Math.max(2,(peak-trough)*.12);
  // 备用机整段未启动时，以额定容量为参考，避免零出力曲线只显示极小的局部刻度。
  const standby=deviceId==='diesel'&&peak===0;
  const high=standby?device.ratedKw:controlled?peak+inset:Math.max(mean+threshold,peak*1.03);
  const low=controlled?(deviceId==='storage'?trough-inset:Math.max(0,trough-inset)):0;
  // 等距标尺覆盖均值带和真实极值，避免末段出现 10、13 这样的不规则刻度。
  const scale=10**Math.floor(Math.log10(Math.max(1,high-low)/3.6));
  const spacing=scale*[1,1.5,2,2.5,3,4,5,6,8,10].find(step=>step*scale>=(high-low)/3.6);
  // 受控设备取整数刻度，消除小范围取景的浮点尾数。原始功率样本仍保留完整精度。
  const interval=standby?device.ratedKw/4:controlled?Math.ceil(spacing):spacing;
  option.yAxis.max=Math.ceil(high/interval)*interval;
  option.yAxis.min=Math.floor(low/interval)*interval;
  option.yAxis.interval=interval;
  const bands=[];
  if(!controlled&&mean+threshold<option.yAxis.max)bands.push([{yAxis:mean+threshold},{yAxis:option.yAxis.max}]);
  if(!controlled&&mean-threshold>option.yAxis.min)bands.push([{yAxis:option.yAxis.min},{yAxis:mean-threshold}]);
  option.series = [{ name: device.name, type: 'line', showSymbol: points.length === 1, symbolSize: 4, lineStyle: { color: curveColor, width: 1.7 }, itemStyle: { color: curveColor }, data: points,
    markPoint:{silent:true,symbol:'circle',symbolSize:6,label:{show:false},itemStyle:{color:curveColor,borderColor:'#ecf9ff',borderWidth:1},data:[{coord:[0,device.powerKw]}]},
    markLine: { silent: true, symbol: 'none', label: { show:!controlled,formatter: '均值 ' + number(mean), position: 'insideStartTop', color: '#c4deee', backgroundColor:'#0c283cfa', padding:[2,4], borderRadius:2, fontSize:10 }, lineStyle: { color: '#718a9b', type: 'dashed' }, data: [{ yAxis: mean }] },
    markArea: { silent: true, label: { show: false }, itemStyle: { color: '#f59c7022' }, data: bands },
  }];
  if(deviceId==='storage'){
    option.tooltip.valueFormatter=value=>number(value,2);
    // 对每段历史按功率符号着色。当前状态的颜色不回涂到先前的充电或放电记录。
    option.visualMap={type:'piecewise',show:false,dimension:1,seriesIndex:0,
      min:-device.ratedKw,max:device.ratedKw,
      pieces:[{gte:-device.ratedKw,lt:0,color:discharge},{gte:0,lte:device.ratedKw,color:charge}]};
    delete option.series[0].lineStyle.color;
    delete option.series[0].itemStyle;
  }
  return option;
}

/** 直接复用发电公式绘制理论曲线；实际工作点含空间差、故障与限功率。 */
function characteristicOption(frame, deviceId,unitId) {
  const e = frame.environment;
  const group=frame.devices.find(item=>item.id===deviceId);
  const device=unitId?{...group,...group.units.find(u=>u.id===unitId),name:unitName(unitId)}:group;
  const line = [];
  let xName, x, secondary = null;
  if (deviceId === 'wind') {
    xName = '风速 / m·s⁻¹'; x = e.windSpeed*(1+(unitId?(unitId==='wind-1'?-1:1)*CONFIG.wind.spatialDifference:0));
    for (let v = 0; v <= 28; v += 0.25) line.push([v, (unitId?1:CONFIG.wind.count) * windPower(v)]);
  } else if (deviceId === 'pv') {
    xName = '辐照度 / W·m⁻²'; x = e.irradiance;
    for (let g = 0; g <= 1100; g += 25) line.push([g, pvPower(g, e.ambientTemp + CONFIG.pv.temperatureRisePerIrradiance * g)]);
  } else if (deviceId === 'wave') {
    xName = '有效波高 / m'; x = e.waveHeight;
    for (let h = 0; h <= 5.5; h += 0.1) line.push([h, (unitId?1:CONFIG.wave.count) * wavePower(h, e.wavePeriod)]);
  } else if (deviceId === 'tidal') {
    xName = '海流速度 / m·s⁻¹'; x = e.tidalVelocity;
    for (let u = 0; u <= 2.5; u += 0.05) line.push([u, (unitId?1:CONFIG.tidal.count) * tidalPower(u)]);
  } else if (deviceId === 'storage') {
    xName = '储能电量 / %'; x = frame.storage.soc * 100;
    const low = CONFIG.storage.minSoc * 100, high = CONFIG.storage.maxSoc * 100, limit = CONFIG.storage.maxPowerKw;
    line.push([low, limit], [high - 0.001, limit], [high, 0]);
    secondary = [[low, 0], [low + 0.001, -limit], [high, -limit]];
  } else if (deviceId === 'diesel') {
    xName = '在运机组 / 台'; x = Number(frame.diesel.unit1.running) + Number(frame.diesel.unit2.running);
    line.push([0, 0], [1, CONFIG.diesel.unitKw], [2, CONFIG.diesel.unitKw * 2]);
  } else {
    xName = '日内时刻 / 小时'; x = e.hour;
    for (let h = 0; h <= 24; h += 0.1) line.push([h, platformLoads({ hour: h }, { peak: false }, 0).reduce((sum, load) => sum + load.requestedKw, 0)]);
  }
  const option = coordinateOption(xName);
  // 轴名与刻度分行，底部为中文单位留出完整行高。
  option.grid.bottom=35;
  if(deviceId==='storage')option.xAxis.axisLine.onZero=false;
  option.series = [{ name: deviceId === 'storage' ? '充电边界' : deviceId === 'diesel' ? '运行边界' : deviceId === 'loads' ? '非高峰典型负载' : '理论出力', type: 'line', showSymbol: false, lineStyle: { color: deviceId==='storage'?charge:COLORS[deviceId], width: 1.5 }, data: line },
    { name: '当前工作点', type: 'scatter', symbolSize: 9, itemStyle: { color: device.recovering ? COLORS.recovering : device.alarm ? COLORS.alarm : '#d7f7fb', borderColor: deviceId==='storage'?storageColor(device.powerKw):COLORS[deviceId], borderWidth: 2 }, data: [[x, device.powerKw]] }];
  if (secondary) option.series.push({ name: '放电边界', type: 'line', showSymbol: false, lineStyle: { color: discharge, type: 'dashed' }, data: secondary });
  if (deviceId === 'diesel') { option.xAxis.min = 0; option.xAxis.max = 2; option.xAxis.minInterval = 1; }
  return option;
}

/** 750 V曲线显示设计参考带；若失电则保留0 V，不能人为截断异常。 */
function busOption(frame, history) {
  const {option,when}=historyAxis(frame,history,'V');
  option.yAxis.min = history.some(sample => sample.busVoltage < CONFIG.bus.voltageV - CONFIG.bus.maxVoltageDeviationV) ? 0 : CONFIG.bus.voltageV - CONFIG.bus.maxVoltageDeviationV;
  option.yAxis.max = CONFIG.bus.voltageV + CONFIG.bus.maxVoltageDeviationV;
  if(option.yAxis.min>0)option.yAxis.interval=CONFIG.bus.maxVoltageDeviationV*2/3;
  else option.yAxis.splitNumber=3;
  // 在低矮图表内为大写单位保留整行，避免 V 的顶部被画布裁切。
  option.yAxis.nameGap=7;
  option.yAxis.nameTextStyle={color:textColor,fontSize:11,fontFamily:'Arial'};
  option.yAxis.axisLabel.hideOverlap=true;
  option.grid.top=22;option.grid.bottom=32;
  option.series = [{ name: '直流母线', type: 'line', showSymbol: history.length === 1, symbolSize: 4, lineStyle: { color: COLORS.wind, width: 1.5 }, data: history.map(sample => [when(sample), sample.busVoltage]),
    markLine: { silent: true, symbol: 'none', label: { show: false }, lineStyle: { color: '#6e9ba5', type: 'dashed' }, data: [{yAxis:CONFIG.bus.voltageV},...[1,-1].map(sign=>({yAxis:CONFIG.bus.voltageV+sign*CONFIG.bus.maxVoltageDeviationV,lineStyle:{color:'#b59057'}}))] },
    markArea: { silent: true, label: { show: false }, itemStyle: { color: '#22d3ee08' }, data: [[{ yAxis: CONFIG.bus.voltageV - CONFIG.bus.maxVoltageDeviationV }, { yAxis: CONFIG.bus.voltageV + CONFIG.bus.maxVoltageDeviationV }]] },
  }];
  return option;
}

/**
 * 图表随视图销毁。网络加载期间只保留这一页最新的完整帧。
 * 快速跳转时，上一页的异步回调不能占用新面板或留下尺寸监听器。
 */
export function createCharts(view) {
  const gauge=document.querySelector('[data-chart=soc]');
  const setCharge=gauge&&chargeGauge(gauge);
  const elements=[...document.querySelectorAll('[data-chart]:not([data-chart=soc])')];
  const charts=new Map();
  let disposed=false,latest=null;
  const observer=new ResizeObserver(entries=>entries.forEach(entry=>{
    const chart=charts.get(entry.target.dataset.chart);
    if(chart&&entry.contentRect.width>0)chart.resize();
  }));
  function render(frame,history,hourly){
    charts.forEach((chart,id)=>{
      const option=id==='energy'?energyOption(history,hourly)
        :id==='sankey'?sankeyOption(frame):id==='power'?powerOption(frame,history,view.deviceId,view.unitId)
        :id==='characteristic'?characteristicOption(frame,view.deviceId,view.unitId):busOption(frame,history);
      chart.setOption(option,{notMerge:true,lazyUpdate:true});
    });
  }
  if(elements.length){
    elements.forEach(el=>el.setAttribute('aria-busy','true'));
    prepareCharts().then(echarts=>{
      if(disposed)return;
      for(const el of elements){
        el.removeAttribute('aria-busy');
        if(!echarts){el.textContent='图表暂不可用';continue;}
        charts.set(el.dataset.chart,echarts.init(el,null,{renderer:'canvas',devicePixelRatio:Math.min(devicePixelRatio,2)}));
        observer.observe(el);
      }
      if(latest)render(...latest);
      latest=null;
    });
  }
  return {
    update(frame,history,hourly){
      setCharge?.(frame.storage.soc);
      if(charts.size)render(frame,history,hourly);
      else if(elements.length)latest=[frame,history,hourly];
    },
    dispose(){
      disposed=true;latest=null;observer.disconnect();
      charts.forEach(chart=>chart.dispose());charts.clear();
    },
    resize(){charts.forEach(chart=>chart.resize());},
  };
}
