import test from 'node:test';
import assert from 'node:assert/strict';
import {Campaign,REGIONS,regionAt,regionOrigin,toLocal,toWorld,isVillage,nearbyNpc,canFire,readSave,writeSave,SAVE_KEY} from '../src/campaign.js';

test('regional coordinate adapters keep hit points and warnings on their physical road destination',()=>{
  for(const r of REGIONS){const origin=regionOrigin(r);assert.deepEqual(toWorld({x:0,y:.36,z:-3},origin),{x:r.x,y:.36,z:r.z});const p={x:r.x+8,y:2.3,z:r.z-4};assert.deepEqual(toWorld(toLocal(p,origin),origin),p);assert.equal(regionAt(p)?.id,r.id);}
  assert.equal(regionAt({x:0,z:0}),null);
  const r=REGIONS[0],edge={x:r.x+32,z:r.z};assert.equal(regionAt(edge),null);assert.equal(regionAt(edge,r.id)?.id,r.id);assert.equal(regionAt({x:r.x+37,z:r.z},r.id),null);
});
test('village and dialogue ranges differ and crossing the safe edge is explicit',()=>{
  assert.equal(isVillage({x:25,z:0}),true);assert.equal(isVillage({x:25.1,z:0}),false);
  assert.equal(nearbyNpc({x:-6,z:2})?.id,'elder');assert.equal(nearbyNpc({x:0,z:7}),null);
});
test('completed kills report exactly once; death and save/reload preserve progress',()=>{
  const c=new Campaign();c.prologueDone=true;assert.equal(c.slay('zaochi'),true);assert.equal(c.slay('zaochi'),false);
  assert.deepEqual(c.talk('hunter'),[]);assert.deepEqual(c.talk('elder'),['zaochi']);assert.deepEqual(c.talk('elder'),[]);
  c.recordSun(4);c.health=1;c.respawn();assert.equal(c.health,105);assert.equal(c.quests.zaochi.reported,true);
  c.checkpoint({x:105,z:-60},.7,.3);let saved;const storage={setItem(k,v){assert.equal(k,SAVE_KEY);saved=v;},getItem(){return saved;}};
  assert.ok(writeSave(storage,c));const restored=readSave(storage);assert.deepEqual(restored.fallen,[4]);assert.equal(restored.slainCount,1);assert.equal(restored.position.x,105);assert.equal(restored.health,105);
});
test('reporting a kill hands the guide the next standing beast',()=>{
  const c=new Campaign();c.prologueDone=true;
  c.talk('elder');assert.equal(c.waypointId,'zaochi');assert.equal(c.nextRegion.id,'zaochi');
  c.slay('zaochi');assert.equal(c.waypointId,'village');
  assert.deepEqual(c.talk('elder'),['zaochi']);assert.equal(c.waypointId,'jiuying');assert.equal(c.nextRegion.id,'jiuying');
  c.slay('jiuying');c.talk('elder');assert.equal(c.waypointId,'dafeng');
  c.slay('dafeng');c.talk('elder');assert.equal(c.waypointId,'village');assert.equal(c.nextRegion,null);
});
test('only three beasts plus nine unique suns unlock the plaza finale',()=>{
  const c=new Campaign();REGIONS.forEach(r=>c.slay(r.id));for(let i=0;i<8;i++)c.recordSun(i);assert.equal(c.ready,false);
  c.recordSun(7);assert.equal(c.fallen.length,8);c.recordSun(9);assert.equal(c.ready,true);assert.equal(c.recordSun(8),false);assert.equal(c.maxHealth,145);assert.equal(c.drawMultiplier,1.405);
});
test('corrupt storage and incomplete ending data recover without injecting rewards',()=>{
  assert.equal(readSave({getItem(){return '{broken';}}),null);assert.equal(readSave({getItem(){throw Error('storage unavailable');}}),null);
  const c=new Campaign({version:1,quests:{zaochi:{reported:true}},fallen:[1,1,-1,2.2,'2',11],completed:true,position:{x:Infinity,z:0},stats:{shots:2,hits:99,elapsed:-10}});
  assert.deepEqual(c.fallen,[1]);assert.equal(c.quests.zaochi.reported,false);assert.equal(c.completed,false);assert.deepEqual(c.position,{x:0,y:2.3,z:7});assert.equal(c.stats.hits,2);assert.equal(c.stats.elapsed,0);
  assert.equal(writeSave({setItem(){throw Error('quota');}},c),false);
});
test('combat gate blocks arrows during heaven, fall, landing, map, pause, death and finale',()=>{
  const normal={screen:'playing',state:'explore',landing:2,health:100};assert.equal(canFire(normal),true);
  for(const state of ['heaven','falling','ending'])assert.equal(canFire({...normal,state}),false);
  for(const screen of ['menu','map','dialog','paused','complete'])assert.equal(canFire({...normal,screen}),false);
  assert.equal(canFire({...normal,endingActive:true}),false);assert.equal(canFire({...normal,health:0}),false);assert.equal(canFire({...normal,landing:.8}),false);
});
