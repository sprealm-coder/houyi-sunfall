import test from 'node:test';
import assert from 'node:assert/strict';
import {ZaochiEncounter,BOSS,separateFromBoss} from '../src/boss.js';

const player={x:0,z:12};
function until(boss,phase,target=player,opts={}){const events=[];for(let i=0;i<3000&&boss.phase!==phase;i++)events.push(...boss.update(1/120,target,opts));assert.equal(boss.phase,phase);return events;}

test('telegraph locks once; charge does not track a sidestepping player',()=>{
  const boss=new ZaochiEncounter();until(boss,'windup');const end={...boss.end};
  until(boss,'charge',{x:10,z:12});assert.deepEqual(boss.end,end);
  const events=until(boss,'recover',{x:10,z:12});assert.ok(!events.includes('damage'));assert.deepEqual(boss.position,end);
});
test('swept charge hits only once, and a timed dodge or practice suppresses damage',()=>{
  for(const invulnerable of [false,true]){
    const boss=new ZaochiEncounter();until(boss,'charge');
    const events=[];for(let i=0;i<20;i++)events.push(...boss.update(.1,player,{invulnerable}));
    assert.equal(events.filter(e=>e===(invulnerable?'evaded':'damage')).length,1);
    assert.equal(events.filter(e=>e===(invulnerable?'damage':'evaded')).length,0);
  }
});
test('only a charged weak point hit during recovery can damage or defeat the boss',()=>{
  const boss=new ZaochiEncounter();assert.equal(boss.strike(1),'armored');until(boss,'recover',{x:10,z:12});
  assert.equal(boss.strike(1,'body'),'armored');assert.equal(boss.strike(.4),'weak');assert.equal(boss.hp,BOSS.health);
  for(let i=0;i<BOSS.health;i++)assert.equal(boss.strike(1),i===BOSS.health-1?'defeated':'hit');
  assert.equal(boss.hp,0);assert.equal(boss.strike(1),'ignored');assert.deepEqual(boss.update(20,player),[]);
});
test('recovery gives a full draw window, then the guard returns and the loop repeats',()=>{
  const boss=new ZaochiEncounter();until(boss,'recover');boss.update(1.1,player);assert.ok(boss.vulnerable);assert.ok(boss.recoveryRemaining>3);
  until(boss,'retreat');assert.equal(boss.strike(1),'armored');until(boss,'windup',{x:8,z:10});assert.equal(boss.cycles,2);assert.ok(boss.end.x>0);
});
test('charge endpoints stay inside the arena including a player on its boundary',()=>{
  for(const target of [{x:23,z:-3},{x:-23,z:-3},{x:0,z:20},{x:0,z:-26},{x:0,z:-13}]){
    const boss=new ZaochiEncounter();until(boss,'windup',target);
    assert.ok(Number.isFinite(boss.chargeSeconds));assert.ok(boss.chargeSeconds>0);
    assert.ok(Math.hypot(boss.end.x,boss.end.z+3)<=BOSS.arenaRadius+.00001);
  }
});
test('pause freezes encounter, and reset removes health loss and attack state',()=>{
  const boss=new ZaochiEncounter();until(boss,'recover');boss.strike(1);const state=JSON.stringify(boss);
  assert.deepEqual(boss.update(0,player),[]);assert.equal(JSON.stringify(boss),state);
  boss.reset();assert.equal(boss.hp,BOSS.health);assert.equal(boss.phase,'intro');assert.equal(boss.cycles,0);assert.equal(boss.attackHit,false);
});
test('a retreating body slides a player aside instead of carrying them across the arena',()=>{
  const boss=new ZaochiEncounter(),player={x:0,z:10};until(boss,'retreat',player);
  for(let i=0;i<350&&boss.phase==='retreat';i++){
    boss.update(1/120,player);const corrected=separateFromBoss(boss,player);if(corrected)Object.assign(player,corrected);
    assert.ok(Math.hypot(player.x-boss.position.x,player.z-boss.position.z)>=3.4-.00001);
  }
  assert.equal(player.z,10);assert.ok(Math.abs(player.x)<=3.4+.00001);
  boss.phase='charge';assert.equal(separateFromBoss(boss,boss.position),null);
});
