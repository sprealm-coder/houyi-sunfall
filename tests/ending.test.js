import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Ending,ENDING_SCRIPT} from '../src/ending.js';
import {SCRIPT} from '../src/story.js';
import {Soundscape} from '../src/audio.js';

const ready={bossesDefeated:3,fallenSuns:9};
const plaza={x:0,z:0};
function start(){const ending=new Ending();assert.equal(ending.start(ready,plaza),true);return ending;}
function until(ending,phase,{holding=false}={}){
  const events=[];
  for(let i=0;i<18000&&ending.phase!==phase;i++)events.push(...ending.tick(1/120,{holding}));
  assert.equal(ending.phase,phase);return events;
}

test('mercy ending requires all three beasts, nine fallen suns and a return to the plaza',()=>{
  const ending=new Ending();
  for(const progress of [{bossesDefeated:2,fallenSuns:9},{bossesDefeated:3,fallenSuns:8},{bossesDefeated:3,fallenSuns:10}])assert.equal(ending.start(progress,plaza),false);
  assert.equal(ending.start(ready,{x:7,z:0}),false);
  assert.equal(ending.start(ready,{x:NaN,z:0}),false);
  assert.equal(ending.start(ready,{x:0,z:6}),true);
  assert.equal(ending.start(ready,plaza),false);
});

test('ending preserves all supplied words including the epilogue six beasts',()=>{
  assert.equal(ENDING_SCRIPT.finaleHouyi.text,'拉满弓弦的一瞬，我却听到了它微弱的哀鸣。');
  assert.equal(ENDING_SCRIPT.finaleJinwu.text,'杀了我，天地将陷入永夜。万物不活。');
  assert.equal(ENDING_SCRIPT.epilogue.text,'我是羿。我曾射落过九个太阳，诛杀过六头凶兽。但我这辈子做过最正确的决定，是留下了最后一个。');
  assert.equal(SCRIPT.elder.text,'畴华之野有凿齿作乱，少侠速去。');
  assert.equal(SCRIPT.hunter.text,'凶水有九婴，青丘有大风，你要小心天上的烈日。');
});

test('holding draws only for the cinematic and cannot authorize an arrow',()=>{
  const ending=start();until(ending,'aim');
  ending.tick(.4,{holding:true});assert.ok(ending.cinematicDraw>=.49&&ending.cinematicDraw<=.51);
  ending.tick(.01,{holding:false});assert.equal(ending.cinematicDraw,0);
  const events=ending.tick(.8,{holding:true});assert.equal(ending.phase,'houyi');
  assert.ok(events.some(event=>event.type==='line'&&event.key==='finaleHouyi'));
  while(!ending.finished){assert.equal(ending.shotAllowed,false);assert.ok(!ending.tick(.25,{holding:true}).some(event=>event.type==='shoot'));}
  assert.equal(ending.shotAllowed,false);assert.equal(ending.active,false);
});

test('inaction completes the whole mercy sequence once, with no input softlock',()=>{
  const ending=start();const events=until(ending,'complete');
  assert.deepEqual(events.filter(event=>event.type==='line').map(event=>event.key),['finaleHouyi','finaleJinwu','epilogue']);
  assert.equal(events.filter(event=>event.type==='drop-bow').length,1);
  assert.equal(events.filter(event=>event.type==='complete').length,1);
  assert.equal(ending.bowDropped,true);assert.equal(ending.renewal,1);assert.equal(ending.blackOpacity,1);
  assert.deepEqual(ending.tick(100),[]);
});

test('slower decoded audio extends narration and epilogue reading time',()=>{
  const ending=start();ending.setVoiceDurations({finaleHouyi:14,finaleJinwu:18,epilogue:30});
  until(ending,'houyi',{holding:true});ending.tick(14);assert.equal(ending.phase,'houyi');
  until(ending,'jinwu');ending.tick(18);assert.equal(ending.phase,'jinwu');
  until(ending,'epilogue');ending.tick(30);assert.equal(ending.phase,'epilogue');
  ending.tick(.7);assert.equal(ending.phase,'complete');
});

test('pausing freezes narration, aim hold and drop; reset restores the playable bow contract',()=>{
  const ending=start();until(ending,'aim');ending.tick(.4,{holding:true});
  const state=JSON.stringify(ending);assert.deepEqual(ending.tick(0,{holding:true}),[]);assert.equal(JSON.stringify(ending),state);
  assert.deepEqual(ending.tick(NaN),[]);assert.deepEqual(ending.tick(-5),[]);
  until(ending,'lower',{holding:true});ending.tick(.5);assert.equal(ending.bowDropped,false);ending.tick(0);assert.equal(ending.bowDropped,false);
  ending.reset();assert.equal(ending.phase,'inactive');assert.equal(ending.shotAllowed,true);assert.equal(ending.bowDropped,false);
  assert.equal(ending.blackOpacity,0);assert.equal(ending.renewal,0);assert.equal(ending.cinematicDraw,0);
  assert.equal(ending.start(ready,plaza),true);
});

test('renewal and fade happen in order and coarse clocks preserve all one-shot events',()=>{
  const ending=start();until(ending,'renewal');
  assert.equal(ending.blackOpacity,0);assert.ok(ending.renewal<.01);
  ending.tick(2.5);assert.ok(ending.renewal>.49&&ending.renewal<.51);assert.equal(ending.blackOpacity,0);
  until(ending,'black');assert.equal(ending.renewal,1);ending.tick(.75);assert.ok(ending.blackOpacity>.49&&ending.blackOpacity<.52);
  const coarse=start();const events=coarse.tick(300,{holding:true});assert.equal(coarse.phase,'complete');
  assert.equal(events.filter(event=>event.type==='drop-bow').length,1);assert.equal(events.filter(event=>event.type==='line').length,3);
});

test('all dialogue entries have real local PCM WAV assets and timing uses their playback rate',()=>{
  const sound=new Soundscape();
  for(const [key,line] of Object.entries(SCRIPT)){
    // Audio paths are release-relative ("audio/x.wav"), so resolve them against public/.
    const wav=readFileSync(new URL(`../public/${line.audio.replace(/^\/+/, '')}`,import.meta.url));
    assert.equal(wav.toString('ascii',0,4),'RIFF',key);assert.equal(wav.toString('ascii',8,12),'WAVE',key);
    let cursor=12,bytesPerSecond=0,sampleBytes=0;
    while(cursor+8<=wav.length){const tag=wav.toString('ascii',cursor,cursor+4),size=wav.readUInt32LE(cursor+4);if(tag==='fmt ')bytesPerSecond=wav.readUInt32LE(cursor+16);if(tag==='data')sampleBytes=size;cursor+=8+size+(size%2);}
    assert.ok(sampleBytes>0&&bytesPerSecond>0,key);sound.voiceBuffers[key]={duration:sampleBytes/bytesPerSecond};
  }
  const durations=sound.voiceDurations(),ending=start();ending.setVoiceDurations(durations);
  for(const [phase,key] of [['houyi','finaleHouyi'],['jinwu','finaleJinwu'],['epilogue','epilogue']])assert.ok(ending.durations[phase]>=durations[key]+.65,key);
});
