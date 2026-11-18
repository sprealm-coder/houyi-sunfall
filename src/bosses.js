import {clamp,segmentSphere,insideWarning,createHydraHeads,HEAD_LABELS} from './rules.js';

export const BOSS_CATALOG=Object.freeze({
  zaochi:{name:'凿齿',area:'畴华之野',chapter:'诛妖 / 壹 · 畴华',theme:'earth',pitch:.14,damage:25,next:'jiuying',
    objective:'乘隙破敌',tip:'横向移出红色长条，等扑空后的金色弱点。',intro:'畴华之野，凿齿拦路。',
    victory:'凶齿已折，归路重开。',ending:'凶齿既折，畴华之野，终于有了归路。',symbol:'宁'},
  jiuying:{name:'九婴',area:'凶水',chapter:'诛妖 / 贰 · 凶水',theme:'water',pitch:.18,damage:20,next:'dafeng',
    objective:'水火三首 · 两轮破敌',tip:'避开扇形火息与脚下水圈，射击亮起的头部弱点。',intro:'凶水之上，水火同生。',
    victory:'六首尽碎，凶水复静。',ending:'火息已灭，凶水渐平。下一箭，当向青丘的风。',symbol:'澄'},
  dafeng:{name:'大风',area:'青丘之泽',chapter:'诛妖 / 叁 · 青丘',theme:'wind',pitch:.45,damage:25,next:null,special:'rope',
    objective:'以绳缴风',tip:'避开俯冲红圈。低空时预判系绳，倒地后换普通箭追击。',intro:'青丘风起。以绳系箭，缴住长空。',
    victory:'长风落地，青丘归宁。',ending:'凿齿伏，凶水静，大风落。山海之间，重见归路。',symbol:'息'},
});

// Shared encounter contract: deterministic rules emit events and warning data.
// Three.js meshes stay in the view adapter, so the same rules can be tested without WebGL.
export class BaseBoss {
  constructor(id,maxHp){this.id=id;this.meta=BOSS_CATALOG[id];this.maxHp=maxHp;}
  reset(){this.hp=this.maxHp;this.phase='intro';this.elapsed=0;this.clock=0;this.defeatTime=0;this.warnings=[];}
  get state(){return this.phase;}
  showWarning(type,options){const warning={...options,type,state:'telegraph'};this.warnings.push(warning);return warning;}
  clearWarnings(){this.warnings=[];}
  takeDamage(amount){
    if(this.phase==='defeated')return 'ignored';
    this.hp=Math.max(0,Math.round((this.hp-Math.max(0,amount))*100)/100);
    if(this.hp===0){this.phase='defeated';this.elapsed=0;this.defeatTime=0;this.clearWarnings();return 'defeated';}
    return 'hit';
  }
  tick(dt,player,options={}){
    return this.update(dt,player,options).map(event=>typeof event==='string'?{type:event,damage:this.meta.damage,position:{...this.position,y:.5}}:event);
  }
  canAssist(target){return target.kind==='weak'&&this.vulnerable&&target.active!==false;}
  separatePlayer(){return null;}
  get aimPoint(){return {...this.position,y:this.position.y??5};}
  get hud(){return {label:this.phase,detail:this.meta.tip,exposed:this.vulnerable,heads:[]};}
  targetLabel(target){return this.canAssist(target)?'弱点已露 · 满弓射击':'护体中 · 等金色弱点';}
  feedback(outcome){return ({armored:this.meta.tip,weak:'力道不足 · 蓄满弓再射弱点',hit:'命中弱点',ignored:'目标已退去',defeated:this.meta.victory})[outcome]||'命中';}
  diagnostics(){return {id:this.id,phase:this.phase,hp:this.hp,maxHp:this.maxHp,position:[this.position.x,this.position.y??0,this.position.z],warnings:this.warnings};}
}


export const BOSS = Object.freeze({health:6,windup:1.85,recover:4.6,retreat:2.5,speed:24,width:4.4,damage:25,arenaRadius:20});
export const BOSS_LABELS = Object.freeze({intro:'凶兽现身',windup:'冲撞蓄势 · 横向离开红色长条',charge:'冲撞！',recover:'硬直 · 满弓射向金色弱点',retreat:'重整攻势',defeated:'凿齿伏诛'});

const copy=p=>({x:p.x,z:p.z});
const mix=(a,b,t)=>({x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t});

export function separateFromBoss(boss,player){
  if(boss.phase==='charge'||boss.phase==='defeated')return null;
  const dx=player.x-boss.position.x,dz=player.z-boss.position.z,radius=3.4;
  if(Math.hypot(dx,dz)>=radius)return null;
  const length=Math.hypot(boss.end.x-boss.start.x,boss.end.z-boss.start.z);
  const forward=length>.001?{x:(boss.end.x-boss.start.x)/length,z:(boss.end.z-boss.start.z)/length}:{x:Math.sin(boss.facing),z:Math.cos(boss.facing)};
  const side={x:forward.z,z:-forward.x},across=dx*side.x+dz*side.z,along=dx*forward.x+dz*forward.z;
  // Slide out of its lane instead of being carried all the way back by a retreating body.
  const offset=(across>=0?1:-1)*Math.sqrt(Math.max(0,radius*radius-along*along))-across;
  return {x:player.x+side.x*offset,z:player.z+side.z*offset};
}

// Deterministic encounter rules; rendering and audio only consume the events.
export class Zaochi extends BaseBoss {
  constructor(){super('zaochi',BOSS.health);this.reset();}
  reset(){
    super.reset();this.hp=BOSS.health;this.phase='intro';this.elapsed=0;this.position={x:0,z:-13};this.facing=0;
    this.start=copy(this.position);this.end=copy(this.position);this.returnFrom=copy(this.position);
    this.attackHit=false;this.cycles=0;this.chargeSeconds=1;this.defeatTime=0;
  }
  get vulnerable(){return this.phase==='recover';}
  get recoveryRemaining(){return this.vulnerable?Math.max(0,BOSS.recover-this.elapsed):0;}
  face(player){this.facing=Math.atan2(player.x-this.position.x,player.z-this.position.z);}
  lockCharge(player){
    this.start=copy(this.position);
    let dx=player.x-this.start.x,dz=player.z-this.start.z;
    const distance=Math.hypot(dx,dz);
    if(distance<.001){dx=Math.sin(this.facing);dz=Math.cos(this.facing);}else{dx/=distance;dz/=distance;}
    // Intersect the ray with the arena so the telegraph never promises an out-of-bounds path.
    const ox=this.start.x,oz=this.start.z+3,b=ox*dx+oz*dz;
    const toEdge=-b+Math.sqrt(Math.max(0,b*b+BOSS.arenaRadius**2-ox*ox-oz*oz));
    const length=Math.max(.1,Math.min(Math.max(10,distance+4),toEdge));
    this.end={x:this.start.x+dx*length,z:this.start.z+dz*length};
    this.facing=Math.atan2(dx,dz);this.chargeSeconds=length/BOSS.speed;this.attackHit=false;this.cycles++;
    this.clearWarnings();this.showWarning('lane',{id:'charge',origin:copy(this.start),rotation:this.facing,length,width:BOSS.width,label:'凿齿冲撞 · 横向离开长条'});
  }
  update(dt,player,{invulnerable=false}={}){
    if(dt<=0)return [];
    const events=[];
    if(this.phase==='defeated'){this.defeatTime+=dt;return events;}
    this.elapsed+=dt;
    const next=(phase,event)=>{this.phase=phase;this.elapsed=0;if(event)events.push(event);};
    if(this.phase==='intro'){
      this.face(player);
      if(this.elapsed>=3.2){this.lockCharge(player);next('windup','warning');}
    }else if(this.phase==='windup'){
      if(this.elapsed>=BOSS.windup)next('charge','charge');
    }else if(this.phase==='charge'){
      const before=copy(this.position);
      this.position=mix(this.start,this.end,clamp(this.elapsed/this.chargeSeconds,0,1));
      const contact=segmentSphere({...before,y:0},{...this.position,y:0},{...player,y:0},BOSS.width/2+.45);
      if(contact!==null&&!this.attackHit){this.attackHit=true;events.push(invulnerable?'evaded':'damage');}
      if(this.elapsed>=this.chargeSeconds){this.face(player);next('recover','stagger');}
    }else if(this.phase==='recover'){
      if(this.elapsed>=BOSS.recover){this.returnFrom=copy(this.position);next('retreat','guard');}
    }else if(this.phase==='retreat'){
      const p=clamp(this.elapsed/BOSS.retreat,0,1);
      this.position=mix(this.returnFrom,this.start,p*p*(3-2*p));this.face(player);
      if(this.elapsed>=BOSS.retreat){this.lockCharge(player);next('windup','warning');}
    }
    if(this.phase==='charge')this.warnings.forEach(w=>w.state='attack');
    else if(this.phase!=='windup')this.clearWarnings();
    return events;
  }
  separatePlayer(player){return separateFromBoss(this,player);}
  get hud(){return {label:BOSS_LABELS[this.phase],detail:this.vulnerable?`开弓窗口 ${this.recoveryRemaining.toFixed(1)} 秒`:this.meta.tip,exposed:this.vulnerable,heads:[]};}
  diagnostics(){return {...super.diagnostics(),cycles:this.cycles,remaining:this.recoveryRemaining};}
  strike(charge,part='weak'){
    if(this.phase==='defeated')return 'ignored';
    if(typeof part==='object')part=part.kind;
    if(!this.vulnerable||part!=='weak')return 'armored';
    if(charge<.72)return 'weak';
    return this.takeDamage(1);
  }
}

export class Jiuying extends BaseBoss {
  constructor(){super('jiuying',12);this.reset();}
  reset(){super.reset();this.round=1;this.headsBroken=0;this.position={x:0,y:6,z:-12};this.activeHeads=createHydraHeads();}
  get vulnerable(){return this.phase==='active'&&this.activeHeads.some(h=>h.vulnerable);}
  get aimPoint(){return this.activeHeads.find(h=>h.hp>0)?.position||this.position;}
  canAssist(target){return this.phase==='active'&&target.active!==false&&target.kind==='weak'&&!!this.activeHeads[target.headIndex]?.vulnerable;}
  syncWarnings(){this.warnings=this.phase==='active'?this.activeHeads.filter(h=>h.warning).map(h=>({...h.warning,state:h.state==='Attack'?'attack':'telegraph',progress:clamp(h.timer/h.duration,0,1)})):[];}
  update(dt,player,{invulnerable=false}={}){
    if(dt<=0)return [];
    this.elapsed+=dt;this.clock+=dt;
    if(this.phase==='defeated'){this.defeatTime+=dt;return [];}
    if(this.phase==='intro'){if(this.elapsed>=3){this.phase='active';this.elapsed=0;}return [];}
    if(this.phase==='submerge'){
      if(this.elapsed>=1){this.round=2;this.activeHeads=createHydraHeads(2);this.phase='rising';this.elapsed=0;return [{type:'round',position:this.position}];}return [];
    }
    if(this.phase==='rising'){if(this.elapsed>=.8){this.phase='active';this.elapsed=0;}return [];}
    const events=[];
    for(const head of this.activeHeads){
      for(const type of head.update(dt,player)){
        const position=head.warning?{...head.warning.origin,y:.6}:head.position;
        events.push({type,position,kind:head.kind});
        if(type==='attack'&&insideWarning(player,head.warning))events.push({type:invulnerable?'evaded':'damage',damage:head.kind==='slam'?22:head.kind==='fire'?18:14,position});
      }
    }
    this.syncWarnings();return events;
  }
  strike(charge,target){
    if(this.phase==='defeated')return 'ignored';
    if(this.phase!=='active'||target.kind!=='weak')return 'armored';
    const head=this.activeHeads[target.headIndex];if(!head)return 'ignored';
    const outcome=head.strike(charge);
    if(outcome!=='hit'&&outcome!=='head-broken')return outcome;
    if(outcome==='head-broken'){this.headsBroken++;head.defeatedAt=this.clock;}
    const damage=this.takeDamage(1);this.syncWarnings();
    if(damage==='defeated')return damage;
    if(this.activeHeads.every(h=>h.hp===0)){this.phase='submerge';this.elapsed=0;this.clearWarnings();return 'round';}
    return outcome;
  }
  get hud(){
    const label=this.phase==='submerge'?'沉入凶水 · 一息再起':this.phase==='rising'?'第二轮 · 狂暴三首':this.phase==='defeated'?'六首尽碎':`第 ${this.round} / 2 轮 · 已碎 ${this.headsBroken} / 6 首`;
    return {label,detail:this.phase==='intro'?this.meta.tip:'金色可破 · 红色蓄势 · 每首两次满弓',exposed:this.vulnerable,heads:this.activeHeads.map(h=>({name:h.name,hp:h.hp,state:HEAD_LABELS[h.state],vulnerable:h.vulnerable&&this.phase==='active'}))};
  }
  targetLabel(target){const head=this.activeHeads[target.headIndex];return `${head?.name||'九婴'} · ${this.canAssist(target)?'金色弱点 · 满弓射击':'蓄势护体 · 先躲预警'}`;}
  feedback(outcome){return ({'head-broken':'一首已碎 · 转向另一颗金色弱点',round:'三首尽碎 · 九婴沉入凶水，即将狂暴',armored:'此首正在蓄势 · 躲开攻击或转向金色弱点'})[outcome]||super.feedback(outcome);}
  diagnostics(){return {...super.diagnostics(),round:this.round,headsBroken:this.headsBroken,elapsed:this.elapsed,heads:this.activeHeads.map(h=>({index:h.index,kind:h.kind,hp:h.hp,state:h.state,vulnerable:h.vulnerable,timer:h.timer,position:[h.position.x,h.position.y,h.position.z]}))};}
}

export const DAFENG=Object.freeze({health:6,intro:2.8,orbit:4.8,telegraph:1.8,dive:1,low:3,pulling:.65,pulled:5,ascend:1.3,radius:4.2,damage:25});
const lerp3=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t});
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
export class Dafeng extends BaseBoss {
  constructor(){super('dafeng',DAFENG.health);this.reset();}
  reset(){super.reset();this.angle=Math.PI;this.position=this.orbitPoint();this.velocity={x:0,y:0,z:0};this.facing=-Math.PI/2;this.cycles=0;this.impact=false;this.ropeAnchor=null;this.locked=null;}
  orbitPoint(low=false){return {x:Math.sin(this.angle)*(low?12:15),y:low?7:16+Math.sin(this.angle*2)*2,z:-8+Math.cos(this.angle)*(low?8:10)};}
  get vulnerable(){return this.phase==='low'||this.phase==='pulled';}
  get remaining(){return this.phase==='low'?Math.max(0,DAFENG.low-this.elapsed):this.phase==='pulled'?Math.max(0,DAFENG.pulled-this.elapsed):0;}
  canAssist(target){return this.phase==='pulled'&&super.canAssist(target);}
  change(phase){this.phase=phase;this.elapsed=0;}
  update(dt,player,{invulnerable=false}={}){
    if(dt<=0)return [];
    if(this.phase==='defeated'){this.defeatTime+=dt;return [];}
    const before={...this.position},events=[];this.elapsed+=dt;this.clock+=dt;
    if(this.phase==='intro'||this.phase==='orbit'){
      this.angle+=dt*.36;this.position=this.orbitPoint();
      if(this.elapsed>=DAFENG[this.phase]){
        if(this.phase==='intro')this.change('orbit');
        else{
          this.change('telegraph');this.cycles++;this.locked={x:player.x,y:1.8,z:player.z};this.diveFrom={...this.position};this.impact=false;
          this.showWarning('circle',{id:'dive',origin:{x:player.x,z:player.z},radius:DAFENG.radius,label:`${this.meta.name}俯冲 · 离开红圈`});events.push({type:'warning'});
        }
      }
    }else if(this.phase==='telegraph'){
      if(this.elapsed>=DAFENG.telegraph){this.change('dive');this.warnings.forEach(w=>w.state='attack');events.push({type:'charge',position:this.locked});}
    }else if(this.phase==='dive'){
      const t=this.elapsed/DAFENG.dive;
      this.position=t<.6?lerp3(this.diveFrom,this.locked,smooth(t/.6)):lerp3(this.locked,this.orbitPoint(true),smooth((t-.6)/.4));
      if(t>=.6&&!this.impact){this.impact=true;events.push({type:'impact',position:this.locked});if(insideWarning(player,this.warnings[0]))events.push({type:invulnerable?'evaded':'damage',damage:DAFENG.damage,position:this.locked});}
      if(t>=1){this.change('low');this.clearWarnings();events.push({type:'low',position:this.position});}
    }else if(this.phase==='low'){
      this.angle+=dt*.48;this.position=this.orbitPoint(true);
      if(this.elapsed>=DAFENG.low){this.ascendFrom={...this.position};this.change('ascend');}
    }else if(this.phase==='pulling'){
      this.position=lerp3(this.pullFrom,this.pullTo,smooth(this.elapsed/DAFENG.pulling));
      if(this.elapsed>=DAFENG.pulling){this.change('pulled');events.push({type:'stagger',position:this.position});}
    }else if(this.phase==='pulled'){
      if(this.elapsed>=DAFENG.pulled){this.ascendFrom={...this.position};this.ropeAnchor=null;this.change('ascend');events.push({type:'guard'});}
    }else if(this.phase==='ascend'){
      this.angle+=dt*.36;this.position=lerp3(this.ascendFrom,this.orbitPoint(),smooth(this.elapsed/DAFENG.ascend));
      if(this.elapsed>=DAFENG.ascend)this.change('orbit');
    }
    this.velocity={x:(this.position.x-before.x)/dt,y:(this.position.y-before.y)/dt,z:(this.position.z-before.z)/dt};
    if(Math.hypot(this.velocity.x,this.velocity.z)>.05)this.facing=Math.atan2(this.velocity.x,this.velocity.z);
    if(this.phase==='pulling'||this.phase==='pulled')this.facing=Math.atan2(this.ropeAnchor.x-this.position.x,this.ropeAnchor.z-this.position.z);
    return events;
  }
  strike(charge,target,arrowType='normal',{player={x:0,z:10}}={}){
    if(this.phase==='defeated')return 'ignored';
    if(charge<.72)return 'weak';
    if(arrowType==='rope'){
      if(this.phase!=='low')return this.phase==='pulled'||this.phase==='pulling'?'tethered':'wind-guard';
      this.pullFrom={...this.position};this.pullTo={x:this.position.x*.75,y:2.6,z:this.position.z*.8};
      this.ropeAnchor={x:player.x,y:.38,z:player.z};this.change('pulling');this.clearWarnings();return 'pulled';
    }
    if(this.phase==='pulling')return 'armored';
    if(this.phase==='pulled')return target.kind==='weak'?this.takeDamage(1):'armored';
    const outcome=this.takeDamage(.15);return outcome==='defeated'?outcome:'graze';
  }
  get hud(){
    const labels={intro:'风翼现身',orbit:'高空盘旋 · 留意地面',telegraph:'俯冲蓄势 · 离开红圈',dive:'俯冲！',low:'低空掠飞 · 系绳箭窗口',pulling:'系绳命中 · 拉向地面',pulled:'倒地硬直 · 普通箭追击',ascend:'挣脱升空',defeated:'长风落地'};
    return {label:labels[this.phase],detail:this.phase==='low'?`低空 ${this.remaining.toFixed(1)} 秒 · 抬高准星，瞄向飞行前方`:this.phase==='pulled'?`倒地 ${this.remaining.toFixed(1)} 秒 · 满弓射向金色核心`:'右键选系绳 · Q 切换 · 高空风障会弹开绳箭',exposed:this.vulnerable,heads:[]};
  }
  targetLabel(){return this.phase==='low'?'低空 · 系绳箭瞄向飞行前方':this.phase==='pulled'?'倒地 · 普通箭射金色核心':'高空风障 · 等俯冲后的低空窗口';}
  feedback(outcome){return ({pulled:'绳已系住 · 已换普通箭，抓住 5 秒倒地窗口',graze:'仅擦伤风羽 · 低空系绳，倒地才能重创','wind-guard':'高空风障弹开系绳 · 等俯冲后的 3 秒低空',tethered:'已经系住 · 换普通箭追击',armored:'射向金色核心，倒地时伤害最高'})[outcome]||super.feedback(outcome);}
  diagnostics(){return {...super.diagnostics(),velocity:this.velocity,remaining:this.remaining,elapsed:this.elapsed,cycles:this.cycles,ropeAnchor:this.ropeAnchor};}
}

const constructors={zaochi:Zaochi,jiuying:Jiuying,dafeng:Dafeng};
export function createBoss(id='zaochi'){const Boss=constructors[id];if(!Boss)throw new Error(`Unknown boss: ${id}`);return new Boss();}
