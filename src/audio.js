import {SCRIPT} from './story.js';

const innerVoices=new Set(['landing','hubLanding','finaleHouyi','epilogue']);
const divineVoices=new Set(['emperor','finaleJinwu']);

export class Soundscape {
  constructor(){this.context=null;this.muted=false;this.ambient=null;this.environment='earth';this.paused=false;this.voice=null;this.voiceBuffers={};}
  start(){
    if(!this.context){
      const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;
      this.context=new AC();this.master=this.context.createGain();this.master.gain.value=this.muted?0:.26;this.master.connect(this.context.destination);
      const size=this.context.sampleRate*3,buffer=this.context.createBuffer(1,size,this.context.sampleRate),data=buffer.getChannelData(0);let last=0;
      for(let i=0;i<size;i++){last=(last+(Math.random()*2-1)*.02)/1.02;data[i]=last*3;}
      this.noiseBuffer=buffer;
      const wind=this.context.createBufferSource();wind.buffer=buffer;wind.loop=true;const filter=this.context.createBiquadFilter();filter.type='lowpass';filter.frequency.value=360;const gain=this.context.createGain();gain.gain.value=.21;wind.connect(filter);filter.connect(gain);gain.connect(this.master);wind.start();
      this.ambient=gain;this.windFilter=filter;
      const rumble=this.context.createOscillator();rumble.frequency.value=47;this.rumbleGain=this.context.createGain();this.rumbleGain.gain.value=.015;rumble.connect(this.rumbleGain);this.rumbleGain.connect(this.master);rumble.start();
      this.voiceGain=this.context.createGain();this.voiceGain.gain.value=1.8;this.voiceGain.connect(this.master);
      this.voiceLoading=Promise.all(Object.entries(SCRIPT).map(async([key,line])=>{
        try{const response=await fetch(line.audio);if(!response.ok)throw new Error('Narration unavailable');this.voiceBuffers[key]=await this.context.decodeAudioData(await response.arrayBuffer());}
        catch{ /* The exact subtitle remains available if an audio device or file fails. */ }
      }));
    }
    this.context.resume();
  }
  toggle(){this.muted=!this.muted;if(this.master)this.master.gain.setTargetAtTime(this.muted?0:.26,this.context.currentTime,.1);return this.muted;}
  tone(freq,duration=.3,type='sine',volume=.3,slide=0){
    if(!this.context)return;const t=this.context.currentTime,o=this.context.createOscillator(),g=this.context.createGain();o.type=type;o.frequency.setValueAtTime(freq,t);if(slide)o.frequency.exponentialRampToValueAtTime(slide,t+duration);g.gain.setValueAtTime(.001,t);g.gain.exponentialRampToValueAtTime(volume,t+.015);g.gain.exponentialRampToValueAtTime(.001,t+duration);o.connect(g);g.connect(this.master);o.start(t);o.stop(t+duration+.03);
  }
  noise(duration,volume,frequency){if(!this.context)return;const t=this.context.currentTime,s=this.context.createBufferSource(),f=this.context.createBiquadFilter(),g=this.context.createGain();s.buffer=this.noiseBuffer;f.type='bandpass';f.frequency.value=frequency;g.gain.setValueAtTime(volume,t);g.gain.exponentialRampToValueAtTime(.001,t+duration);s.connect(f);f.connect(g);g.connect(this.master);s.start(t);s.stop(t+duration);}
  draw(){this.tone(120,.32,'triangle',.06,210);}
  release(charge){this.noise(.26,.9,1600);this.tone(190+charge*120,.20,'triangle',.3,70);}
  hit(){this.tone(740,.2,'sine',.4,320);this.noise(.15,.9,1100);}
  crack(){this.tone(110,.8,'triangle',.4,40);this.noise(.65,1.3,750);this.tone(520,.5,'sine',.25,260);}
  fall(){this.noise(2,1.5,200);this.tone(65,2.3,'sine',.6,23);setTimeout(()=>this.tone(220,1.4,'sine',.2),100);}
  damage(){this.noise(.5,.9,170);this.tone(70,.4,'triangle',.3,35);}
  dash(){this.noise(.3,.45,650);}
  ready(){this.tone(660,.3,'sine',.12);}
  win(){[220,277.18,329.63,440,554.36].forEach((f,i)=>setTimeout(()=>this.tone(f,2,'sine',.19),i*240));}
  setEnvironment(environment){this.environment=environment;this.applyEnvironment();}
  applyEnvironment(){
    if(!this.context)return;
    const falling=this.environment==='falling',heaven=this.environment==='heaven',wind=this.environment==='wind',water=this.environment==='water',t=this.context.currentTime;
    this.ambient.gain.setTargetAtTime(this.paused?.015:falling?.95:heaven?.09:wind?.48:water?.28:.21,t,.22);
    this.windFilter.frequency.setTargetAtTime(falling?1400:heaven?210:wind?900:water?240:360,t,.3);
    this.rumbleGain.gain.setTargetAtTime(this.paused?0:falling?.28:heaven?0:.018,t,.25);
  }
  voiceRate(key){return key==='emperor'?.84:key==='finaleJinwu'?.88:key==='epilogue'?.90:innerVoices.has(key)?.94:key==='elder'||key==='hunter'?.96:.93;}
  voiceDurations(){return Object.fromEntries(Object.entries(this.voiceBuffers).map(([key,b])=>[key,b.duration/this.voiceRate(key)]));}
  makeImpulse(){
    if(this.voiceImpulse)return this.voiceImpulse;
    const rate=this.context.sampleRate,length=Math.floor(rate*4.2),buffer=this.context.createBuffer(2,length,rate);
    for(let channel=0;channel<2;channel++){
      const samples=buffer.getChannelData(channel);let low=0;
      for(let i=0;i<length;i++){
        low=low*.92+(Math.random()*2-1)*.08;
        samples[i]=(low*.8+(Math.random()*2-1)*.12)*Math.pow(1-i/length,3.1);
      }
    }
    this.voiceImpulse=buffer;return buffer;
  }
  voiceChain(key){
    const ctx=this.context,nodes=[],make=method=>{const node=ctx[method]();nodes.push(node);return node;};
    const divine=divineVoices.has(key),inner=innerVoices.has(key),villager=key==='elder'||key==='hunter';
    const input=make('createBiquadFilter');input.type='highpass';input.frequency.value=divine?85:110;
    const lowpass=make('createBiquadFilter');lowpass.type='lowpass';lowpass.frequency.value=inner?2100:divine?3800:4600;lowpass.Q.value=.55;
    input.connect(lowpass);
    const dry=make('createGain');dry.gain.value=divine?.86:1;lowpass.connect(dry);dry.connect(this.voiceGain);
    if(!inner){
      const preDelay=make('createDelay');preDelay.delayTime.value=divine?.095:.025;
      const reverb=make('createConvolver');reverb.buffer=this.makeImpulse();
      const warmth=make('createBiquadFilter');warmth.type='lowpass';warmth.frequency.value=divine?1450:2400;
      const wet=make('createGain');wet.gain.value=divine?.48:villager?.035:.10;
      lowpass.connect(preDelay);preDelay.connect(reverb);reverb.connect(warmth);warmth.connect(wet);wet.connect(this.voiceGain);
      if(divine){
        const echo=make('createDelay');echo.delayTime.value=.29;
        const echoLow=make('createBiquadFilter');echoLow.type='lowpass';echoLow.frequency.value=1100;
        const feedback=make('createGain');feedback.gain.value=.22;
        const echoLevel=make('createGain');echoLevel.gain.value=.17;
        lowpass.connect(echo);echo.connect(echoLow);echoLow.connect(feedback);feedback.connect(echo);echoLow.connect(echoLevel);echoLevel.connect(this.voiceGain);
      }
    }
    return {input,dispose(){for(const node of nodes)node.disconnect();}};
  }
  playNarration(key){
    this.cancelNarration();if(!this.context)return;
    const voice={key,offset:0,source:null,startedAt:0};this.voice=voice;
    if(this.voiceBuffers[key])this.startVoice(voice);
    else this.voiceLoading?.then(()=>{if(this.voice===voice)this.startVoice(voice);});
  }
  startVoice(voice){
    const buffer=this.voiceBuffers[voice.key];if(!buffer||this.paused||voice.ended||voice.offset>=buffer.duration)return;
    voice.chain?.dispose();voice.chain=this.voiceChain(voice.key);
    const source=this.context.createBufferSource();source.buffer=buffer;source.playbackRate.value=this.voiceRate(voice.key);source.connect(voice.chain.input);
    voice.source=source;voice.startedAt=this.context.currentTime;
    source.onended=()=>{source.disconnect();if(this.voice===voice&&voice.source===source){voice.source=null;voice.ended=true;}};source.start(0,voice.offset);
  }
  cancelNarration(){if(this.voice?.source){this.voice.source.onended=null;this.voice.source.stop();this.voice.source.disconnect();}this.voice?.chain?.dispose();this.voice=null;}
  summon(){this.tone(220,1.8,'sine',.18);this.tone(330,2.1,'sine',.12);this.tone(440,2.3,'sine',.08);}
  acceptBow(){this.tone(440,1.2,'sine',.23,660);this.noise(.8,.5,850);}
  land(){this.noise(1.0,1.4,140);this.tone(68,.85,'sine',.7,26);}
  edgeGust(){this.noise(1.4,.65,480);this.tone(95,1.3,'sine',.10,48);}
  bossWarn(){this.noise(.8,.5,210);this.tone(100,.8,'sawtooth',.10,52);}
  bossCharge(){this.noise(1.2,1.2,320);this.tone(76,.65,'triangle',.4,38);}
  bossStagger(){this.land();this.tone(380,.8,'sine',.18,620);}
  howl(){this.tone(190,1.3,'sawtooth',.16,48);this.noise(1.4,.8,370);}
  splash(){this.noise(.7,.75,650);this.tone(95,.4,'sine',.24,40);}
  fire(){this.noise(.8,.85,1100);}
  tether(){this.noise(.3,.5,1800);this.tone(420,.7,'triangle',.28,110);}
  footstep(){this.noise(.12,.12,this.environment==='heaven'?280:180);}
  quiet(pause){
    this.paused=pause;this.applyEnvironment();
    if(pause&&this.voice){const voice=this.voice;if(voice.source){voice.offset+=(this.context.currentTime-voice.startedAt)*this.voiceRate(voice.key);voice.source.onended=null;voice.source.stop();voice.source.disconnect();voice.source=null;}voice.chain?.dispose();voice.chain=null;}
    else if(!pause&&this.voice&&!this.voice.source)this.startVoice(this.voice);
  }
}
