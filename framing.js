/* Encuadre ortográfico seguro. Se ajusta la cámara, manteniendo intactas las
   órbitas de cada esfera y un margen visible incluso al girar o hacer zoom. */
class HumanaFraming {
  constructor() { this.reset(); }
  reset() { this.requested=1;this.applied=1; }
  state() { return {requested:this.requested,applied:this.applied}; }
  static margin(w,h) { return Math.max(16,Math.min(w,h)*.035); }
  static projection(camera,w,h,zoom,distance,radius) {
    camera.ortho(-w/(2*zoom),w/(2*zoom),-h/(2*zoom),h/(2*zoom),0,distance+radius*2+500);
  }
  restore(state,camera,w,h) {
    Object.assign(this,state);
    const distance=Math.hypot(camera.eyeX-camera.centerX,camera.eyeY-camera.centerY,camera.eyeZ-camera.centerZ);
    HumanaFraming.projection(camera,w,h,this.applied,distance,Math.max(w,h));
  }
  fit(camera,w,h,radii,normalizedRadius,sphereRadius,points=null) {
    const current=Math.abs(camera.projMatrix.mat4[0]*w/2);
    // Solo interpretar como intención de zoom los cambios hechos fuera de
    // este ajuste; volver a girar restaura el acercamiento que permite la vista.
    if(Math.abs(current-this.applied)>Math.max(1e-5,this.applied*1e-5))this.requested=current;
    const view=camera.cameraMatrix.mat4;
    const right=[view[0],view[4],view[8]],up=[view[1],view[5],view[9]],normal=[view[2],view[6],view[10]];
    // La composición de apertura ocupa también las esquinas del formato.
    // Medir sus posiciones reales conserva ese encuadre y sigue evitando
    // recortes al girar, orbitar o añadir nuevos puntos.
    const extent=axis=>points
      ? Math.max(0,...points.map(p=>Math.abs(axis[0]*p.x+axis[1]*p.y+axis[2]*p.z)))
      : normalizedRadius*Math.hypot(axis[0]*radii.x,axis[1]*radii.y,axis[2]*radii.z);
    const ex=extent(right)+sphereRadius,ey=extent(up)+sphereRadius;
    const margin=HumanaFraming.margin(w,h);
    const maxZoom=Math.min((w/2-margin)/ex,(h/2-margin)/ey);
    const wanted=Math.max(.01,this.requested),band=Math.max(.001,maxZoom*.08);
    const blend=points?0:Math.max(0,band-Math.abs(wanted-maxZoom))/band;
    const zoom=Math.max(.001,Math.min(wanted,maxZoom)-blend*blend*band/4);
    const target=[camera.centerX,camera.centerY,camera.centerZ];
    const dot=axis=>axis.reduce((sum,value,i)=>sum+value*target[i],0);
    const clamp=(v,limit)=>Math.min(limit,Math.max(-limit,v));
    const panX=clamp(dot(right),Math.max(0,(w/2-margin)/zoom-ex));
    const panY=clamp(dot(up),Math.max(0,(h/2-margin)/zoom-ey));
    const center=right.map((value,i)=>value*panX+up[i]*panY);
    const radius=normalizedRadius*Math.max(radii.x,radii.y,radii.z)+sphereRadius;
    const distance=Math.max(radius+100,Math.hypot(camera.eyeX-camera.centerX,camera.eyeY-camera.centerY,camera.eyeZ-camera.centerZ));
    camera.camera(...center.map((value,i)=>value+normal[i]*distance),...center,camera.upX,camera.upY,camera.upZ);
    HumanaFraming.projection(camera,w,h,zoom,distance,radius);
    this.applied=zoom;
  }
  static fitRecorded(frame,sphereRadius) {
    const original=frame.project,cx=frame.width/2,cy=frame.height/2;
    let ex=0,ey=0;
    for(const p of frame.positions)for(const point of [p,p.linea,...p.estela]) {
      const screen=original(point);ex=Math.max(ex,Math.abs(screen.x-cx));ey=Math.max(ey,Math.abs(screen.y-cy));
    }
    if(frame.connections==='centro') {
      const center=original({x:0,y:0,z:0});ex=Math.max(ex,Math.abs(center.x-cx));ey=Math.max(ey,Math.abs(center.y-cy));
    }
    const margin=HumanaFraming.margin(frame.width,frame.height),radius=sphereRadius*frame.zoom;
    const scale=Math.min(1,(cx-margin)/(ex+radius||1),(cy-margin)/(ey+radius||1));
    frame.zoom*=scale;
    frame.project=p=>{const s=original(p);return {...s,x:cx+(s.x-cx)*scale,y:cy+(s.y-cy)*scale};};
  }
}
window.HumanaFraming=HumanaFraming;
