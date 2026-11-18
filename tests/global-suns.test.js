import test from 'node:test';
import assert from 'node:assert/strict';
import {GlobalSunManager,Jinwu,SUN_POSITIONS,SOLAR,JINWU} from '../src/global-suns.js';

const field={x:70,y:2.3,z:40},weak={kind:'weak'};
function advanceUntil(manager,predicate,{player=field,limit=30,invulnerable=false}={}){
  const events=[];for(let elapsed=0;elapsed<limit&&!predicate();elapsed+=.05)events.push(...manager.tick(.05,player,{invulnerable}));
  assert.ok(predicate(),'expected state reached within time limit');return events;
}
function kill(manager,index,player=field){for(let i=0;i<JINWU.health;i++)manager.strikeBird(index,1,weak,'normal',player);}

test('ten fixed suns cover the world; persistence validates and retains at least one',()=>{
  const manager=new GlobalSunManager({fallen:[0,0,1,2,3,4,5,6,7,8,9,-1,'3',Infinity]});
  assert.equal(SUN_POSITIONS.length,10);assert.equal(manager.suns.length,10);assert.ok(manager.fallenCount<=9);
  assert.ok(SUN_POSITIONS.some(p=>p.x>100)&&SUN_POSITIONS.some(p=>p.x<-100));
  assert.ok(SUN_POSITIONS.some(p=>p.z>100)&&SUN_POSITIONS.some(p=>p.z<-100));
  assert.deepEqual(new GlobalSunManager({fallen:null}).serialize(),[]);
  assert.equal(new GlobalSunManager().remaining,10);
});

test('only a fully charged wilderness shot awakens a sun; no fixed tenth index',()=>{
  const manager=new GlobalSunManager();
  assert.equal(manager.awaken(9,.97,field),'weak');assert.equal(manager.awaken(9,1,{x:0,z:0}),'safe');
  assert.equal(manager.awaken(9,1,field,{safe:true}),'safe');assert.equal(manager.awaken(9,1,field),'awakened');
  assert.equal(manager.awaken(9,1,field),'ignored');assert.equal(manager.remaining,10);assert.equal(manager.fallenCount,0);
  const bird=manager.activeBirds[0];assert.equal(bird.boss.phase,'descending');
  assert.deepEqual({x:bird.boss.position.x+bird.origin.x,y:bird.boss.position.y,z:bird.boss.position.z+bird.origin.z},SUN_POSITIONS[9]);
});

test('multiple simultaneous awakenings reserve the final sky sun dynamically',()=>{
  const manager=new GlobalSunManager();
  for(let index=9;index>0;index--)assert.equal(manager.awaken(index,1,field),'awakened');
  assert.equal(manager.activeBirds.length,9);assert.equal(manager.awaken(0,1,field),'reserved');
  kill(manager,9);assert.equal(manager.awaken(0,1,field),'reserved');
  assert.equal(manager.remaining,9);assert.equal(manager.suns.filter(s=>s.state==='sky').length,1);
});

test('bird death alone cools the world, grants an upgrade, and emits one reward',()=>{
  const manager=new GlobalSunManager();manager.awaken(2,1,field);
  assert.equal(manager.strikeBird(2,.6,weak,'normal',field),'weak');
  assert.equal(manager.strikeBird(2,1,{kind:'body'},'normal',field),'armored');
  assert.equal(manager.strikeBird(2,1,weak,'normal',field),'hit');assert.equal(manager.fallenCount,0);
  assert.equal(manager.strikeBird(2,1,weak,'normal',field),'hit');
  assert.equal(manager.strikeBird(2,1,weak,'normal',field),'defeated');
  assert.equal(manager.strikeBird(2,1,weak,'normal',field),'ignored');
  assert.equal(manager.fallenCount,1);assert.equal(manager.remaining,9);assert.ok(manager.heat<1);
  assert.deepEqual(manager.upgrade,{maxHealthBonus:5,drawMultiplier:1.045});
  assert.equal(manager.tick(.01,field).filter(e=>e.type==='sun-fallen').length,1);
  assert.equal(manager.tick(.01,field).filter(e=>e.type==='sun-fallen').length,0);
  assert.deepEqual(new GlobalSunManager({fallen:manager.serialize()}).fallenIndices,[2]);
});

test('solar red circle locks its location and resolves exactly once after two seconds',()=>{
  const manager=new GlobalSunManager({random:()=>.45});
  const events=advanceUntil(manager,()=>manager.solarWarnings.length>0);
  assert.equal(events.filter(e=>e.type==='warning'&&e.source==='solar').length,1);
  const warning=manager.solarWarnings[0];assert.equal(warning.radius,3.5);assert.equal(warning.sunIndex,4);
  assert.deepEqual(warning.origin,{x:field.x,z:field.z});
  const moved={x:field.x+12,z:field.z};manager.tick(.5,moved);
  assert.deepEqual(manager.solarWarnings[0].origin,warning.origin);
  assert.equal(manager.tick(1.45,field).filter(e=>e.type==='damage').length,0);
  const impact=manager.tick(.1,field);assert.equal(impact.filter(e=>e.type==='impact').length,1);
  assert.equal(impact.find(e=>e.type==='damage').damage,SOLAR.damage);
  assert.equal(manager.tick(.5,field).filter(e=>e.type==='damage').length,0);assert.equal(manager.solarWarnings.length,0);
});

test('moving out of solar warning avoids damage; roll invulnerability emits evaded',()=>{
  for(const invulnerable of [false,true]){
    const manager=new GlobalSunManager();advanceUntil(manager,()=>manager.solarWarnings.length>0);
    const events=manager.tick(SOLAR.telegraph+.05,invulnerable?field:{x:95,z:40},{invulnerable});
    assert.equal(events.filter(e=>e.type==='damage').length,0);
    assert.equal(events.filter(e=>e.type==='evaded').length,invulnerable?1:0);
  }
});

test('village entry cancels all hazards and recalls active birds without erasing kills',()=>{
  const manager=new GlobalSunManager();manager.awaken(1,1,field);kill(manager,1);manager.awaken(2,1,field);
  advanceUntil(manager,()=>manager.solarWarnings.length>0);
  const events=manager.tick(.1,{x:0,z:0});
  assert.equal(events.filter(e=>e.type==='sun-recalled').length,1);assert.equal(manager.activeBirds.length,0);
  assert.equal(manager.warnings.length,0);assert.equal(manager.suns[2].state,'sky');assert.deepEqual(manager.fallenIndices,[1]);
  assert.equal(manager.tick(40,{x:0,z:0}).filter(e=>e.type==='damage').length,0);
  assert.equal(manager.awaken(2,1,field),'awakened');assert.equal(manager.activeBirds[0].boss.hp,3);
  assert.deepEqual(new GlobalSunManager({fallen:manager.serialize()}).suns.map(s=>s.state).filter(s=>s==='jinwu'),[]);
});

test('pause and disabled world simulation preserve pending events and exact state',()=>{
  const manager=new GlobalSunManager();manager.awaken(0,1,field);
  const before=JSON.stringify(manager.diagnostics());
  assert.deepEqual(manager.tick(0,{x:0,z:0}),[]);assert.deepEqual(manager.tick(10,field,{enabled:false}),[]);
  assert.equal(JSON.stringify(manager.diagnostics()),before);
  assert.equal(manager.tick(.01,field).filter(e=>e.type==='sun-awakened').length,1);
});

test('Jinwu dive warnings and impact events share world coordinates away from the altar',()=>{
  const manager=new GlobalSunManager();manager.awaken(0,1,field);
  const session=manager.activeBirds[0];advanceUntil(manager,()=>session.boss.phase==='telegraph');
  const warning=manager.warnings.find(w=>w.source==='jinwu');
  assert.deepEqual(warning.origin,{x:field.x,z:field.z});
  const events=advanceUntil(manager,()=>session.boss.phase==='low');
  const impact=events.find(e=>e.type==='impact'&&e.source==='jinwu');
  assert.equal(impact.position.x,warning.origin.x);assert.equal(impact.position.z,warning.origin.z);
  assert.equal(events.find(e=>e.type==='damage'&&e.source==='jinwu').damage,20);
  assert.ok(manager.solarWarnings.length>0||events.some(e=>e.source==='solar'),'global attacks continue during bird combat');
});

test('Jinwu can be tethered at low altitude and takes meaningful weak-point damage in flight',()=>{
  const manager=new GlobalSunManager();manager.awaken(0,1,field);const boss=manager.activeBirds[0].boss;
  assert.ok(boss instanceof Jinwu);assert.equal(manager.strikeBird(0,1,weak,'rope',field),'wind-guard');
  advanceUntil(manager,()=>boss.phase==='orbit');assert.equal(manager.strikeBird(0,1,weak,'normal',field),'hit');assert.equal(boss.hp,2);
  advanceUntil(manager,()=>boss.phase==='low');assert.equal(manager.strikeBird(0,1,weak,'rope',field),'pulled');
  advanceUntil(manager,()=>boss.phase==='pulled');assert.ok(boss.canAssist(weak));
  assert.equal(manager.strikeBird(0,1,weak,'normal',field),'hit');assert.equal(boss.hp,1);
});

test('walking away never slides a locked bird warning or its rope anchor',()=>{
  const manager=new GlobalSunManager();manager.awaken(0,1,field);const session=manager.activeBirds[0];
  advanceUntil(manager,()=>session.boss.phase==='telegraph');
  const origin={...session.origin},warning={...manager.warnings.find(w=>w.source==='jinwu').origin};
  manager.tick(.5,{x:170,z:130});assert.deepEqual(session.origin,origin);
  assert.deepEqual(manager.warnings.find(w=>w.source==='jinwu').origin,warning);
});

test('nine completed birds leave one unrewarded living sun through reload',()=>{
  const manager=new GlobalSunManager();
  for(let index=9;index>0;index--){assert.equal(manager.awaken(index,1,field),'awakened');kill(manager,index);}
  assert.equal(manager.fallenCount,9);assert.equal(manager.remaining,1);assert.equal(manager.heat,0);
  assert.equal(manager.awaken(0,1,field),'reserved');assert.equal(manager.activeBirds.length,0);
  const restored=new GlobalSunManager({fallen:manager.serialize()});assert.equal(restored.remaining,1);
  assert.equal(restored.awaken(0,1,field),'reserved');assert.equal(restored.tick(.1,field).filter(e=>e.type==='sun-fallen').length,0);
});
