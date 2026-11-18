export const clamp = (v, low, high) => Math.max(low, Math.min(high, v));
export const FIXED_STEP = 1 / 120;
export const GRAVITY = 4.2;
export const FULL_DRAW_SECONDS = 1.05;
export const ARROW_TYPES=Object.freeze({normal:{label:'素矰',gravity:GRAVITY,cooldown:0},rope:{label:'系绳箭',gravity:9.5,cooldown:3.5}});

export function chargeAt(seconds) { return clamp(seconds / FULL_DRAW_SECONDS, 0, 1); }
export function arrowSpeed(charge,type='normal') { return type==='rope'?34+28*clamp(charge,0,1):48 + 102 * clamp(charge, 0, 1); }

// Swept segment/sphere intersection avoids tunnelling at high arrow speeds.
export function segmentSphere(a, b, center, radius) {
  const dx=b.x-a.x, dy=b.y-a.y, dz=b.z-a.z;
  const ox=a.x-center.x, oy=a.y-center.y, oz=a.z-center.z;
  const aa=dx*dx+dy*dy+dz*dz;
  const cc=ox*ox+oy*oy+oz*oz-radius*radius;
  if (cc <= 0) return 0;
  if (aa < 1e-12) return null;
  const bb=2*(ox*dx+oy*dy+oz*dz);
  const disc=bb*bb-4*aa*cc;
  if (disc<0) return null;
  const t=(-bb-Math.sqrt(disc))/(2*aa);
  return t>=0&&t<=1?t:null;
}

export function createRun(phase='trial') {
  return { phase, targets: [false,false,false], suns: Array.from({length:10},()=>({hp:2,fallen:false})), shots:0, hits:0, elapsed:0, health:100, fallen:0 };
}

export function strikeTarget(run, index) {
  if(run.phase!=='trial'||index<0||index>2||run.targets[index]) return false;
  run.targets[index]=true;
  run.hits++;
  return true;
}

export function strikeSun(run,index,charge) {
  if(run.phase!=='suns'||index<0||index>=10||run.suns[index].fallen||run.fallen>=9) return 'ignored';
  // The last sun is reserved: preserving it is a visible rule, never a soft lock.
  if(index===9) return 'reserved';
  if(charge<.72) return 'weak';
  run.hits++;
  const sun=run.suns[index];
  sun.hp--;
  if(sun.hp>0) return 'cracked';
  sun.fallen=true;
  run.fallen++;
  if(run.fallen===9) run.phase='won';
  return 'fallen';
}

export function integrateArrow(position,velocity,dt,gravity=GRAVITY) {
  // Analytic step is invariant to frame subdivision for constant gravity.
  position.x+=velocity.x*dt;
  position.y+=velocity.y*dt-.5*gravity*dt*dt;
  position.z+=velocity.z*dt;
  velocity.y-=gravity*dt;
}

export function insideWarning(player,warning,padding=.45){
  const dx=player.x-warning.origin.x,dz=player.z-warning.origin.z,distance=Math.hypot(dx,dz);
  if(warning.type==='circle')return distance<=warning.radius+padding;
  const yaw=warning.rotation||0,forward=dx*Math.sin(yaw)+dz*Math.cos(yaw),side=dx*Math.cos(yaw)-dz*Math.sin(yaw);
  if(warning.type==='lane')return forward>=-padding&&forward<=warning.length+padding&&Math.abs(side)<=warning.width/2+padding;
  if(warning.type==='sector'){
    const angle=Math.atan2(side,forward),edge=Math.asin(Math.min(1,padding/Math.max(distance,.001)));
    return distance<=warning.radius+padding&&Math.abs(angle)<=warning.angle/2+edge;
  }
  return false;
}

export const HEAD_LABELS=Object.freeze({Idle:'游动',Telegraph:'蓄势',Attack:'攻击',Stunned:'虚弱',Dead:'已碎'});
export class HydraHead {
  constructor(index,round=1){
    this.index=index;this.kind=['fire','slam','roam'][index];this.name=['火首','水首','游首'][index];
    this.hp=2;this.state='Idle';this.timer=-index*1.1;this.clock=0;this.round=round;this.speed=round===2?1.4:1;
    this.base={x:(index-1)*7,z:index===1?-15:-10};this.position={...this.base,y:6+index*.65};this.warning=null;
  }
  get vulnerable(){return this.hp>0&&(this.state==='Idle'||this.state==='Stunned');}
  get duration(){return ({Idle:2.8,Telegraph:1.9,Attack:.65,Stunned:3.8})[this.state]/this.speed;}
  update(dt,player){
    if(dt<=0||this.state==='Dead')return [];
    this.clock+=dt;this.timer+=dt;
    const sway=this.kind==='roam'?2.9:.65;
    this.position.x=this.base.x+Math.sin(this.clock*.62*this.speed+this.index)*sway;
    this.position.y=6+this.index*.65+Math.sin(this.clock*1.2+this.index)*.28;
    this.position.z=this.base.z+Math.cos(this.clock*.6+this.index)*.6;
    if(this.timer<this.duration)return [];
    this.timer=0;
    if(this.state==='Idle'){
      this.state='Telegraph';
      this.warning=this.kind==='fire'?{id:`head-${this.index}`,type:'sector',origin:{x:this.position.x,z:this.position.z},rotation:Math.atan2(player.x-this.position.x,player.z-this.position.z),angle:Math.PI*.36,radius:33,label:'火首喷息 · 离开扇形'}:{id:`head-${this.index}`,type:'circle',origin:{x:player.x,z:player.z},radius:this.kind==='slam'?3.8:2.8,label:this.kind==='slam'?'水首砸地 · 离开圆圈':'游首水涌 · 留意脚下'};
      return ['warning'];
    }
    if(this.state==='Telegraph'){this.state='Attack';return ['attack'];}
    if(this.state==='Attack'){this.state='Stunned';this.warning=null;return ['stagger'];}
    this.state='Idle';return [];
  }
  strike(charge){
    if(this.hp===0)return 'ignored';
    if(!this.vulnerable)return 'armored';
    if(charge<.72)return 'weak';
    this.hp--;if(this.hp===0){this.state='Dead';this.warning=null;return 'head-broken';}return 'hit';
  }
}
export function createHydraHeads(round=1){return Array.from({length:3},(_,index)=>new HydraHead(index,round));}
