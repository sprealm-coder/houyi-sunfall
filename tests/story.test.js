import test from 'node:test';
import assert from 'node:assert/strict';
import {Prologue,GameState,SCRIPT,CLAIM_SECONDS,EQUIP_SECONDS,HEAVEN_EDGE,BASE_FOV,fallingFov} from '../src/story.js';
import {TransitionManager} from '../src/transition.js';

function tick(story,seconds,input={}){const events=[];for(let i=0;i<Math.ceil(seconds*120);i++)events.push(...story.update(1/120,input));return events;}
function atClaim(){const s=new Prologue();s.update(.01,{z:3});tick(s,16,{z:3});assert.equal(s.beat,'claim');return s;}

test('script preserves the three supplied lines exactly',()=>{
  assert.equal(SCRIPT.narrator.text,'十只金乌齐出。焦禾稼，杀草木，民无所食。');
  assert.equal(SCRIPT.emperor.text,'羿。携此彤弓素矰，下界，以扶下国。');
  assert.equal(SCRIPT.landing.text,'人间已成炼狱。先让这把弓，记住我的手。');
});
test('ceremony requires entering the central zone, not just waiting or pressing F',()=>{
  const s=new Prologue();assert.deepEqual(tick(s,30,{z:9,holding:true}),[]);assert.equal(s.hasBow,false);
  assert.deepEqual(s.update(.1,{x:4,z:3}),[]);assert.deepEqual(s.update(.1,{x:0,z:3}),['narrator']);
  assert.deepEqual(s.update(.1,{z:-10,holding:true}),[]);assert.equal(s.state,GameState.HEAVEN);
});
test('narration and offer fire once, and a short press cannot accept the bow',()=>{
  const s=new Prologue();const events=tick(s,16,{z:3,holding:false});
  assert.deepEqual(events,['narrator','offer','claim-ready']);
  tick(s,CLAIM_SECONDS*.5,{holding:true});s.update(.02,{holding:false});assert.equal(s.hold,0);assert.equal(s.hasBow,false);
});
test('claim, equip, forward step, and landing occur in the required order',()=>{
  const s=atClaim();assert.deepEqual(tick(s,CLAIM_SECONDS+.02,{holding:true}),['accept']);
  assert.equal(s.hasBow,false);assert.equal(s.movable,false);
  assert.deepEqual(tick(s,EQUIP_SECONDS+.02,{z:0}),['departure']);assert.equal(s.hasBow,true);
  assert.deepEqual(tick(s,5,{z:0}),[]);assert.equal(s.state,GameState.HEAVEN);
  assert.deepEqual(s.update(.01,{z:HEAVEN_EDGE-.1}),['fall']);assert.equal(s.state,GameState.FALLING);
  assert.equal(s.land(),true);assert.equal(s.state,GameState.EXPLORE);assert.equal(s.land(),false);
});
test('pause/reset cancels a partial hold and prevents stale scene transitions',()=>{
  const s=atClaim();tick(s,.5,{holding:true});s.cancelHold();assert.equal(s.claimProgress,0);
  const beat=s.beat;s.update(0,{holding:true,z:-20});assert.equal(s.beat,beat);
  s.reset();assert.equal(s.beat,'approach');assert.equal(s.hasBow,false);assert.equal(s.land(),false);
});
test('the next cue waits for a slower local voice clip',()=>{
  const s=new Prologue();s.setVoiceDurations({narrator:12,emperor:13});
  s.update(.1,{z:3});assert.deepEqual(tick(s,10,{z:3}),[]);assert.equal(s.beat,'narration');
  assert.deepEqual(tick(s,3,{z:3}),['offer']);
});
test('fade switches the scene exactly once at full black and can pause/reset',()=>{
  const el={style:{},dataset:{}};const fade=new TransitionManager(el);
  fade.startFall();assert.ok(el.style.opacity>0&&el.style.opacity<1);assert.equal(el.style.backgroundColor,'rgb(255, 255, 255)');
  fade.update(1);const frozen={...el.style};fade.update(0);assert.deepEqual(el.style,frozen);
  assert.equal(fade.update(1.1),'covered');assert.equal(el.style.backgroundColor,'rgb(0, 0, 0)');assert.equal(el.style.opacity,1);
  assert.equal(fade.update(5),null);fade.reveal();assert.equal(fade.update(1.6),'revealed');assert.equal(el.style.opacity,0);
  fade.startFall();fade.reset();assert.equal(fade.update(5),null);assert.equal(el.style.opacity,0);
});
test('idle claim reminder appears after ten seconds, clears on input, and respects pause',()=>{
  const s=atClaim();s.claimIdle=0;tick(s,9.9);assert.equal(s.needsClaimHint,false);s.update(0);assert.equal(s.needsClaimHint,false);
  tick(s,.2);assert.equal(s.needsClaimHint,true);s.update(.1,{holding:true});assert.equal(s.needsClaimHint,false);
  s.reset();assert.equal(s.needsClaimHint,false);
});
test('fall FOV accelerates quickly and returns before black; reduced motion stays steady',()=>{
  assert.equal(fallingFov(0),BASE_FOV);assert.equal(fallingFov(.22),98);assert.equal(fallingFov(1.6),BASE_FOV);
  assert.equal(fallingFov(.22,true),BASE_FOV);for(let t=0;t<3;t+=.01)assert.ok(fallingFov(t)>=75&&fallingFov(t)<=98);
});
