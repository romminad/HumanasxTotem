/* Adaptador de orbitControl: solo acepta gestos iniciados en el artwork.
   p5 conserva estados globales de mouse y velocidades de cámara; aquí se
   aíslan del panel y se liberan al soltar, cancelar o abandonar la ventana. */
class HumanaInteraction {
  constructor(instance,canvas,enabled,onCancel) {
    Object.assign(this,{instance,canvas,enabled,onCancel});
    this.pointers=new Map();this.wheel=0;
    canvas.addEventListener('pointerdown',event=>{
      if(!this.enabled()||(event.pointerType!=='touch'&&![0,2].includes(event.button)))return;
      const point=this.position(event);
      this.pointers.set(event.pointerId,{...point,type:event.pointerType,button:event.button,dx:0,dy:0});
      canvas.setPointerCapture(event.pointerId);
      if(event.pointerType==='touch')this.instance._renderer.prevTouches=this.touches();
    });
    canvas.addEventListener('pointermove',event=>{
      const pointer=this.pointers.get(event.pointerId);if(!pointer)return;
      if(pointer.type!=='touch'&&!(event.buttons&(pointer.button===2?2:1))){this.release(event.pointerId);return;}
      const point=this.position(event);
      pointer.dx+=point.x-pointer.x;pointer.dy+=point.y-pointer.y;
      Object.assign(pointer,point);
    });
    for(const name of ['pointerup','pointercancel','lostpointercapture']) {
      window.addEventListener(name,event=>this.release(event.pointerId),true);
    }
    canvas.addEventListener('wheel',event=>{
      if(!this.enabled())return;
      event.preventDefault();this.wheel+=event.deltaY;this.wheelPosition=this.position(event);
    },{passive:false});
    document.addEventListener('pointerdown',event=>{
      if(!canvas.contains(event.target))this.cancel();
    },true);
    document.addEventListener('focusin',event=>{
      if(!canvas.contains(event.target))this.cancel();
    });
    window.addEventListener('blur',()=>this.cancel());
    document.addEventListener('visibilitychange',()=>{if(document.hidden)this.cancel();});
  }
  position(event) {
    const box=this.canvas.getBoundingClientRect();
    return {x:(event.clientX-box.left)*this.instance.width/box.width,y:(event.clientY-box.top)*this.instance.height/box.height};
  }
  touches() {
    return [...this.pointers].filter(([,p])=>p.type==='touch').map(([id,p])=>({id,x:p.x,y:p.y}));
  }
  resetMomentum() {
    const renderer=this.instance._renderer;
    renderer.rotateVelocity.set(0,0);renderer.moveVelocity.set(0,0);
    renderer.zoomVelocity=0;renderer.executeRotateAndMove=false;renderer.executeZoom=false;
    renderer.prevTouches=[];this.instance._mouseWheelDeltaY=0;
  }
  release(id) {
    if(!this.pointers.has(id))return;
    this.pointers.delete(id);
    if(this.canvas.hasPointerCapture(id))this.canvas.releasePointerCapture(id);
    if(!this.pointers.size)this.resetMomentum();
    else this.instance._renderer.prevTouches=this.touches();
  }
  cancel() {
    for(const id of [...this.pointers.keys()])this.release(id);
    this.wheel=0;this.resetMomentum();this.onCancel();
  }
  update() {
    if(!this.enabled()) {
      for(const id of [...this.pointers.keys()])this.release(id);
      this.wheel=0;this.resetMomentum();return;
    }
    if(!this.pointers.size&&!this.wheel){this.resetMomentum();return;}
    const p=this.instance,mouse=[...this.pointers.values()].find(point=>point.type!=='touch');
    const point=mouse||this.wheelPosition||{x:p.width/2,y:p.height/2};
    const saved={mouseIsPressed:p.mouseIsPressed,mouseButton:p.mouseButton,mouseX:p.mouseX,mouseY:p.mouseY,movedX:p.movedX,movedY:p.movedY,touches:p.touches};
    Object.assign(p,{
      mouseIsPressed:!!mouse,mouseButton:mouse?.button===2?p.RIGHT:p.LEFT,
      mouseX:Math.max(1,Math.min(p.width-1,point.x)),mouseY:Math.max(1,Math.min(p.height-1,point.y)),
      movedX:mouse?.dx||0,movedY:mouse?.dy||0,touches:this.touches(),_mouseWheelDeltaY:this.wheel
    });
    try {p.orbitControl();}
    finally {
      Object.assign(p,saved);p._mouseWheelDeltaY=0;this.wheel=0;
      for(const pointer of this.pointers.values()){pointer.dx=0;pointer.dy=0;}
    }
  }
}
window.HumanaInteraction=HumanaInteraction;
