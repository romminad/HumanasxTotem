/* Grabación de movimiento y cámara, sin capturar bitmaps de la preview.
   La composición final reconstruye muestras uniformes a cualquier resolución. */
class HumanaRecording {
  constructor({width,height,type,color='#000',connections,pairs,sphereRadius=10,trail,snapshot,draw}) {
    Object.assign(this,{width,height,type,color,connections,pairs,sphereRadius,trail,snapshot,draw});
    this.samples=[];
  }
  static multiply(a,b) {
    const matrix=Array(16).fill(0);
    for(let column=0;column<4;column++)for(let row=0;row<4;row++)for(let k=0;k<4;k++) {
      matrix[column*4+row]+=a[k*4+row]*b[column*4+k];
    }
    return matrix;
  }
  capture(time) {
    const frame={...this.snapshot(),time};
    const last=this.samples.at(-1);
    if(last&&time<last.time)return;
    if(last?.time===time)this.samples[this.samples.length-1]=frame;
    else this.samples.push(frame);
  }
  at(time) {
    if(!this.samples.length)throw Error('Faltan muestras de la grabación.');
    let low=0,high=this.samples.length-1;
    while(low<high) {
      const mid=Math.ceil((low+high)/2);
      if(this.samples[mid].time<=time)low=mid;else high=mid-1;
    }
    const a=this.samples[low],b=this.samples[Math.min(low+1,this.samples.length-1)];
    const f=Math.min(1,Math.max(0,(time-a.time)/(b.time-a.time||1)));
    const mix=(x,y)=>x+(y-x)*f;
    const vector=(x,y)=>({x:mix(x.x,y.x),y:mix(x.y,y.y),z:mix(x.z,y.z)});
    return {
      now:mix(a.now,b.now),zoom:mix(a.zoom,b.zoom),
      matrix:a.matrix.map((value,i)=>mix(value,b.matrix[i])),
      positions:a.positions.map((p,i)=>({
        ...vector(p,b.positions[i]),linea:vector(p.linea,b.positions[i].linea),
        returnFactor:mix(p.returnFactor??1,b.positions[i].returnFactor??1),estela:[]
      }))
    };
  }
  composite(ctx,w,h,time) {
    const frame={...this.at(time),width:this.width,height:this.height,type:this.type,color:this.color,connections:this.connections,pairs:this.pairs};
    // El trail usa el mismo historial de movimiento, proyectado con la cámara
    // actual del fotograma; nunca se acumulan manchas ni copias de píxeles.
    for(let m=1;m<=this.trail.samples;m++) {
      const previous=this.at(time-this.trail.duration/1000*m/this.trail.samples);
      frame.positions.forEach((p,i)=>{
        const older=previous.positions[i];
        if(Math.hypot(p.x-older.x,p.y-older.y,p.z-older.z)>.15) {
          p.estela.push({...older,opacidad:this.trail.opacity*(1-m/(this.trail.samples+1))});
        }
      });
    }
    frame.project=p=>{
      const m=frame.matrix;
      const value=row=>m[row]*p.x+m[row+4]*p.y+m[row+8]*p.z+m[row+12];
      const divisor=value(3)||1;
      return {x:(value(0)/divisor+1)*this.width/2,y:(1-value(1)/divisor)*this.height/2,z:value(2)/divisor};
    };
    window.HumanaFraming.fitRecorded(frame,this.sphereRadius);
    this.draw(ctx,w,h,frame);
  }
}
window.HumanaRecording=HumanaRecording;
