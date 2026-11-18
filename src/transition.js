const clamp01=v=>Math.max(0,Math.min(1,v));
const smooth=v=>{v=clamp01(v);return v*v*(3-2*v);};

export class TransitionManager {
  constructor(element){this.element=element;this.reset();}
  reset(){this.phase='idle';this.elapsed=0;this.covered=false;this.paint(0,0);}
  paint(opacity,white){
    if(!this.element)return;
    const color=Math.round(255*white);
    this.element.style.backgroundColor=`rgb(${color}, ${color}, ${color})`;
    this.element.style.opacity=opacity;
    this.element.dataset.phase=this.phase;
  }
  startFall(){this.phase='fall';this.elapsed=0;this.covered=false;this.paint(.32,1);}
  reveal(){this.phase='reveal';this.elapsed=0;this.paint(1,0);}
  update(dt){
    if(this.phase==='idle')return null;
    this.elapsed+=dt;
    if(this.phase==='fall'){
      // Briefly retain the scene under the flash so the FOV acceleration is visible.
      this.paint(.32+.68*smooth(this.elapsed/.48),1-smooth((this.elapsed-.48)/1.52));
      if(this.elapsed>=2.05&&!this.covered){this.covered=true;this.phase='covered';this.paint(1,0);return 'covered';}
    }else if(this.phase==='reveal'){
      this.paint(1-smooth(this.elapsed/1.55),0);
      if(this.elapsed>=1.55){this.phase='idle';this.paint(0,0);return 'revealed';}
    }
    return null;
  }
}
