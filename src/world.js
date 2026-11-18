import * as THREE from 'three';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {ShaderPass} from 'three/addons/postprocessing/ShaderPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {buildHeavenScene,updateHeaven,disposeHeaven} from './heaven.js';
import {buildBossView,updateBossView} from './boss-view.js';
import {BASE_FOV} from './story.js';
import {buildOverworld,updateOverworld,constrainOverworldPosition} from './overworld.js';
import {buildJinwuView,updateJinwuView,disposeJinwuView} from './jinwu-view.js';
import {SUN_POSITIONS} from './global-suns.js';

const rng=(seed)=>()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};
const mat=(color,extra={})=>new THREE.MeshStandardMaterial({color,roughness:.9,flatShading:true,...extra});
const mesh=(g,m,parent,x=0,y=0,z=0)=>{const o=new THREE.Mesh(g,m);o.position.set(x,y,z);parent.add(o);return o;};
const gold=()=>mat('#bd8a40',{metalness:.65,roughness:.35});


export class World {
  constructor(canvas) {
    this.renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
    this.renderer.setPixelRatio(Math.min(devicePixelRatio,1.6));
    this.renderer.setSize(innerWidth,innerHeight);
    this.renderer.toneMapping=THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure=.98;
    this.renderer.shadowMap.enabled=true;
    this.renderer.shadowMap.type=THREE.PCFSoftShadowMap;
    this.scene=new THREE.Scene();
    this.scene.fog=new THREE.FogExp2('#9d6643',.0046);
    this.camera=new THREE.PerspectiveCamera(BASE_FOV,innerWidth/innerHeight,.05,1000);
    this.camera.rotation.order='YXZ';
    this.camera.position.set(0,2.3,21);
    this.camera.lookAt(0,24,-130);
    this.scene.add(this.camera);
    this.hemi=new THREE.HemisphereLight('#f5b978','#30292c',1.65);this.scene.add(this.hemi);
    this.sunLight=new THREE.DirectionalLight('#ffbf75',3.3);
    this.sunLight.position.set(-45,75,-45);this.sunLight.castShadow=true;
    Object.assign(this.sunLight.shadow.camera,{left:-42,right:42,top:42,bottom:-42,near:1,far:200});
    this.sunLight.shadow.mapSize.set(2048,2048);this.sunLight.shadow.bias=-.0008;this.scene.add(this.sunLight);this.scene.add(this.sunLight.target);
    this.rim=new THREE.DirectionalLight('#e59b49',1.2);this.rim.position.set(20,10,20);this.scene.add(this.rim);
    this.cool=0;this.effectEnabled=true;this.location='earth';this.heaven=null;this.theme='earth';this.bossViews=new Map();this.jinwuViews=new Map();this.finalReady=null;this.finalStarted=false;this.finalBowStart=null;
    this.earthFog=this.scene.fog;
    this.buildEarthScene();this.buildBow();
    this.composer=new EffectComposer(this.renderer);this.composer.addPass(new RenderPass(this.scene,this.camera));
    this.bloom=new UnrealBloomPass(new THREE.Vector2(innerWidth,innerHeight),.38,.6,.8);this.composer.addPass(this.bloom);
    this.heat=new ShaderPass({uniforms:{tDiffuse:{value:null},time:{value:0},heat:{value:1}},vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,fragmentShader:`uniform sampler2D tDiffuse;uniform float time;uniform float heat;varying vec2 vUv;void main(){vec2 uv=vUv;float edge=smoothstep(.15,.65,abs(uv.x-.5));uv.x+=sin(uv.y*83.+time*1.8)*sin(uv.y*31.-time)*.0007*heat*edge;gl_FragColor=texture2D(tDiffuse,uv);}`});this.composer.addPass(this.heat);this.composer.addPass(new OutputPass());
    this.flashLight=new THREE.PointLight('#ffd67d',0,18);this.scene.add(this.flashLight);
    this.impactParticles=[];this.fallingSuns=[];
    this.renderer.setAnimationLoop(null);
  }
  buildEarthScene(){
    if(this.earthRoot)return;
    const existing=new Set(this.scene.children);
    this.buildSky();
    this.overworld=buildOverworld();this.scene.add(this.overworld.root);this.groundMaterial=this.overworld.groundMaterial;this.floorTop=this.overworld.plaza;this.shoots=this.overworld.shoots;this.flags=[];this.targets=[];this.targetGroup=new THREE.Group();this.scene.add(this.targetGroup);
    this.buildSuns();this.buildParticles();this.buildDanger();
    this.earthRoot=new THREE.Group();this.earthRoot.name='earth';
    for(const child of [...this.scene.children])if(!existing.has(child))this.earthRoot.add(child);
    this.scene.add(this.earthRoot);
  }
  enterHeaven(){
    this.enterEarth();
    this.location='heaven';this.earthRoot.visible=false;
    this.heaven=buildHeavenScene();this.scene.add(this.heaven.root);
    this.scene.background=new THREE.Color('#b7d1e1');this.scene.fog=new THREE.FogExp2('#cbdfea',.013);
    this.hemi.color.set('#d1eeff');this.hemi.groundColor.set('#324758');this.hemi.intensity=2.3;
    this.sunLight.color.set('#dcf4ff');this.sunLight.intensity=2.2;this.rim.color.set('#9ccce6');this.rim.intensity=1.8;
    this.bow.visible=false;this.equipStart=null;
    this.heat.uniforms.heat.value=0;this.bloom.strength=.52;
  }
  enterEarth(){
    // Detach the shared bow before disposing heaven-owned geometry/materials.
    if(this.bow){this.finalBowStart=null;this.camera.add(this.bow);this.bow.scale.setScalar(this.heldBowScale());this.bow.rotation.set(0,0,-.18);this.bow.position.copy(this.heldBowOffset());this.setBowGlow(0);for(const m of this.bowHands)m.visible=true;}
    if(this.heaven){disposeHeaven(this.heaven);this.heaven=null;}
    this.location='earth';this.earthRoot.visible=true;this.scene.background=null;this.scene.fog=this.earthFog;
    this.hemi.intensity=1.65;this.hemi.groundColor.set('#30292c');this.rim.color.set('#e59b49');this.rim.intensity=1.2;
    if(this.bloom)this.bloom.strength=.38;
  }
  setBowGlow(strength){
    this.bow.traverse(o=>{if(o.isMesh&&o.material.emissive){o.material.emissive.set('#ffbd58');o.material.emissiveIntensity=strength;}});
  }
  heldBowOffset(){return new THREE.Vector3(.48*Math.min(1,this.camera.aspect/1.6),-.43,-.95);}
  heldBowScale(){return Math.max(.72,Math.min(1,this.camera.aspect/1.25));}
  offerBow(){
    this.heaven.offerAnchor.add(this.bow);this.bow.position.set(0,0,0);this.bow.rotation.set(0,.15,-.1);this.bow.scale.setScalar(2.6);this.bow.visible=true;
    for(const m of this.bowHands)m.visible=false;this.heldArrow.visible=false;this.setBowGlow(.65);
  }
  beginEquip(){
    this.scene.updateMatrixWorld(true);this.scene.attach(this.bow);
    this.equipStart={position:this.bow.position.clone(),quaternion:this.bow.quaternion.clone(),scale:this.bow.scale.x};
  }
  updateCelestial(dt,time,{beat='approach',claim=0,equipProgress=0,hasBow=false}={}){
    if(!this.heaven)return;
    const offering=['offering','claim','equipping'].includes(beat);
    updateHeaven(this.heaven,dt,time,{offering,claim,departing:beat==='departure'||beat==='falling',edgeApproach:hasBow?THREE.MathUtils.smoothstep(-this.camera.position.z,1,4.6):0});
    if(beat==='offering'||beat==='claim'){
      this.bow.rotation.y=Math.sin(time*.5)*.40;this.bow.position.y=Math.sin(time*1.4)*.09;this.setBowGlow(.68+Math.sin(time*2)*.22+claim*1.6);
    }else if(beat==='equipping'&&this.equipStart){
      const p=THREE.MathUtils.smoothstep(equipProgress,0,1),target=this.camera.localToWorld(this.heldBowOffset());
      const q=this.camera.quaternion.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0,0,-.18)));
      this.bow.position.lerpVectors(this.equipStart.position,target,p);this.bow.quaternion.slerpQuaternions(this.equipStart.quaternion,q,p);this.bow.scale.setScalar(THREE.MathUtils.lerp(this.equipStart.scale,this.heldBowScale(),p));this.setBowGlow((1-p)*2.4);
    }else if(hasBow){
      if(this.bow.parent!==this.camera){this.camera.add(this.bow);this.bow.rotation.set(0,0,-.18);this.setBowGlow(0);for(const m of this.bowHands)m.visible=true;}
      this.bow.scale.setScalar(this.heldBowScale());this.bow.position.copy(this.heldBowOffset());this.bow.visible=true;this.heldArrow.visible=true;
    }else this.bow.visible=false;
    this.heat.uniforms.heat.value=0;
  }
  buildSky(){
    this.skyMaterial=new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,uniforms:{cool:{value:0},theme:{value:0},cold:{value:0},renewal:{value:0}},vertexShader:`varying vec3 vWorld;void main(){vWorld=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,fragmentShader:`varying vec3 vWorld;uniform float cool;uniform float theme;uniform float cold;uniform float renewal;void main(){vec3 d=normalize(vWorld);float h=pow(max(d.y,0.),.55);vec3 warm=mix(vec3(.82,.48,.23),vec3(.16,.21,.23),smoothstep(0.,.85,h));vec3 fresh=mix(vec3(.82,.75,.52),vec3(.16,.36,.48),smoothstep(0.,.9,h));vec3 col=mix(warm,fresh,cool);float mist=pow(1.-abs(d.y),18.);col+=vec3(.17,.08,.02)*mist*(1.-cool);if(theme>.5&&theme<1.5)col=mix(vec3(.16,.30,.26),vec3(.035,.10,.11),h);if(theme>1.5)col=mix(vec3(.74,.60,.31),vec3(.29,.30,.24),h);col=mix(col,mix(vec3(.07,.14,.23),vec3(.012,.026,.065),h),cold*(1.-renewal));col=mix(col,mix(vec3(.84,.76,.53),vec3(.18,.42,.57),h),renewal);float grain=fract(sin(dot(d.xz,vec2(12.9898,78.233)))*43758.5453);col+=(grain-.5)*.012;gl_FragColor=vec4(col,1.);}`});
    mesh(new THREE.SphereGeometry(600,32,16),this.skyMaterial,this.scene);
  }
  buildTerrain(){
    const r=rng(421);
    this.groundMaterial=mat('#6b4b38');
    const ground=mesh(new THREE.CylinderGeometry(43,50,7,64,1),this.groundMaterial,this.scene,0,-3.6,0);ground.receiveShadow=true;
    const floor=mesh(new THREE.CircleGeometry(42,64),mat('#79624a'),this.scene,0,-.085,0);floor.rotation.x=-Math.PI/2;floor.receiveShadow=true;
    const base=mesh(new THREE.CylinderGeometry(27,28.5,.55,12),mat('#8e795c'),this.scene,0,-.05,-3);base.receiveShadow=true;
    this.floorTop=mesh(new THREE.CylinderGeometry(24.8,25,.12,12),mat('#917d61'),this.scene,0,.24,-3);this.floorTop.receiveShadow=true;
    for(const radius of [9,22,24.6]){const ring=mesh(new THREE.RingGeometry(radius-.06,radius,128),new THREE.MeshBasicMaterial({color:'#d2ad66',transparent:true,opacity:radius===9?.3:.45,side:THREE.DoubleSide}),this.scene,0,.312,-3);ring.rotation.x=-Math.PI/2;}
    const crackPoints=[];
    for(let i=0;i<320;i++){let a=r()*Math.PI*2,dist=r()*40;let x=Math.sin(a)*dist,z=Math.cos(a)*dist;const y=dist<24?.315:-.075;for(let j=0;j<3;j++){let nx=x+(r()-.5)*2.7,nz=z+(r()-.5)*2.7;crackPoints.push(x,y,z,nx,y,nz);x=nx;z=nz;}}
    const cracks=new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(crackPoints,3)),new THREE.LineBasicMaterial({color:'#3c3026',transparent:true,opacity:.3}));this.scene.add(cracks);
    // Concentric, broken stone paths carry perspective into the landscape.
    const slabGeo=new THREE.BoxGeometry(2.9,.15,3.2),slabMat=mat('#9c8869');
    for(let j=0;j<9;j++){const s=mesh(slabGeo,slabMat,this.scene,.3*Math.sin(j),.38,22-j*3.8);s.rotation.y=Math.sin(j)*.03;s.receiveShadow=true;}
    const rockGeo=new THREE.DodecahedronGeometry(1,0),rockMat=mat('#665443');
    const rocks=new THREE.InstancedMesh(rockGeo,rockMat,270),dummy=new THREE.Object3D();
    for(let i=0;i<270;i++){const a=r()*Math.PI*2,dist=27+r()*18,size=.3+r()*2;dummy.position.set(Math.cos(a)*dist,-.05,Math.sin(a)*dist);dummy.rotation.set(r(),r()*6,r());dummy.scale.set(size,size*(.35+r()*.6),size);dummy.updateMatrix();rocks.setMatrixAt(i,dummy.matrix);}rocks.castShadow=true;rocks.receiveShadow=true;this.scene.add(rocks);
    // Layered low-poly cliffs, kept below the archery targets in the sky.
    for(let layer=0;layer<3;layer++){
      const colors=['#65513f','#88654d','#aa7b55'];
      const count=layer===0?24:32;
      for(let i=0;i<count;i++){
        const a=i/count*Math.PI*2+r()*.11,rad=100+layer*64,h=20+r()*35+layer*13,width=16+r()*22;
        const geo=new THREE.CylinderGeometry(width*(.12+r()*.19),width,h,7,4);
        const positions=geo.attributes.position;
        for(let j=0;j<positions.count;j++){
          const x=positions.getX(j),y=positions.getY(j),z=positions.getZ(j),level=Math.round((y/h+.5)*4);
          const a2=Math.atan2(z,x),n=Math.sin(a2*3+level*1.1+i)*.12+1;
          positions.setXYZ(j,x*n+(y/h)*h*.17,y+Math.sin(a2*3+i)*2.1,z*n);
        }
        geo.computeVertexNormals();
        const m=mesh(geo,mat(colors[layer]),this.scene,Math.sin(a)*rad,h*.3-23,Math.cos(a)*rad);m.rotation.y=r()*6;m.scale.z=.5+r()*.7;
      }
    }
    // Dead trees with silhouettes; small living shoots appear after the last sun falls.
    const bark=mat('#342f28');this.shoots=new THREE.Group();this.scene.add(this.shoots);
    for(let i=0;i<17;i++){const a=r()*Math.PI*2,dist=29+r()*10;const tree=new THREE.Group();tree.position.set(Math.sin(a)*dist,0,Math.cos(a)*dist);const trunk=mesh(new THREE.CylinderGeometry(.11,.35,4+r()*3,5),bark,tree,0,2,0);trunk.rotation.z=(r()-.5)*.3;for(let b=0;b<3;b++){const branch=mesh(new THREE.CylinderGeometry(.04,.13,2,4),bark,tree,(b%2?.6:-.6),2.7+b*.5,0);branch.rotation.z=b%2?-.65:.65;}this.scene.add(tree);}
    const leafMat=mat('#7c9455');
    for(let i=0;i<110;i++){const a=r()*6.28,dist=10+r()*29;const blade=mesh(new THREE.ConeGeometry(.12,.9,3),leafMat,this.shoots,Math.sin(a)*dist,.22,Math.cos(a)*dist);blade.rotation.z=(r()-.5)*.4;blade.scale.y=.5+r();}this.shoots.visible=false;
  }
  buildArchitecture(){
    const stone=mat('#554c3d'),lightStone=mat('#918067'),dark=mat('#3b362c'),bronze=gold();
    this.flags=[];
    for(const side of [-1,1])for(let i=0;i<3;i++){
      const x=side*(17+i*3),z=10-i*16,h=i===2?10:7.5;
      const p=mesh(new THREE.CylinderGeometry(.78,1.1,h,5),stone,this.scene,x,h/2,z);p.castShadow=true;p.receiveShadow=true;
      mesh(new THREE.BoxGeometry(2.6,.42,2.6),lightStone,this.scene,x,.5,z);
      mesh(new THREE.CylinderGeometry(1.2,1,.45,5),lightStone,this.scene,x,h,z);
      const crown=mesh(new THREE.TorusGeometry(.8,.08,6,5),bronze,this.scene,x,h+.35,z);crown.rotation.x=Math.PI/2;
      for(let k=0;k<3;k++){const strip=mesh(new THREE.BoxGeometry(1.55,.1,1.55),dark,this.scene,x,2.1+k*1.4,z);strip.rotation.y=.1;}
      const pole=mesh(new THREE.CylinderGeometry(.045,.055,5,5),bronze,this.scene,x,h+2.4,z);
      const flagGeo=new THREE.PlaneGeometry(1.7,3.5,8,12);const flag=mesh(flagGeo,new THREE.MeshStandardMaterial({color:side<0?'#7c3025':'#a44429',side:THREE.DoubleSide,roughness:1}),this.scene,x+side*.8,h+2,z);flag.userData.base=Float32Array.from(flagGeo.attributes.position.array);flag.userData.phase=i+side;this.flags.push(flag);
    }
    // Broken ceremonial doorway frames the valley without blocking the suns.
    for(const side of [-1,1]){mesh(new THREE.BoxGeometry(2.2,11,2),stone,this.scene,side*7,5,-29).castShadow=true;mesh(new THREE.BoxGeometry(3,.7,3),lightStone,this.scene,side*7,10.5,-29);const beam=mesh(new THREE.BoxGeometry(5.8,1.5,2.3),stone,this.scene,side*5.1,11.4,-29);beam.rotation.z=side*.08;mesh(new THREE.ConeGeometry(1.3,2.3,4),bronze,this.scene,side*7,12.7,-29);}
    for(const side of [-1,1]){const bowl=mesh(new THREE.CylinderGeometry(.7,.35,.7,8),bronze,this.scene,side*7,1.4,10);mesh(new THREE.CylinderGeometry(.16,.45,1.2,6),dark,this.scene,side*7,.5,10);const flame=mesh(new THREE.IcosahedronGeometry(.4,0),new THREE.MeshBasicMaterial({color:'#ffbf64',toneMapped:false}),this.scene,side*7,2.02,10);flame.scale.y=1.6;}
    const stairMat=mat('#817159');for(let i=0;i<5;i++){mesh(new THREE.BoxGeometry(9+i*2,.25,2),stairMat,this.scene,0,-.1-i*.23,26+i*1.5);}
  }
  buildSuns(){
    this.suns=[];
    const haloShader={vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,fragmentShader:`varying vec2 vUv;uniform float time;uniform float seed;uniform float broken;void main(){vec2 p=vUv-.5;float d=length(p)*2.;float a=atan(p.y,p.x);float turbulence=sin(a*11.+time*.7+seed)*sin(a*7.-time*.5)*.014;float ring=exp(-pow((d-.40-turbulence)*55.,2.));float glow=exp(-pow((d-.42)*7.,2.))*.46;float rays=pow(max(0.,sin(a*23.+sin(time*.2+seed))),8.)*.08*exp(-pow((d-.5)*5.,2.));float alpha=ring+glow+rays;vec3 col=mix(vec3(1.,.50,.12),vec3(1.,.84,.40),ring);col*=1.5+broken*.7;gl_FragColor=vec4(col,alpha*smoothstep(1.,.6,d));}`};
    for(let i=0;i<10;i++){
      const group=new THREE.Group();group.position.set(SUN_POSITIONS[i].x,SUN_POSITIONS[i].y,SUN_POSITIONS[i].z);this.scene.add(group);
      const radius=3.8+(i%3)*.28;
      const coreMat=new THREE.MeshBasicMaterial({color:'#ffb952',toneMapped:false,fog:false});
      const core=mesh(new THREE.SphereGeometry(radius,32,20),coreMat,group);
      const corona=new THREE.ShaderMaterial({...haloShader,uniforms:{time:{value:0},seed:{value:i*9.1},broken:{value:0}},transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false,fog:false});
      const halo=mesh(new THREE.PlaneGeometry(radius*5,radius*5),corona,group,0,0,.15);halo.renderOrder=1;
      const orbit=mesh(new THREE.TorusGeometry(radius*1.23,.045,4,100),new THREE.MeshBasicMaterial({color:'#f5c77f',transparent:true,opacity:.47,toneMapped:false,fog:false}),group);orbit.rotation.z=i*.7;orbit.rotation.y=.35;
      const sigil=mesh(new THREE.TorusGeometry(radius*.55,.035,4,3),new THREE.MeshBasicMaterial({color:'#ffa645',transparent:true,opacity:.55,toneMapped:false,fog:false}),group,0,0,radius*.86);
      this.suns.push({group,core,halo,orbit,sigil,radius,base:group.position.clone(),index:i,fall:0});
    }
  }
  buildTargets(){
    this.targets=[];this.targetGroup=new THREE.Group();this.scene.add(this.targetGroup);
    for(let i=0;i<3;i++){
      const g=new THREE.Group();g.position.set((i-1)*8,4+(i===1?1.5:0),-7-(i===1?4:0));this.targetGroup.add(g);
      const stone=mesh(new THREE.CylinderGeometry(1.15,1.15,.4,8),mat('#3f4235'),g);stone.rotation.x=Math.PI/2;stone.castShadow=true;
      const rim=mesh(new THREE.TorusGeometry(.95,.045,6,8),new THREE.MeshBasicMaterial({color:'#f7c96c',toneMapped:false}),g,0,0,.25);
      const center=mesh(new THREE.CircleGeometry(.62,32),new THREE.MeshBasicMaterial({color:'#eac17a',toneMapped:false}),g,0,0,.27);
      const diamond=mesh(new THREE.RingGeometry(.22,.25,4),new THREE.MeshBasicMaterial({color:'#6e481f',side:THREE.DoubleSide}),g,0,0,.28);diamond.rotation.z=Math.PI/4;
      const pillar=mesh(new THREE.CylinderGeometry(.32,.5,g.position.y,6),mat('#635b48'),this.scene,g.position.x,g.position.y/2-.3,g.position.z);pillar.castShadow=true;
      this.targets.push({group:g,rim,center,radius:1.17,baseY:g.position.y,index:i});
    }
  }
  buildBow(){
    this.bow=new THREE.Group();this.camera.add(this.bow);this.bow.position.set(.48,-.43,-.95);this.bow.rotation.z=-.18;
    const wood=mat('#613528',{roughness:.45}),bronze=gold(),gripMat=mat('#282b26');
    const points=[new THREE.Vector3(.04,-.79,.06),new THREE.Vector3(.15,-.66,-.02),new THREE.Vector3(.20,-.42,-.11),new THREE.Vector3(.04,-.15,-.07),new THREE.Vector3(0,0,0),new THREE.Vector3(.04,.15,-.07),new THREE.Vector3(.2,.42,-.11),new THREE.Vector3(.15,.66,-.02),new THREE.Vector3(.04,.79,.06)];
    const curve=new THREE.CatmullRomCurve3(points);
    const limb=mesh(new THREE.TubeGeometry(curve,48,.031,7,false),wood,this.bow);limb.renderOrder=3;
    for(const side of [-1,1]){
      const edge=mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.filter(p=>side*p.y>=.15)),20,.009,5,false),bronze,this.bow);edge.position.z=.027;
      const tip=mesh(new THREE.ConeGeometry(.048,.18,5),bronze,this.bow,.045,side*.79,.06);tip.rotation.z=side>0?.3:Math.PI-.3;
      for(let j=0;j<4;j++){const band=mesh(new THREE.TorusGeometry(.037,.008,4,8),bronze,this.bow,.042,side*(.14+j*.022),-.068);band.rotation.x=Math.PI/2;}
    }
    mesh(new THREE.CylinderGeometry(.045,.045,.27,8),gripMat,this.bow,0,0,0);
    for(let j=0;j<8;j++){const wrap=mesh(new THREE.TorusGeometry(.047,.007,4,8),mat('#9e7e50'),this.bow,0,-.12+j*.033,0);wrap.rotation.x=Math.PI/2;}
    this.string=new THREE.Line(new THREE.BufferGeometry().setFromPoints([points[0],new THREE.Vector3(.03,0,.08),points[8]]),new THREE.LineBasicMaterial({color:'#f9dfac',transparent:true,opacity:.85}));this.bow.add(this.string);
    this.heldArrow=this.createArrow();this.bow.add(this.heldArrow);this.heldArrow.position.set(.025,0,.12);
    // Stylized hand and wrapped forearm, modelled as deliberate low-poly shapes.
    const hand=mesh(new THREE.CapsuleGeometry(.085,.16,3,6),mat('#ae8560'),this.bow,-.025,-.02,.04);hand.rotation.z=-.8;
    const arm=mesh(new THREE.CylinderGeometry(.09,.14,.55,7),mat('#343f39'),this.bow,-.12,-.3,.19);arm.rotation.z=-.32;arm.rotation.x=-.48;
    this.bowHands=[hand,arm];
    for(let j=0;j<3;j++){const cuff=mesh(new THREE.TorusGeometry(.115,.017,5,8),bronze,this.bow,-.16,-.28-j*.045,.17+j*.025);cuff.rotation.x=-.48;cuff.rotation.z=-.32;this.bowHands.push(cuff);}
    this.bow.traverse(o=>{if(o.isMesh){o.frustumCulled=false;o.material.depthTest=true;}});
  }
  createArrow(){
    const arrow=new THREE.Group();
    const shaft=mesh(new THREE.CylinderGeometry(.009,.009,1.0,5),mat('#c5b087'),arrow,0,0,-.32);shaft.rotation.x=Math.PI/2;
    const tip=mesh(new THREE.ConeGeometry(.036,.15,4),new THREE.MeshBasicMaterial({color:'#f4d18a',toneMapped:false}),arrow,0,0,-.89);tip.rotation.x=-Math.PI/2;
    for(let i=0;i<3;i++){const feather=mesh(new THREE.PlaneGeometry(.09,.19),new THREE.MeshStandardMaterial({color:'#e4d8b8',side:THREE.DoubleSide}),arrow,0,0,.09);feather.rotation.x=Math.PI/2;feather.rotation.z=i*Math.PI*2/3;}
    const coil=mesh(new THREE.TorusGeometry(.045,.012,5,12),mat('#aee0c7'),arrow,0,0,-.5);coil.visible=false;
    const trail=new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0,0,.2),new THREE.Vector3(0,-.08,2.8)]),new THREE.LineBasicMaterial({color:'#d3d9b0',transparent:true,opacity:.65}));trail.visible=false;arrow.add(trail);
    arrow.userData={tip,coil,trail};return arrow;
  }
  setArrowType(arrow,type,held=false){const rope=type==='rope';arrow.userData.tip.material.color.set(rope?'#a0ffe0':'#f4d18a');arrow.userData.coil.visible=rope;arrow.userData.trail.visible=rope&&!held;}
  buildParticles(){
    const r=rng(84),n=170,positions=new Float32Array(n*3),vel=new Float32Array(n);
    for(let i=0;i<n;i++){positions[i*3]=(r()-.5)*85;positions[i*3+1]=r()*26;positions[i*3+2]=(r()-.5)*85;vel[i]=.3+r();}
    this.ash=new THREE.Points(new THREE.BufferGeometry().setAttribute('position',new THREE.BufferAttribute(positions,3)),new THREE.PointsMaterial({color:'#edc18b',size:.065,transparent:true,opacity:.55,depthWrite:false}));this.ash.userData.vel=vel;this.scene.add(this.ash);
  }
  buildDanger(){
    this.dangerGroup=new THREE.Group();this.scene.add(this.dangerGroup);this.dangerGroup.visible=false;
    this.dangerRing=mesh(new THREE.RingGeometry(3.05,3.2,64),new THREE.MeshBasicMaterial({color:'#ff7540',transparent:true,opacity:.8,side:THREE.DoubleSide,depthWrite:false}),this.dangerGroup,0,.42,0);this.dangerRing.rotation.x=-Math.PI/2;
    const fill=mesh(new THREE.CircleGeometry(3.1,64),new THREE.MeshBasicMaterial({color:'#ff5b2f',transparent:true,opacity:.12,side:THREE.DoubleSide,depthWrite:false}),this.dangerGroup,0,.41,0);fill.rotation.x=-Math.PI/2;
    this.beam=mesh(new THREE.CylinderGeometry(.3,3,70,20,1,true),new THREE.MeshBasicMaterial({color:'#ffc45c',transparent:true,opacity:0,side:THREE.DoubleSide,depthWrite:false,blending:THREE.AdditiveBlending}),this.dangerGroup,0,35,0);
  }
  enterBoss(boss,origin={x:0,z:0}){
    for(const view of this.bossViews.values())view.root.visible=false;
    if(!this.bossViews.has(boss.id)){const view=buildBossView(boss.id);this.bossViews.set(boss.id,view);this.earthRoot.add(view.root);}
    this.bossView=this.bossViews.get(boss.id);this.theme=boss.meta.theme;
    this.bossView.root.position.set(origin.x||0,0,origin.z||0);this.bossView.root.visible=true;this.bossView.dustTime=0;this.targetGroup.visible=false;
    this.updateBoss(boss,0,0,{x:this.camera.position.x-origin.x,y:this.camera.position.y,z:this.camera.position.z-origin.z});
  }
  enterRegion(boss,origin){this.enterBoss(boss,origin);}
  leaveRegion(){if(this.bossView)this.bossView.root.visible=false;this.bossView=null;this.theme='earth';}
  constrainPosition(position){return constrainOverworldPosition(position,this.overworld.collisions);}
  updateBoss(boss,dt,time,localPlayer){
    if(!this.bossView?.root.visible)return;
    const origin=this.bossView.root.position,player=localPlayer||{x:this.camera.position.x-origin.x,y:this.camera.position.y,z:this.camera.position.z-origin.z};
    this.bossView.root.updateMatrixWorld(true);updateBossView(this.bossView,boss,time,player);
    if(boss.phase==='charge'){
      this.bossView.dustTime+=dt;
      if(this.bossView.dustTime>.14){this.bossView.dustTime=0;this.dustBurst(new THREE.Vector3(boss.position.x+origin.x,.45,boss.position.z+origin.z),10,1.3);}
    }
  }
  syncSuns(manager,time=0){
    for(const source of manager.suns){
      const sun=this.suns[source.index],finalSun=this.finalReady===source.index;
      sun.group.visible=source.state==='sky'&&!(this.finalStarted&&finalSun);sun.fall=0;
      const position=finalSun?{x:0,y:58,z:-3}:source.position;sun.base.set(position.x,position.y,position.z);sun.group.position.copy(sun.base);sun.group.position.y+=Math.sin(time*.2+source.index)*1.2;
      const attacking=manager.telegraphSun===source.index;sun.core.material.color.set(attacking?'#fff3be':'#ffb952');sun.halo.material.uniforms.broken.value=attacking?1:0;
      sun.group.scale.setScalar(attacking?1.12+Math.sin(time*10)*.045:1);sun.orbit.visible=true;
    }
  }
  syncJinwu(manager,dt,time){
    const living=new Set();
    for(const session of manager.activeBirds){
      living.add(session.index);let view=this.jinwuViews.get(session.index);
      if(!view){view=buildJinwuView();this.jinwuViews.set(session.index,view);this.earthRoot.add(view.root);}
      view.root.visible=true;view.root.position.set(session.origin.x,0,session.origin.z);view.root.updateMatrixWorld(true);updateJinwuView(view,session.boss,time);
      for(const target of view.targets)target.sunIndex=session.index;
    }
    for(const [index,view] of this.jinwuViews){if(!living.has(index)){disposeJinwuView(view);this.jinwuViews.delete(index);}}
  }
  clearJinwu(){for(const view of this.jinwuViews.values())disposeJinwuView(view);this.jinwuViews.clear();}
  setFinalReady(index){this.finalReady=index;}
  startFinale(index){
    this.setFinalReady(index);this.finalStarted=true;this.suns[index].group.visible=false;
    if(!this.finalBird){this.finalBird=buildJinwuView();this.finalBird.root.name='last-jinwu';this.earthRoot.add(this.finalBird.root);}
    this.finalBird.root.position.set(0,0,0);this.finalBird.root.visible=true;this.finalBird.actor.scale.setScalar(.8);this.finalBird.guard.visible=false;this.finalBird.ring.visible=false;
    this.finaleTarget=new THREE.Vector3(0,37,-3);this.updateFinale({phase:'descent',progress:0,elapsed:0});
  }
  updateFinale({phase,progress=0,elapsed=0,renewal=0,dropBow=false}={}){
    if(!this.finalBird)return;
    const view=this.finalBird,descent=phase==='descent',p=THREE.MathUtils.smoothstep(progress,0,1),height=descent?THREE.MathUtils.lerp(36,1.5,p):1.5;
    view.actor.position.set(0,height,-3);view.actor.rotation.set(.09,Math.atan2(this.camera.position.x,this.camera.position.z+3),descent?Math.sin(elapsed*5)*.12:Math.sin(elapsed*.8)*.025);
    view.wings.forEach((wing,i)=>wing.rotation.z=(i===0?-1:1)*(descent?Math.sin(elapsed*4)*.2:-.34));
    view.weak.material.color.set('#ffe9ad');view.ring.visible=false;view.guard.visible=false;view.anchor.visible=false;view.tether.visible=false;view.fireLight.intensity=.5+renewal*1.5;
    view.root.updateMatrixWorld(true);view.targets[0].anchor.getWorldPosition(this.finaleTarget);for(const target of view.targets)target.active=false;
    if(dropBow)this.dropBow();
    if(this.finalBowStart){
      const t=phase==='lower'?THREE.MathUtils.smoothstep(progress,.5,1):1;
      this.bow.position.lerpVectors(this.finalBowStart.position,this.finalBowStart.target,t);this.bow.quaternion.slerpQuaternions(this.finalBowStart.quaternion,this.finalBowStart.rotation,t);this.bow.scale.setScalar(1);
    }
    if(renewal>0){
      view.actor.position.y=1.5+renewal*56.5;
      view.actor.scale.setScalar(.8*(1-renewal*.6));
      view.wings.forEach((wing,i)=>wing.rotation.z=(i===0?-1:1)*Math.sin(elapsed*5)*.4);
      const last=this.suns[this.finalReady];last.group.visible=renewal>.7;last.group.position.set(0,58,-3);last.base.copy(last.group.position);last.group.scale.setScalar(Math.max(.01,(renewal-.7)/.3));last.core.material.color.set('#fff0b1');last.halo.material.uniforms.broken.value=1;
      view.root.visible=renewal<.95;
    }
    if(phase==='black'||phase==='epilogue'||phase==='complete')view.fireLight.intensity=0;
  }
  dropBow(){
    if(this.finalBowStart)return;
    this.scene.updateMatrixWorld(true);this.scene.attach(this.bow);for(const hand of this.bowHands)hand.visible=false;this.heldArrow.visible=false;
    this.finalBowStart={position:this.bow.position.clone(),quaternion:this.bow.quaternion.clone(),target:new THREE.Vector3(this.camera.position.x+.55,.52,this.camera.position.z-1.1),rotation:new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI/2,0,-.6))};
  }
  dustBurst(pos,count=65,radius=3){
    if(!this.dustTexture){
      const canvas=document.createElement('canvas');canvas.width=64;canvas.height=64;const ctx=canvas.getContext('2d');
      const gradient=ctx.createRadialGradient(32,32,0,32,32,32);gradient.addColorStop(0,'rgba(255,255,255,.8)');gradient.addColorStop(.4,'rgba(255,255,255,.4)');gradient.addColorStop(1,'rgba(255,255,255,0)');ctx.fillStyle=gradient;ctx.fillRect(0,0,64,64);
      this.dustTexture=new THREE.CanvasTexture(canvas);
    }
    const positions=new Float32Array(count*3),velocity=[];
    for(let i=0;i<count;i++){
      const a=i*2.39996,r=Math.random()*radius;positions.set([pos.x+Math.cos(a)*r,.44+Math.random()*.3,pos.z+Math.sin(a)*r],i*3);
      velocity.push(new THREE.Vector3(Math.cos(a)*(2+Math.random()*3),.7+Math.random()*2,Math.sin(a)*(2+Math.random()*3)));
    }
    const geo=new THREE.BufferGeometry().setAttribute('position',new THREE.BufferAttribute(positions,3));
    const points=new THREE.Points(geo,new THREE.PointsMaterial({color:'#bfa980',map:this.dustTexture,size:1.25,transparent:true,opacity:.7,depthWrite:false}));
    this.scene.add(points);this.impactParticles.push({points,velocity,life:0,max:2.7,gravity:.65,drag:1.25,opacity:.7});
  }
  burst(pos,color='#ffd590',count=35,scale=1){
    const positions=new Float32Array(count*3),velocity=[];
    for(let i=0;i<count;i++){positions.set([pos.x,pos.y,pos.z],i*3);velocity.push(new THREE.Vector3((Math.random()-.5)*16,Math.random()*15-3,(Math.random()-.5)*16).multiplyScalar(scale));}
    const geo=new THREE.BufferGeometry().setAttribute('position',new THREE.BufferAttribute(positions,3));
    const m=new THREE.PointsMaterial({color,size:.12*scale,transparent:true,opacity:1,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false});
    const points=new THREE.Points(geo,m);this.scene.add(points);this.impactParticles.push({points,velocity,life:0,max:1.5+scale*.2});
  }
  reset(){
    this.clearJinwu();this.finalReady=null;this.finalStarted=false;this.finalBowStart=null;this.cold=0;this.bossView=null;
    if(this.finalBird)this.finalBird.root.visible=false;
    this.enterEarth();
    this.suns.forEach((s,i)=>s.base.set(SUN_POSITIONS[i].x,SUN_POSITIONS[i].y,SUN_POSITIONS[i].z));
    updateOverworld(this.overworld,0,{renewal:0,camera:this.camera});
    for(const view of this.bossViews.values())view.root.visible=false;this.theme='earth';this.setArrowType(this.heldArrow,'normal',true);
    for(const s of this.suns){s.group.visible=true;s.group.position.copy(s.base);s.group.scale.setScalar(1);s.fall=0;s.core.material.color.set(s.index===9?'#f3ce86':'#5c301e');s.halo.material.uniforms.broken.value=0;s.orbit.visible=true;}
    for(const t of this.targets){t.group.visible=true;t.group.scale.setScalar(1);}
    for(const p of this.impactParticles){this.scene.remove(p.points);p.points.geometry.dispose();p.points.material.dispose();}this.impactParticles=[];
    this.fallingSuns=[];this.dangerGroup.visible=false;this.shoots.visible=false;
  }
  update(dt,time,{cool=0,charge=0,drawTime=0,speed=0,playing=false,recoil=0,celestial=null,cold=0,renewal=0}={}){
    if(this.location==='heaven'){this.updateCelestial(dt,time,celestial||{});return;}
    this.cool=THREE.MathUtils.damp(this.cool,cool,1.3,dt);
    this.skyMaterial.uniforms.cool.value=this.cool;
    this.scene.fog.color.set('#9d6643').lerp(new THREE.Color('#839f9b'),this.cool);
    this.hemi.color.set('#f5b978').lerp(new THREE.Color('#c5dfdf'),this.cool);this.sunLight.color.set('#ffbf75').lerp(new THREE.Color('#fff1ce'),this.cool);this.sunLight.intensity=3.3-this.cool*1.1;
    this.floorTop.material.color.set('#917d61').lerp(new THREE.Color('#859578'),this.cool*.6);
    const water=this.theme==='water',wind=this.theme==='wind';
    this.skyMaterial.uniforms.theme.value=water?1:wind?2:0;this.scene.fog.density=water?.018:wind?.008:.0046;
    this.floorTop.material.metalness=water?.35:0;this.floorTop.material.roughness=water?.3:.9;
    this.rim.color.set(water?'#80cab5':wind?'#d9c78b':'#e59b49');this.rim.intensity=water?1.5:1.2;
    if(water||wind){
      this.scene.fog.color.set(water?'#233e37':'#978759');this.hemi.color.set(water?'#7ebcb0':'#e5d6a2');
      this.sunLight.color.set(water?'#9bcec2':'#ffdf9b');this.sunLight.intensity=water?1.5:2.4;
      this.floorTop.material.color.set(water?'#28473e':'#9b8c5f');
    }
    this.cold=THREE.MathUtils.damp(this.cold||0,cold,1.2,dt);
    const darkness=this.cold*(1-renewal);
    this.skyMaterial.uniforms.cold.value=this.cold;this.skyMaterial.uniforms.renewal.value=renewal;
    this.scene.fog.color.lerp(new THREE.Color('#172e50'),darkness).lerp(new THREE.Color('#b3c9b1'),renewal);
    this.hemi.color.lerp(new THREE.Color('#7594c8'),darkness).lerp(new THREE.Color('#f5ebc7'),renewal);
    this.hemi.groundColor.set('#30292c').lerp(new THREE.Color('#16253c'),darkness).lerp(new THREE.Color('#455b32'),renewal);
    this.hemi.intensity=1.65-darkness*.7+renewal*.15;
    this.sunLight.color.lerp(new THREE.Color('#7192c0'),darkness).lerp(new THREE.Color('#ffe5a1'),renewal);
    this.sunLight.intensity=(this.sunLight.intensity*(1-darkness*.7))*(1-renewal)+2.5*renewal;
    this.rim.intensity=(1.2-darkness*.6)*(1-renewal)+1.1*renewal;
    this.groundMaterial.color.set('#76634a').lerp(new THREE.Color('#738167'),this.cool*.3).lerp(new THREE.Color('#3c4c5b'),darkness*.65).lerp(new THREE.Color('#6f8954'),renewal);
    this.floorTop.material.color.lerp(new THREE.Color('#566879'),darkness*.6).lerp(new THREE.Color('#b1a37c'),renewal);
    this.sunLight.position.set(this.camera.position.x-45,75,this.camera.position.z-45);this.sunLight.target.position.set(this.camera.position.x,0,this.camera.position.z);
    updateOverworld(this.overworld,time,{renewal,camera:this.camera});
    this.ash.position.set(this.camera.position.x,0,this.camera.position.z);
    this.heat.uniforms.time.value=time;this.heat.uniforms.heat.value=(1-this.cool)*(1-darkness)*(1-renewal);
    for(const s of this.suns){s.halo.material.uniforms.time.value=time;s.halo.quaternion.copy(this.camera.quaternion);s.sigil.rotation.z=time*.07+s.index;s.orbit.rotation.z=time*.03+s.index;if(!s.fall){s.group.position.y=s.base.y+Math.sin(time*.2+s.index)*1.2;}else{s.fall+=dt;s.group.position.y-=dt*(3+s.fall*9);s.group.position.x+=dt*Math.sin(s.index)*5;s.group.scale.setScalar(Math.max(0,1-s.fall/3.1));if(s.fall>3.1)s.group.visible=false;}}
    for(const t of this.targets){t.group.position.y=t.baseY+Math.sin(time*1.2+t.index)*.15;t.rim.rotation.z=time*.08;}
    for(const flag of this.flags){const a=flag.geometry.attributes.position,b=flag.userData.base;for(let i=0;i<a.count;i++){const x=b[i*3],y=b[i*3+1];a.setZ(i,Math.sin(x*2+time*2.1+y+flag.userData.phase)*.18*((1.75-y)/3.5));}a.needsUpdate=true;flag.geometry.computeVertexNormals();}
    const ash=this.ash.geometry.attributes.position;for(let i=0;i<ash.count;i++){ash.setX(i,((ash.getX(i)+42.5+dt*(wind?18:.35))%85)-42.5);ash.setY(i,(ash.getY(i)+dt*this.ash.userData.vel[i])%26);}ash.needsUpdate=true;this.ash.material.opacity=wind?.62:water?.25:.5-this.cool*.32;this.ash.material.color.set(water?'#96c6b8':wind?'#e6d3a0':'#edc18b');this.ash.material.size=wind?.11:.065;
    this.bow.visible=playing;
    if(this.bow.parent===this.camera){
    const bob=Math.sin(time*9)*speed*.006;
    const strain=Math.min(Math.max(0,drawTime-2.6)*.0016,.012);
    this.bow.scale.setScalar(this.heldBowScale());
    this.bow.position.set(this.heldBowOffset().x-charge*.09+Math.sin(time*25)*strain,-.43+charge*.055+bob+recoil*.07,-.95+charge*.10+recoil*.1);
    this.bow.rotation.z=-.18+charge*.08;this.bow.rotation.x=Math.sin(time*2)*.007+bob;
    const stringPos=this.string.geometry.attributes.position;stringPos.setXYZ(1,.025,0,.08+charge*.34);stringPos.needsUpdate=true;
    this.heldArrow.position.z=.12+charge*.34;this.heldArrow.visible=recoil<.3;
    }
    for(let i=this.impactParticles.length-1;i>=0;i--){const p=this.impactParticles[i];p.life+=dt;const a=p.points.geometry.attributes.position;for(let j=0;j<a.count;j++){if(p.drag)p.velocity[j].multiplyScalar(Math.exp(-dt*p.drag));p.velocity[j].y-=dt*(p.gravity??3);a.setXYZ(j,a.getX(j)+p.velocity[j].x*dt,a.getY(j)+p.velocity[j].y*dt,a.getZ(j)+p.velocity[j].z*dt);}a.needsUpdate=true;p.points.material.opacity=Math.max(0,1-p.life/p.max)*(p.opacity??1);if(p.life>p.max){this.scene.remove(p.points);p.points.geometry.dispose();p.points.material.dispose();this.impactParticles.splice(i,1);}}

  }
  render(){if(this.effectEnabled)this.composer.render();else this.renderer.render(this.scene,this.camera);}
  resize(){this.camera.aspect=innerWidth/innerHeight;this.camera.updateProjectionMatrix();this.renderer.setSize(innerWidth,innerHeight);this.composer.setSize(innerWidth,innerHeight);}
}
