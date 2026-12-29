/* Exportación del artwork sin UI. No depende de la disposición del panel.
   PNG = fotograma actual; Loop = secuencia completa; Grabación = vista en vivo. */
class HumanaExporter {
  constructor(artwork,onStatus) {
    this.artwork=artwork;this.onStatus=onStatus;this.busy=false;this.stopRecording=null;
  }
  status(message,extra={}) { this.onStatus({message,busy:this.busy,...extra}); }
  makeCanvas() {
    const state=this.artwork.getState();
    const [w,h]=state.resolucionExportacion||state.resolucion;
    const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
    return canvas;
  }
  context(canvas) {
    return canvas.getContext('2d',{alpha:false,colorSpace:'srgb'});
  }
  bitrate(canvas) {
    // Más margen para degradados y contornos finos, también en vídeo vertical.
    return Math.round(Math.max(12000000,Math.min(50000000,canvas.width*canvas.height*30*.5)));
  }
  async encoderConfig(canvas) {
    const base={width:canvas.width,height:canvas.height,bitrate:this.bitrate(canvas),framerate:30,bitrateMode:'variable',latencyMode:'quality',alpha:'discard'};
    const level=canvas.width*canvas.height>2073600?'33':'2a';
    const candidates=[];
    // MP4/H.264 es la salida principal para QuickTime y Finder. Conservar
    // WebM solo para navegadores que no ofrezcan un codificador AVC.
    if(window.HumanaMp4)for(const profile of ['6400','4d00'])candidates.push({...base,codec:'avc1.'+profile+level,avc:{format:'avc'}});
    candidates.push({...base,codec:canvas.width*canvas.height>2359296?'vp09.00.51.08':'vp09.00.40.08'});
    for(const config of candidates) {
      try {if((await VideoEncoder.isConfigSupported(config)).supported)return config;}catch{/* Probar el siguiente códec. */}
    }
    return null;
  }
  download(blob,name) {
    const url=URL.createObjectURL(blob),link=document.createElement('a');
    link.href=url;link.download=name;document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
  }
  async png() {
    if(this.busy)return;
    this.busy=true;this.status('Preparando PNG…');
    try {
      await document.fonts.ready;
      const canvas=this.makeCanvas();
      this.artwork.composite(this.context(canvas),canvas.width,canvas.height);
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
      if(!blob)throw Error('No se pudo crear el PNG.');
      this.download(blob,'humanas-'+this.artwork.getState().formato.replace(':','x')+'.png');
      this.busy=false;this.status('PNG exportado.');
    } catch(error) {this.busy=false;this.status(error.message,{error:true});}
  }
  async record({loop=false,duration=this.artwork.getState().duracion??15,realTime=false}={}) {
    if(this.busy)return;
    if(loop&&!realTime&&window.VideoEncoder&&window.VideoFrame)return this.encodeLoop(duration);
    if(!loop&&!realTime&&window.VideoEncoder&&window.VideoFrame&&this.artwork.createRecording)return this.recordLive(duration);
    if(!window.MediaRecorder||!HTMLCanvasElement.prototype.captureStream) {
      this.status('Este navegador no permite grabar el canvas. Usa PNG o abre el proyecto en Chrome o Safari.',{error:true});return;
    }
    const mime=['video/mp4;codecs=avc1.640033','video/mp4','video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm'].find(type=>MediaRecorder.isTypeSupported(type));
    if(!mime){this.status('No hay un formato de vídeo compatible en este navegador.',{error:true});return;}
    this.busy=true;this.status('Preparando '+(loop?'loop':'grabación')+'…',{recording:true,progress:0});
    const previous=this.artwork.getState();
    let stream,recorder,unsubscribe,timer,frameTimer,cancelled=false,startedLoop=false;
    try {
      await document.fonts.ready;
      const canvas=this.makeCanvas(),ctx=this.context(canvas);
      if(loop){
        this.artwork.beginLoopCapture(duration*1000,true);startedLoop=true;
        this.artwork.renderLoopFrame(0,true);
      }
      else this.artwork.setAnimation(true);
      this.artwork.composite(ctx,canvas.width,canvas.height);
      stream=canvas.captureStream(30);
      const track=stream.getVideoTracks()[0];if(track)track.contentHint='detail';
      recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:this.bitrate(canvas)});
      const chunks=[];
      const finished=new Promise((resolve,reject)=>{
        recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
        recorder.onstop=()=>resolve();
        recorder.onerror=e=>reject(e.error||Error('La grabación se interrumpió.'));
      });
      this.stopRecording=()=>{cancelled=true;if(recorder.state!=='inactive')recorder.stop();};
      recorder.start(250);
      const start=performance.now();let lastStatus=0,renderedFrames=0;
      const update=()=>{
        const elapsed=(performance.now()-start)/1000;
        // El fallback también tiene su propio reloj. Funciona aunque la vista
        // previa estuviera pausada; el estado de «Animación» se conserva.
        if(loop)this.artwork.renderLoopFrame(Math.min(1,elapsed/duration),renderedFrames++%4===0);
        this.artwork.composite(ctx,canvas.width,canvas.height);
        if(loop&&typeof track?.requestFrame==='function')track.requestFrame();
        if(elapsed-lastStatus>.1){lastStatus=elapsed;this.status((loop?'Loop':'Grabando')+' · '+Math.min(duration,elapsed).toFixed(1)+' / '+duration+' s',{recording:true,progress:Math.min(1,elapsed/duration)});}
      };
      if(loop)frameTimer=setInterval(update,1000/30);
      else unsubscribe=this.artwork.onFrame(update);
      timer=setTimeout(()=>{if(recorder.state!=='inactive')recorder.stop();},duration*1000);
      await finished;
      if(!cancelled) {
        let blob=new Blob(chunks,{type:recorder.mimeType});
        if(!blob.size)throw Error('La grabación no generó fotogramas.');
        if(recorder.mimeType.includes('webm'))blob=await window.HumanaVideo.withDuration(blob,duration);
        const extension=recorder.mimeType.includes('mp4')?'mp4':'webm';
        this.download(blob,'humanas-'+(loop?'loop':'grabacion')+'-'+duration+'s.'+extension);
        this.status((loop?'Loop':'Grabación')+' de '+duration+' s exportado (.'+extension+').',{recording:false});
      }else this.status('Grabación cancelada.',{recording:false});
    }catch(error){this.status(error.message||'No se pudo exportar el vídeo.',{error:true,recording:false});}
    finally {
      clearTimeout(timer);clearInterval(frameTimer);unsubscribe?.();
      if(recorder&&recorder.state!=='inactive')recorder.stop();
      stream?.getTracks().forEach(track=>track.stop());
      if(startedLoop)this.artwork.endLoopCapture();
      else {this.artwork.setAnimation(previous.animando);if(previous.mover)this.artwork.setMoveMode(true);}
      this.stopRecording=null;this.busy=false;this.onStatus({busy:false,recording:false});
    }
  }
  // Un único codificador para el loop y la grabación de cámara. Los tiempos
  // pertenecen al vídeo, no al ritmo al que el ordenador consigue codificarlo.
  async encodeFrames(canvas,config,duration,renderFrame,isCancelled,onProgress) {
    let encoder,output,source;
    try {
      const mp4=config.codec.startsWith('avc1');
      const chunks=[];let encoderError,colorSpace;
      if(mp4) {
        const M=window.HumanaMp4;
        output=new M.Output({format:new M.Mp4OutputFormat({fastStart:'in-memory'}),target:new M.BufferTarget()});
        // CanvasSource conserva tiempos, orden y metadatos del codificador,
        // incluidas las peculiaridades de H.264 en VideoToolbox de macOS.
        source=new M.CanvasSource(canvas,{
          codec:'avc',fullCodecString:config.codec,
          quality:new M.Quality({bitrate:config.bitrate}),
          latencyMode:'quality',alpha:'discard',keyFrameInterval:1
        });
        output.addVideoTrack(source,{frameRate:30});
        await output.start();
      } else {
        encoder=new VideoEncoder({
          output(chunk,metadata){
            const data=new Uint8Array(chunk.byteLength);chunk.copyTo(data);
            chunks.push({data,timestamp:chunk.timestamp,key:chunk.type==='key'});
            if(metadata?.decoderConfig?.colorSpace)colorSpace=metadata.decoderConfig.colorSpace;
          },
          error(error){encoderError=error;}
        });
        encoder.configure(config);
      }
      const frames=Math.round(duration*30);
      for(let frame=0;frame<frames&&!isCancelled();frame++) {
        if(encoderError)throw encoderError;
        renderFrame(frame,frames);
        if(mp4)await source.add(frame/30,1/30,{keyFrame:frame%30===0});
        else {
          const image=new VideoFrame(canvas,{timestamp:Math.round(frame*1000000/30),duration:Math.round(1000000/30)});
          try{encoder.encode(image,{keyFrame:frame%30===0});}finally{image.close();}
          if(encoder.encodeQueueSize>6)await encoder.flush();
        }
        if(frame%4===0){onProgress(frame/frames);await new Promise(requestAnimationFrame);}
      }
      if(encoder)await encoder.flush();
      if(isCancelled())return null;
      let blob;
      if(mp4){source.close();await output.finalize();blob=new Blob([output.target.buffer],{type:'video/mp4'});}
      else blob=window.HumanaVideo.webm(chunks,canvas.width,canvas.height,duration,colorSpace,config.codec);
      return isCancelled()?null:{blob,extension:mp4?'mp4':'webm'};
    }finally{
      if(encoder&&encoder.state!=='closed')encoder.close();
      if(output&&output.state!=='finalized')await output.cancel();
    }
  }
  async recordLive(duration) {
    this.busy=true;this.status('Preparando grabación…',{recording:true,progress:0});
    const previous=this.artwork.getState();
    let cancelled=false,started=false,restored=false,timer,unsubscribe,resume;
    this.stopRecording=()=>{cancelled=true;};
    const restore=()=>{
      if(!started||restored)return;
      restored=true;this.artwork.setAnimation(previous.animando);
      if(previous.mover)this.artwork.setMoveMode(true);
    };
    try {
      await document.fonts.ready;
      const canvas=this.makeCanvas(),config=await this.encoderConfig(canvas);
      if(cancelled){this.status('Grabación cancelada.',{recording:false});return;}
      if(!config){this.busy=false;return await this.record({duration,realTime:true});}
      this.artwork.setAnimation(true);started=true;
      const recording=this.artwork.createRecording(),start=performance.now();
      recording.capture(0);
      await new Promise((resolve,reject)=>{
        let finished=false,lastStatus=0;
        const finish=error=>{
          if(finished)return;finished=true;
          clearTimeout(timer);unsubscribe?.();
          try {if(!cancelled&&!error)recording.capture(duration);}catch(failure){error=failure;}
          if(error)reject(error);else resolve();
        };
        this.stopRecording=()=>{cancelled=true;finish();};
        unsubscribe=this.artwork.onFrame(()=>{
          const elapsed=(performance.now()-start)/1000;
          if(elapsed>=duration){finish();return;}
          try {recording.capture(elapsed);}catch(error){finish(error);return;}
          if(elapsed-lastStatus>.1){lastStatus=elapsed;this.status('Grabando · '+elapsed.toFixed(1)+' / '+duration+' s',{recording:true,progress:elapsed/duration});}
        });
        timer=setTimeout(()=>finish(),duration*1000);
        this.status('Grabando · 0.0 / '+duration+' s',{recording:true,progress:0});
      });
      restore();
      this.stopRecording=()=>{cancelled=true;};
      if(!cancelled) {
        // La captura ya terminó: liberar la GPU de la preview mientras se
        // preparan los fotogramas finales, conservando sus relojes al volver.
        resume=this.artwork.suspendRendering?.();
        const ctx=this.context(canvas);
        const result=await this.encodeFrames(canvas,config,duration,
          frame=>recording.composite(ctx,canvas.width,canvas.height,frame/30),
          ()=>cancelled,
          progress=>this.status('Preparando grabación · '+Math.round(progress*100)+'%',{recording:true,progress})
        );
        if(result){
          this.download(result.blob,'humanas-grabacion-'+duration+'s.'+result.extension);
          this.status('Grabación de '+duration+' s exportada (.'+result.extension+' · 30 fps).',{recording:false});
        }
      }
      if(cancelled)this.status('Grabación cancelada.',{recording:false});
    }catch(error){this.status(error.message||'No se pudo preparar la grabación.',{error:true,recording:false});}
    finally{
      clearTimeout(timer);unsubscribe?.();restore();resume?.();
      this.busy=false;this.stopRecording=null;this.onStatus({busy:false,recording:false});
    }
  }
  async encodeLoop(duration) {
    this.busy=true;this.status('Preparando loop…',{recording:true,progress:0});
    let cancelled=false,capturing=false;
    this.stopRecording=()=>{cancelled=true;};
    try {
      await document.fonts.ready;
      const canvas=this.makeCanvas(),ctx=this.context(canvas),config=await this.encoderConfig(canvas);
      if(!config){this.busy=false;return await this.record({loop:true,duration,realTime:true});}
      this.artwork.beginLoopCapture(duration*1000,true);capturing=true;
      const result=await this.encodeFrames(canvas,config,duration,
        (frame,frames)=>{
          this.artwork.renderLoopFrame(frame/frames,frame%4===0);
          this.artwork.composite(ctx,canvas.width,canvas.height);
        },()=>cancelled,
        progress=>this.status('Preparando loop · '+Math.round(progress*100)+'%',{recording:true,progress})
      );
      if(result){
        this.download(result.blob,'humanas-loop-'+duration+'s.'+result.extension);
        this.status('Loop de '+duration+' s exportado (.'+result.extension+').'+(result.extension==='mp4'?'':' Este WebM se reproduce en un navegador compatible.'),{recording:false});
      }else this.status('Grabación cancelada.',{recording:false});
    }catch(error){this.status(error.message||'No se pudo preparar el loop.',{error:true,recording:false});}
    finally{
      if(capturing)this.artwork.endLoopCapture();
      this.busy=false;this.stopRecording=null;this.onStatus({busy:false,recording:false});
    }
  }
  cancel(){this.stopRecording?.();}
}
window.HumanaExporter=HumanaExporter;
