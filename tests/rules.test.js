import test from 'node:test';
import assert from 'node:assert/strict';
import {segmentSphere,createRun,strikeSun,strikeTarget,chargeAt,arrowSpeed,integrateArrow} from '../src/rules.js';

test('fast arrows hit targets between frames and ignore targets behind them',()=>{
  assert.equal(segmentSphere({x:0,y:0,z:0},{x:0,y:0,z:-20},{x:0,y:0,z:-10},2),.4);
  assert.equal(segmentSphere({x:0,y:0,z:0},{x:0,y:0,z:-20},{x:0,y:0,z:10},2),null);
  assert.equal(segmentSphere({x:0,y:0,z:0},{x:0,y:0,z:-20},{x:5,y:0,z:-10},2),null);
});
test('arrows born inside a collider hit without dividing by zero',()=>{
  assert.equal(segmentSphere({x:0,y:0,z:0},{x:0,y:0,z:0},{x:0,y:0,z:0},2),0);
  assert.equal(segmentSphere({x:3,y:0,z:0},{x:3,y:0,z:0},{x:0,y:0,z:0},2),null);
});
test('trial targets count once and cannot be hit during sun challenge',()=>{
  const run=createRun(); assert.ok(strikeTarget(run,0)); assert.equal(strikeTarget(run,0),false);
  run.phase='suns'; assert.equal(strikeTarget(run,1),false); assert.equal(run.hits,1);
});
test('nine suns require charged hits, preserve the tenth and end the game',()=>{
  const run=createRun('suns');
  assert.equal(strikeSun(run,0,.4),'weak'); assert.equal(run.suns[0].hp,2);
  assert.equal(strikeSun(run,9,1),'reserved');
  for(let i=0;i<9;i++) { assert.equal(strikeSun(run,i,1),'cracked'); assert.equal(strikeSun(run,i,1),'fallen'); }
  assert.equal(run.phase,'won'); assert.equal(run.fallen,9); assert.equal(run.hits,18);
  assert.equal(run.suns[9].fallen,false); assert.equal(strikeSun(run,9,1),'ignored');
  assert.equal(strikeSun(run,0,1),'ignored');
});
test('projectile path stays the same at different rendering rates',()=>{
  const p1={x:0,y:2,z:0},v1={x:1,y:5,z:-140};
  const p2={...p1},v2={...v1}; integrateArrow(p1,v1,1);
  for(let i=0;i<120;i++) integrateArrow(p2,v2,1/120);
  for(const axis of ['x','y','z']) assert.ok(Math.abs(p1[axis]-p2[axis])<1e-9);
});
test('draw strength and speed have finite bounded values',()=>{
  assert.equal(chargeAt(-1),0); assert.equal(chargeAt(50),1);
  assert.equal(arrowSpeed(0),48); assert.equal(arrowSpeed(2),150);
});
