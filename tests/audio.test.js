import test from 'node:test';
import assert from 'node:assert/strict';
import {Soundscape} from '../src/audio.js';

function audioFixture(){
  const nodes=[],param=()=>({value:0,setTargetAtTime(){}});
  const make=kind=>{const node={kind,connections:[],gain:param(),frequency:param(),Q:param(),delayTime:param(),playbackRate:param(),connect(other){this.connections.push(other);},disconnect(){this.disconnected=true;},start(when,offset){this.offset=offset;},stop(){this.stopped=true;}};nodes.push(node);return node;};
  const sound=new Soundscape();sound.context={currentTime:10,sampleRate:1000,createBuffer(channels,length){return {getChannelData:()=>new Float32Array(length)};}};
  for(const method of ['createGain','createBiquadFilter','createDelay','createConvolver','createBufferSource'])sound.context[method]=()=>make(method);
  sound.voiceGain=make('createGain');sound.ambient=make('createGain');sound.windFilter=make('createBiquadFilter');sound.rumbleGain=make('createGain');
  return {sound,nodes};
}
test('emperor uses filtered reverb and echo; inner voice stays dry and close',()=>{
  const emperor=audioFixture();emperor.sound.voiceChain('emperor');
  assert.equal(emperor.nodes.filter(n=>n.kind==='createConvolver').length,1);
  assert.equal(emperor.nodes.filter(n=>n.kind==='createDelay').length,2);
  assert.ok(emperor.nodes.some(n=>n.type==='lowpass'&&n.frequency.value===1450));
  const inner=audioFixture();inner.sound.voiceChain('landing');
  assert.equal(inner.nodes.filter(n=>n.kind==='createConvolver'||n.kind==='createDelay').length,0);
  assert.ok(inner.nodes.some(n=>n.type==='lowpass'&&n.frequency.value===2100));
});
test('pausing flushes voice effects and resumes at the rate-adjusted offset',()=>{
  const {sound}=audioFixture();sound.voiceBuffers.emperor={duration:20};sound.playNarration('emperor');
  const original=sound.voice.source,chain=sound.voice.chain;let disposed=false;const dispose=chain.dispose;chain.dispose=()=>{disposed=true;dispose();};
  sound.context.currentTime=12;sound.quiet(true);assert.equal(original.stopped,true);assert.ok(disposed);assert.equal(sound.voice.offset,2*sound.voiceRate('emperor'));
  sound.quiet(false);assert.notEqual(sound.voice.source,original);assert.equal(sound.voice.source.offset,1.68);
  const resumed=sound.voice.source;sound.cancelNarration();assert.equal(resumed.stopped,true);assert.equal(sound.voice,null);
});
test('resuming after a voice ends does not replay the sentence',()=>{
  const {sound}=audioFixture();sound.voiceBuffers.landing={duration:5};sound.playNarration('landing');sound.voice.source.onended();
  sound.quiet(true);sound.quiet(false);assert.equal(sound.voice.source,null);assert.equal(sound.voice.ended,true);
});
