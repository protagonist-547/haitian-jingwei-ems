/** 设备特写使用网箱局部坐标。镜头、配电和操作共用当前笼号，禁止将某一电源独占归因于某一笼。 */
import { CONFIG } from '../config.js';
import { branchMode } from './farm.js';
import { number as n, oxygenReading, escapeHtml } from './alerts.js';

export const stations={
  feeding:{target:[0,.81,-2.6],eye:[4.43,4.69,7.24],action:'feed'},
  lift:{target:[-6.6,2.74,15.02],eye:[-2.93,5.02,-7.21],action:'up'},
  communication:{target:[6.28,4.215,-14.9],eye:[-.13,5.74,5.92]},
  oxygen:{target:[-4,-7.9,-1.58],eye:[-5.73,2.02,3.65],action:'boost'},
  pump:{target:[5.88,1.11,14.32],eye:[1.97,4.93,-10.55],action:'pump'},
  cleaning:{target:[0,-5.01,-13.76],eye:[-3.19,.76,3.62],action:'clean'},
};

/** 展示请求、实供和母线折算电流，不把公共直流母线电压直接当成末端电机电压。 */
export function equipmentText(job,u,voltage,incident){
  const power=u.kw[job],amp=voltage>0?n(1000*power/voltage,1)+' A':'失电';
  const history=incident?'<span class="prior-reading">记录 '+escapeHtml(incident.time)+
    (Number.isFinite(incident.branchKw)?'　'+n(incident.branchKw,2)+' kW':'')+'</span>':'';
  if(job==='oxygen'){
    const low=u.oxygen<CONFIG.farm.oxygenTarget;
    const state=low?'溶氧偏低':u.boost?'强化增氧中':'溶氧';
    return history+'<span class="oxygen-readout" data-low="'+low+'">'+state+' '+oxygenReading(u.oxygen)+' mg/L</span>'+
      '<strong>'+n(power,2)+' kW</strong><small>阈值 '+n(CONFIG.farm.oxygenTarget,1)+' mg/L　母线侧 '+amp+'　累计 '+n(u.branchEnergyKwh[job],2)+' kWh</small>';
  }
  return history+'<span>'+(incident?'当前':u.id)+' · '+branchMode(u,job)+'</span><strong>'+n(power,2)+' kW</strong>'+
    '<small>请求 '+n(u.request[job],2)+' kW　母线侧 '+amp+'　累计 '+n(u.branchEnergyKwh[job],2)+' kWh</small>';
}

/** 从同一个守恒式分别展开电源输入、变换、分配和双向储能。柴油机经独立接入点并入系统。 */
export function processText(step,frame){
  const {bus,storage,pens}=frame;
  const values=Object.fromEntries(frame.devices.map(d=>[d.id,d.powerKw]));
  const power=kw=>'<strong>'+n(kw)+' kW</strong>';
  const net=bus.totalGenerationKw+Math.max(0,-storage.powerKw)-bus.conversionLossKw;
  const farming=pens.reduce((s,u)=>s+u.total,0);
  // 每一项独立保留原始读数。若展示精度引起尾差，显式标为近似，不调整各分项。
  const relation=(terms,total)=>{
    const rounded=terms.reduce((sum,v)=>sum+Math.round(Number(n(v))*10),0);
    return rounded===Math.round(Number(n(total))*10)?' = ':' ≈ ';
  };
  const ocean=values.wave+values.tidal;
  if(step===1)return '<span>风 '+n(values.wind)+' ＋ 光 '+n(values.pv)+' ＋ 海洋 '+n(ocean)+'</span>'+
    relation([values.wind,values.pv,ocean],bus.renewableKw)+power(bus.renewableKw)+
    (values.diesel>0?'<small>柴油独立接入 '+n(values.diesel)+' kW</small>':'');
  if(step===2){
    const discharge=Math.max(0,-storage.powerKw);
    const diesel=values.diesel>0?' ＋ 柴油 '+n(values.diesel):'';
    const extra=discharge>.01?' ＋ 放电 '+n(discharge):'';
    return '<span>新能源 '+n(bus.renewableKw)+diesel+extra+' − 损耗 '+n(bus.conversionLossKw)+'</span>'+
      relation([bus.renewableKw,values.diesel,discharge,-bus.conversionLossKw],net)+power(net);
  }
  if(step===3){
    const shared=Math.max(0,bus.totalLoadKw-farming),charge=Math.max(0,storage.powerKw);
    const extra=charge>.01?' ＋ 充电 '+n(charge):'';
    return '<span>六笼 '+n(farming)+' ＋ 公共 '+n(shared)+extra+'</span>'+
      relation([farming,shared,charge],net)+'母线 '+power(net);
  }
  const deficit=bus.unservedKw;
  return (values.diesel>.01?'<span>柴油独立接入 '+n(values.diesel)+' kW</span>':'')+
    (deficit>.01?'<small><em>未满足负荷 '+n(deficit)+' kW</em></small>':'');
}
