/* Etiquetas que siguen a las esferas y siempre miran a la cámara.
   El lado y la separación se eligen una vez por composición. La rotación no
   cambia la orientación, el orden de las letras ni el lado del anclaje.
   Los márgenes desplazan el bloque gradualmente, sin invertir el anclaje. */
const TIPOGRAFIA = {escala:.8,escalaVertical:1.133,margen:.045,margenMinimo:12,bordeSuave:28,lineaMaxima:'TELAR DE DESARROLLO',maxLineas:3};
const RITMOS_TEXTO = [
  {delay:0,step:29,fade:180,word:70,max:2100},
  {delay:320,step:43,fade:260,word:110,max:2500},
  {delay:760,step:25,fade:200,word:45,max:1900},
  {delay:1110,step:38,fade:290,word:90,max:2350},
  {delay:1570,step:48,fade:190,word:65,max:2700},
  {delay:1940,step:33,fade:240,word:130,max:2200}
];

class HumanaTypography {
  constructor() {
    this.texts=Array(2).fill('');
    this.starts=Array(2).fill(0);
    this.anchors=[];
    this.labelCount=0;
    this.version=0;
    this.cache=null;
    this.surfaces=new Map();
    this.segmenter=window.Intl?.Segmenter?new Intl.Segmenter('es',{granularity:'grapheme'}):null;
  }
  characters(text) {
    return this.segmenter?Array.from(this.segmenter.segment(text),item=>item.segment):Array.from(text);
  }
  setText(index,text,time) {
    if(this.texts[index]===text)return;
    this.texts[index]=text;this.starts[index]=time;this.invalidate();
  }
  resize(count,time) {
    if(count===this.texts.length)return;
    this.texts=Array.from({length:count},(_,i)=>this.texts[i]??'');
    this.starts=Array.from({length:count},(_,i)=>this.starts[i]??time+this.delay(i));
    this.invalidate();
  }
  setAnchors(anchors,labelCount) {
    this.anchors=anchors.map(p=>({...p}));this.labelCount=labelCount;
    this.version++;this.invalidate();
  }
  profile(index) { return RITMOS_TEXTO[index%RITMOS_TEXTO.length]; }
  delay(index) { return this.profile(index).delay; }
  restart(time,delay=0) {
    this.starts=this.starts.map((_,i)=>time+delay+this.delay(i));
  }
  shiftClock(offset) { this.starts=this.starts.map(time=>time+offset); }
  invalidate() { this.cache=null;this.surfaces.clear(); }
  margin(width,height) {
    return Math.max(TIPOGRAFIA.margenMinimo,Math.min(width,height)*TIPOGRAFIA.margen);
  }
  // Unión cuadrática con derivada continua: acompaña a la esfera en el
  // interior y se desliza hasta el margen sin un cambio brusco de posición.
  fitAxis(value,min,max) {
    if(max<=min)return min;
    const band=Math.min(TIPOGRAFIA.bordeSuave,(max-min)/2);
    if(value<min-band)return min;
    if(value<min+band)return min+(value-min+band)**2/(4*band);
    if(value>max+band)return max;
    if(value>max-band)return max-(max+band-value)**2/(4*band);
    return value;
  }
  wrap(ctx,text,maxWidth) {
    const paragraphs=text.replace(/\\n/g,'\n').split('\n').map(line=>line.trim().replace(/\s+/g,' '));
    const budget=Math.max(TIPOGRAFIA.maxLineas,paragraphs.length);
    const options=paragraphs.map(paragraph=>{
      const units=[];
      paragraph.split(' ').forEach((word,index)=>{
        let chunk='',first=true;
        const push=()=>{units.push({text:chunk,space:index>0&&first});first=false;chunk='';};
        for(const character of this.characters(word)) {
          if(chunk&&ctx.measureText(chunk+character).width>maxWidth)push();
          chunk+=character;
        }
        push();
      });
      const n=units.length,cache=new Map(),choices=[];
      const segment=(from,to)=>{
        const key=from+':'+to;if(cache.has(key))return cache.get(key);
        const line=units.slice(from,to).map((unit,i)=>(i&&unit.space?' ':'')+unit.text).join('');
        const value={line,width:ctx.measureText(line).width};cache.set(key,value);return value;
      };
      for(let count=1;count<=Math.min(budget,n);count++) {
        const costs=Array.from({length:count+1},()=>Array(n+1).fill(Infinity));
        const cuts=Array.from({length:count+1},()=>Array(n+1).fill(-1));costs[0][0]=0;
        for(let row=1;row<=count;row++)for(let end=row;end<=n;end++)for(let start=row-1;start<end;start++) {
          if(!Number.isFinite(costs[row-1][start]))continue;
          const width=segment(start,end).width,overflow=Math.max(0,width-maxWidth);
          const score=costs[row-1][start]+width*width+overflow*overflow*1000000;
          if(score<costs[row][end]){costs[row][end]=score;cuts[row][end]=start;}
        }
        const lines=[],widths=[];let end=n;
        for(let row=count;row>0;row--){const start=cuts[row][end],part=segment(start,end);lines.unshift(part.line);widths.unshift(part.width);end=start;}
        choices.push({lines,widths,score:costs[count][n]});
      }
      return choices;
    });
    let fallback;
    // Usar el menor número de filas que quepa; conservar los saltos manuales.
    // Si tres filas no bastan, layout reduce el tamaño sin superar el ancho.
    for(let rows=paragraphs.length;rows<=budget;rows++) {
      let best=null;
      const choose=(index,remaining,lines,widths,score)=>{
        if(index===options.length){if(!remaining&&(!best||score<best.score))best={lines,widths,score};return;}
        for(const option of options[index]) {
          if(option.lines.length>remaining-(options.length-index-1))continue;
          choose(index+1,remaining-option.lines.length,[...lines,...option.lines],[...widths,...option.widths],score+option.score);
        }
      };
      choose(0,rows,[],[],0);
      if(best){fallback=best.lines;if(best.widths.every(value=>value<=maxWidth+.001))return best.lines;}
    }
    return fallback||paragraphs;
  }

  layout(ctx,width,height) {
    const key=JSON.stringify([width,height,this.texts,this.version,TIPOGRAFIA.escala,TIPOGRAFIA.escalaVertical,TIPOGRAFIA.lineaMaxima,TIPOGRAFIA.maxLineas]);
    if(this.cache?.key===key)return this.cache;
    this.surfaces.clear();
    const size=Math.max(12,Math.min(width,height)*.021)*(height>width?TIPOGRAFIA.escalaVertical:1),lineHeight=size*1.2;
    const margin=this.margin(width,height);
    ctx.font=size+'px "Work Sans"';
    const nodes=this.anchors.map(p=>({x:p.x*width,y:p.y*height}));
    const occupied=[],labels=[];
    const overlap=(a,b)=>Math.max(0,Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x))*Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y));
    this.texts.forEach((text,index)=>{
      if(!text.trim()||index>=this.labelCount||!nodes[index])return;
      const anchor=nodes[index];
      const placement=width>height?this.anchors[index].placement:null;
      const labelSize=placement?height*placement.fontRatio/TIPOGRAFIA.escala:size,labelLineHeight=labelSize*1.2;
      ctx.font=labelSize+'px "Work Sans"';
      const referenceWidth=ctx.measureText(TIPOGRAFIA.lineaMaxima).width;
      const available=Math.max(width-margin-anchor.x-22,anchor.x-margin-22);
      const keepInitialLine=placement?.text===text;
      const maxWidth=keepInitialLine?width-2*margin-6:Math.max(1,Math.min(referenceWidth,width-2*margin-6,available));
      const lines=keepInitialLine?[text]:this.wrap(ctx,text,maxWidth);
      const measuredWidth=Math.max(...lines.map(line=>ctx.measureText(line).width));
      const scale=Math.min(1,maxWidth/(measuredWidth||1),(height-2*margin-4)/(lines.length*labelLineHeight))*TIPOGRAFIA.escala;
      const textWidth=measuredWidth*scale;
      const textHeight=lines.length*labelLineHeight*scale,d=22;
      const candidates=(placement?[[placement.x*width,placement.y*height,placement.sideX,placement.sideY]]:[
        [anchor.x+d,anchor.y-labelSize*TIPOGRAFIA.escala*.45,1,0],[anchor.x-d-textWidth,anchor.y-labelSize*TIPOGRAFIA.escala*.45,-1,0],
        [anchor.x+d,anchor.y-textHeight-8,1,-1],[anchor.x+d,anchor.y+12,1,1],
        [anchor.x-d-textWidth,anchor.y-textHeight-8,-1,-1],[anchor.x-d-textWidth,anchor.y+12,-1,1],
        [anchor.x-textWidth/2,anchor.y-d-textHeight,0,-1],[anchor.x-textWidth/2,anchor.y+d,0,1]
      ]).map(([x,y,sideX,sideY],i)=>{
        const box={x,y,w:textWidth+6,h:textHeight+4};
        const visible=overlap(box,{x:margin,y:margin,w:Math.max(0,width-2*margin),h:Math.max(0,height-2*margin)});
        const outside=Math.max(0,box.w*box.h-visible);
        const score=outside*8+occupied.reduce((n,b)=>n+overlap(box,b)*4,0)+nodes.reduce((n,p)=>n+overlap(box,{x:p.x-12,y:p.y-12,w:24,h:24}),0);
        return {...box,sideX,sideY,score:score+i*.01};
      });
      candidates.sort((a,b)=>a.score-b.score);
      const box=candidates[0];occupied.push(box);
      const rhythm=this.profile(index),glyphs=[];let order=0,clock=0;
      lines.forEach((line,row)=>{
        let prefix='';
        for(const character of this.characters(line)) {
          prefix+=character;
          glyphs.push({character,x:(ctx.measureText(prefix).width-ctx.measureText(character).width)*scale,y:row*labelLineHeight*scale,order,at:clock});
          const variation=.85+((order*13+index*7)%11)/10*.3;
          clock+=rhythm.step*variation+(character===' '?rhythm.word:0)+(/[,:;.!?]/.test(character)?rhythm.word:0);
          order++;
        }
        order++;clock+=rhythm.word+70;
      });
      const durationScale=Math.min(1,rhythm.max/(glyphs.at(-1)?.at||1));
      for(const glyph of glyphs)glyph.at*=durationScale;
      const edgeDirection=box.sideY||(anchor.y<height/2?1:-1);
      labels.push({index,box,fontSize:labelSize*scale,edgeDirection,offsetX:box.x-anchor.x,offsetY:box.y-anchor.y,lines,glyphs,count:order,rhythm});
    });
    this.cache={key,size:size*TIPOGRAFIA.escala,lineHeight:lineHeight*TIPOGRAFIA.escala,labels};return this.cache;
  }

  raster(label,elapsed,pixelX,pixelY,color) {
    const key=label.index+':'+pixelX+':'+pixelY;
    let surface=this.surfaces.get(key);
    if(!surface){
      const padding=Math.ceil(2*Math.max(pixelX,pixelY)),canvas=document.createElement('canvas');
      canvas.width=Math.ceil(label.box.w*pixelX)+padding*2;canvas.height=Math.ceil(label.box.h*pixelY)+padding*2;
      surface={canvas,ctx:canvas.getContext('2d',{colorSpace:'srgb'}),pixelX,pixelY,padding,elapsed:NaN,complete:false};
      this.surfaces.set(key,surface);
    }
    const complete=elapsed>=(label.glyphs.at(-1)?.at||0)+label.rhythm.fade;
    if(surface.color!==color||(surface.elapsed!==elapsed&&!(surface.complete&&complete))){
      const ctx=surface.ctx;ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,surface.canvas.width,surface.canvas.height);
      ctx.setTransform(pixelX,0,0,pixelY,surface.padding,surface.padding);
      ctx.font=label.fontSize+'px "Work Sans"';ctx.fillStyle=color;ctx.textBaseline='top';
      for(const glyph of label.glyphs){
        const t=Math.min(1,Math.max(0,(elapsed-glyph.at)/label.rhythm.fade));
        if(t<=0)continue;
        ctx.globalAlpha=t*t*t*(t*(t*6-15)+10);ctx.fillText(glyph.character,glyph.x,glyph.y);
      }
      surface.elapsed=elapsed;surface.complete=complete;surface.color=color;
    }
    return surface;
  }

  draw(ctx,{width,height,outputWidth=width,outputHeight=height,positions=[],nodeRadius=10,now,capture=null,color='#000'}) {
    ctx.save();ctx.scale(outputWidth/width,outputHeight/height);
    const layout=this.layout(ctx,width,height);
    ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
    ctx.font=layout.size+'px "Work Sans"';ctx.fillStyle=color;ctx.textBaseline='top';
    const clamp=v=>Math.min(1,Math.max(0,v));
    const ease=v=>v*v*v*(v*(v*6-15)+10);
    const transform=ctx.getTransform();
    const pixelX=Math.abs(transform.a)||1,pixelY=Math.abs(transform.d)||1;
    const margin=this.margin(width,height);
    for(const label of layout.labels) {
      const point=positions[label.index];if(!point)continue;
      const elapsed=capture?capture.time-capture.textStart-this.delay(label.index):now-this.starts[label.index];
      const envelope=point.returnFactor??1;
      const alpha=envelope*envelope;
      if(alpha<=0||elapsed<0)continue;
      // Se reserva todo el bloque desde la primera letra. El ajuste continuo
      // al margen no cambia líneas, lado, tamaño ni el reloj de aparición.
      const desiredX=point.x+label.offsetX+label.box.sideX*(nodeRadius-10);
      const desiredY=point.y+label.offsetY+label.box.sideY*(nodeRadius-10);
      const safeX=this.fitAxis(desiredX,margin,width-margin-label.box.w);
      // Si el margen empuja el bloque sobre su propia esfera, separarlo en
      // vertical progresivamente. La dirección se conserva por composición.
      const clearance=nodeRadius+8;
      const gap=Math.max(safeX-point.x,point.x-safeX-label.box.w,0);
      const avoid=ease(1-clamp(gap/clearance));
      const separated=label.edgeDirection<0
        ? Math.min(desiredY,point.y-clearance-label.box.h)
        : Math.max(desiredY,point.y+clearance);
      const safeY=this.fitAxis(desiredY+(separated-desiredY)*avoid,margin,height-margin-label.box.h);
      // Trasladar una capa estable a coordenadas continuas evita los saltos
      // de medio píxel y los cambios de hinting al rozar el borde.
      const surface=this.raster(label,elapsed,pixelX,pixelY,color);
      ctx.globalAlpha=alpha;
      ctx.drawImage(surface.canvas,safeX-surface.padding/pixelX,safeY-surface.padding/pixelY,surface.canvas.width/pixelX,surface.canvas.height/pixelY);
    }
    ctx.restore();
  }
}
window.HumanaTypography=HumanaTypography;
