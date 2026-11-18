import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {BaseBoss,createBoss,Jiuying,Dafeng,DAFENG,BOSS_CATALOG} from '../src/bosses.js';
import {HydraHead,insideWarning,ARROW_TYPES,arrowSpeed,integrateArrow,segmentSphere,FIXED_STEP} from '../src/rules.js';
import {buildBossView,updateBossView} from '../src/boss-view.js';
import {warningOutline,WarningLayer} from '../src/warnings.js';

const player={x:0,y:2.3,z:10};
function until(boss,phase,p=player,opts={}){const events=[];for(let i=0;i<6000&&boss.phase!==phase;i++)events.push(...boss.tick(FIXED_STEP,p,opts));assert.equal(boss.phase,phase);return events;}
function advance(boss,seconds,p=player,opts={}){const events=[];for(let t=0;t<seconds-1e-8;t+=FIXED_STEP)events.push(...boss.tick(Math.min(FIXED_STEP,seconds-t),p,opts));return events;}

test('all encounters share the contract and progression reaches each boss once',()=>{
  const ids=[];for(let id='zaochi';id;id=BOSS_CATALOG[id].next){ids.push(id);const b=createBoss(id);assert.ok(b instanceof BaseBoss);assert.ok(b.hud.label);assert.deepEqual(b.tick(0,player),[]);}
  assert.deepEqual(ids,['zaochi','jiuying','dafeng']);assert.throws(()=>createBoss('missing'));
});

test('sector, lane and circle use the same +Z orientation in visuals and damage',()=>{
  const warnings=[{type:'sector',angle:Math.PI/2,radius:10},{type:'lane',width:4,length:12},{type:'circle',radius:4}];
  for(const shape of warnings){for(const rotation of [0,.7,Math.PI]){
    const w={...shape,origin:{x:3,z:-7},rotation};
    for(const [x,z] of warningOutline(w)){const p={x:3+x*Math.cos(rotation)+z*Math.sin(rotation),z:-7-x*Math.sin(rotation)+z*Math.cos(rotation)};assert.ok(insideWarning(p,w,.001));}
  }}
  const w={type:'sector',origin:{x:0,z:0},rotation:0,radius:10,angle:Math.PI/2};
  assert.ok(insideWarning({x:0,z:8},w,0));assert.ok(!insideWarning({x:8,z:0},w,0));assert.ok(!insideWarning({x:0,z:-2},w,0));
  assert.ok(!insideWarning({x:0,z:11},w,0));
});

test('shared warning layer hides stale warnings and replaces resized geometry',()=>{
  const layer=new WarningLayer(new THREE.Group()),w={id:'a',type:'lane',width:4,length:10,origin:{x:0,z:0}};
  layer.update([w],0);const first=layer.pool.get('a');assert.ok(first.root.visible);
  layer.update([],1);assert.equal(first.root.visible,false);layer.update([{...w,length:20}],2);assert.notEqual(layer.pool.get('a'),first);assert.equal(layer.root.children.length,1);
});

test('hydra heads stagger, lock telegraphs independently, and stop attacking when dead',()=>{
  const b=new Jiuying();until(b,'active');advance(b,2.9);
  assert.equal(b.activeHeads[0].state,'Telegraph');assert.equal(b.activeHeads[1].state,'Idle');
  const locked=structuredClone(b.activeHeads[0].warning);advance(b,.5,{x:15,z:-20});assert.deepEqual(b.activeHeads[0].warning,locked);
  const h=b.activeHeads[2];assert.equal(h.strike(.3),'weak');assert.equal(h.strike(1),'hit');assert.equal(b.activeHeads[1].hp,2);assert.equal(h.strike(1),'head-broken');
  assert.deepEqual(h.update(30,player),[]);assert.equal(h.warning,null);
});

test('hydra damage occurs once per telegraph and honors dodging or practice',()=>{
  for(const invulnerable of [false,true]){const b=new Jiuying();until(b,'active');const events=advance(b,5,player,{invulnerable});assert.equal(events.filter(e=>e.type===(invulnerable?'evaded':'damage')).length,1);assert.equal(events.filter(e=>e.type===(invulnerable?'damage':'evaded')).length,0);}
});

test('six heads require twelve hits, submerge lasts one second, second round is faster',()=>{
  const b=new Jiuying();until(b,'active');
  const clear=()=>{for(let i=0;i<3;i++){assert.equal(b.strike(1,{kind:'weak',headIndex:i}),'hit');b.strike(1,{kind:'weak',headIndex:i});}};
  clear();assert.equal(b.phase,'submerge');assert.equal(b.hp,6);assert.equal(b.headsBroken,3);assert.deepEqual(b.warnings,[]);
  b.update(.999,player);assert.equal(b.phase,'submerge');b.update(.0011,player);assert.equal(b.phase,'rising');assert.equal(b.round,2);
  assert.ok(b.activeHeads[0].duration<new HydraHead(0).duration);until(b,'active');clear();assert.equal(b.hp,0);assert.equal(b.headsBroken,6);assert.equal(b.phase,'defeated');
  assert.equal(b.strike(1,{kind:'weak',headIndex:0}),'ignored');
});

test('bird locks dive circle and deals one hit, while a player outside the circle avoids it',()=>{
  for(const outside of [false,true]){
    const b=new Dafeng();until(b,'telegraph');const origin={...b.warnings[0].origin};
    const p=outside?{x:15,z:-10}:player;until(b,'dive',p);assert.deepEqual(b.warnings[0].origin,origin);
    const events=until(b,'low',p);assert.equal(events.filter(e=>e.type==='damage').length,outside?0:1);assert.equal(b.warnings.length,0);
  }
});

test('bird provides a three-second low window, and flight has no aim assist',()=>{
  const b=new Dafeng();until(b,'low');assert.equal(b.canAssist({kind:'weak'}),false);advance(b,2.99);assert.equal(b.phase,'low');advance(b,.02);assert.equal(b.phase,'ascend');
});

test('rope is rejected at high altitude and creates a full five-second ground window',()=>{
  const b=new Dafeng(),target={kind:'weak'};assert.equal(b.strike(1,target,'rope'),'wind-guard');until(b,'low');
  assert.equal(b.strike(.5,target,'rope'),'weak');assert.equal(b.strike(1,target,'rope',{player}),'pulled');assert.equal(b.phase,'pulling');
  advance(b,.64);assert.equal(b.phase,'pulling');until(b,'pulled');assert.ok(b.canAssist(target));
  assert.ok(Math.abs(b.position.y-2.6)<1e-8);assert.equal(b.strike(1,target,'rope'),'tethered');assert.equal(b.elapsed,0);
  advance(b,4.99);assert.equal(b.phase,'pulled');assert.equal(b.strike(1,target,'rope'),'tethered');advance(b,.02);assert.equal(b.phase,'ascend');assert.equal(b.ropeAnchor,null);
});

test('airborne arrows do low damage, grounded weak point arrows do full damage',()=>{
  const b=new Dafeng(),target={kind:'weak'};assert.equal(b.strike(1,target),'graze');assert.equal(b.hp,5.85);
  until(b,'low');b.strike(1,target,'rope');until(b,'pulled');assert.equal(b.strike(1,{kind:'body'}),'armored');
  assert.equal(b.strike(1,target),'hit');assert.equal(b.hp,4.85);
});

test('pause freezes both bosses, reset clears phase, health, warnings and ropes',()=>{
  for(const b of [new Jiuying(),new Dafeng()]){
    until(b,b.id==='jiuying'?'active':'telegraph');advance(b,.3);const before=JSON.stringify(b);b.tick(0,player);assert.equal(JSON.stringify(b),before);
    b.takeDamage(1);b.reset();assert.equal(b.hp,b.maxHp);assert.equal(b.phase,'intro');assert.deepEqual(b.warnings,[]);
    if(b.id==='jiuying'){assert.equal(b.round,1);assert.equal(b.headsBroken,0);assert.ok(b.activeHeads.every(h=>h.hp===2));}else assert.equal(b.ropeAnchor,null);
  }
});

test('rope has a slower heavier trajectory, default arrows retain their existing gravity',()=>{
  const p={x:0,y:10,z:0},q={...p},v={x:0,y:0,z:62},w={...v};integrateArrow(p,v,1);integrateArrow(q,w,1,ARROW_TYPES.rope.gravity);
  assert.equal(p.y,7.9);assert.equal(q.y,5.25);assert.ok(arrowSpeed(1,'rope')<arrowSpeed(1));assert.ok(ARROW_TYPES.rope.cooldown<DAFENG.pulled);
});

test('actual visible head weak points remain in front of head armor and disable after death',()=>{
  const b=new Jiuying(),view=buildBossView(b.id);until(b,'active');
  for(const p of [player,{x:16,y:2.3,z:0},{x:-16,y:2.3,z:-8}]){
    updateBossView(view,b,1,p);
    for(const target of view.targets.filter(t=>t.kind==='weak')){
      const start=new THREE.Vector3(p.x,p.y,p.z),end=target.group.position.clone(),hits=view.targets.filter(t=>t.headIndex===target.headIndex).map(t=>({t,at:segmentSphere(start,end,t.group.position,t.radius)})).filter(h=>h.at!==null).sort((a,b)=>a.at-b.at);
      assert.equal(hits[0].t.kind,'weak');
    }
  }
  b.strike(1,{kind:'weak',headIndex:0});b.strike(1,{kind:'weak',headIndex:0});updateBossView(view,b,2,player);assert.ok(view.targets.filter(t=>t.headIndex===0).every(t=>!t.active));
});

// End-to-end rule/view simulation: no direct damage, teleport, or forced phase changes.
for(const id of ['jiuying','dafeng'])test(`${id} can be defeated with gravity projectiles through its natural combat windows`,()=>{
  const b=createBoss(id),view=buildBossView(id),p=new THREE.Vector3(0,2.3,10),arrows=[];
  let nextShot=0,ropeReady=0,hits=0,tethers=0,shots=0;
  for(let time=0;time<180&&b.phase!=='defeated';time+=FIXED_STEP){
    b.tick(FIXED_STEP,p,{invulnerable:true});updateBossView(view,b,time,p);
    let target=null,type='normal';
    if(id==='jiuying')target=view.targets.find(t=>b.canAssist(t)&&b.activeHeads[t.headIndex].timer<b.activeHeads[t.headIndex].duration-.5);
    else if(b.phase==='low'&&b.remaining>1&&time>=ropeReady){target=view.targets[0];type='rope';}
    else if(b.phase==='pulled'&&b.remaining>.5)target=view.targets[0];
    if(target&&time>=nextShot){
      const position=p.clone(),point=target.group.position.clone();const flight=point.distanceTo(position)/arrowSpeed(1,type);
      if(type==='rope'){point.x+=b.velocity.x*flight;point.z+=b.velocity.z*flight;}
      point.y+=.5*ARROW_TYPES[type].gravity*flight*flight;
      arrows.push({position,velocity:point.sub(position).normalize().multiplyScalar(arrowSpeed(1,type)),type,age:0});shots++;
      nextShot=time+1.6;if(type==='rope')ropeReady=time+ARROW_TYPES.rope.cooldown;
    }
    for(let i=arrows.length-1;i>=0;i--){const a=arrows[i],before=a.position.clone();a.age+=FIXED_STEP;integrateArrow(a.position,a.velocity,FIXED_STEP,ARROW_TYPES[a.type].gravity);
      const hit=view.targets.filter(t=>t.active!==false).map(t=>({t,at:segmentSphere(before,a.position,t.group.position,t.radius+.1)})).filter(h=>h.at!==null).sort((x,y)=>x.at-y.at)[0];
      if(hit){const outcome=b.strike(1,hit.t,a.type,{player:p});if(outcome==='pulled')tethers++;if(['hit','head-broken','round','defeated'].includes(outcome))hits++;arrows.splice(i,1);}
      else if(a.age>3)arrows.splice(i,1);
    }
  }
  assert.equal(b.phase,'defeated',`${id}: ${b.hp} HP, ${shots} shots, ${hits} damaging hits, ${tethers} pulls`);
  assert.equal(hits,id==='jiuying'?12:6);if(id==='dafeng')assert.ok(tethers>=2);
});
