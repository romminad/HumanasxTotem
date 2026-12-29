/* Contenedor WebM para los fotogramas VP9/VP8 generados con WebCodecs.
   Los timestamps y la duración son explícitos: un loop no cambia de duración
   aunque el ordenador tarde más de diez segundos en preparar sus fotogramas. */
window.HumanaVideo=(()=>{
  const juntar=partes=>{
    const resultado=new Uint8Array(partes.reduce((n,p)=>n+p.length,0));
    let offset=0;for(const p of partes){resultado.set(p,offset);offset+=p.length;}return resultado;
  };
  const entero=valor=>{
    let largo=1;while(valor>=256**largo)largo++;
    const bytes=new Uint8Array(largo);
    for(let i=largo-1;i>=0;i--){bytes[i]=valor%256;valor=Math.floor(valor/256);}return bytes;
  };
  const tamano=valor=>{
    let largo=1;while(valor>=2**(7*largo)-1)largo++;
    const bytes=new Uint8Array(largo);
    for(let i=largo-1;i>=0;i--){bytes[i]=valor%256;valor=Math.floor(valor/256);}
    bytes[0]|=1<<(8-largo);return bytes;
  };
  const elemento=(id,contenido)=>juntar([entero(id),tamano(contenido.length),contenido]);
  const numero=(id,v)=>elemento(id,entero(v));
  const texto=(id,v)=>elemento(id,new TextEncoder().encode(v));
  const grupo=(id,partes)=>elemento(id,juntar(partes));
  function webm(chunks,width,height,duration,colorSpace={},codec='vp8') {
    const cabecera=grupo(0x1a45dfa3,[
      numero(0x4286,1),numero(0x42f7,1),numero(0x42f2,4),numero(0x42f3,8),
      texto(0x4282,'webm'),numero(0x4287,4),numero(0x4285,2)
    ]);
    const duracion=new Uint8Array(8);new DataView(duracion.buffer).setFloat64(0,duration*1000);
    const info=grupo(0x1549a966,[numero(0x2ad7b1,1000000),elemento(0x4489,duracion),texto(0x4d80,'Humanas'),texto(0x5741,'Humanas')]);
    const matrices={rgb:0,bt709:1,bt470bg:5,smpte170m:6,'bt2020-ncl':9};
    const transferencias={bt709:1,smpte170m:6,linear:8,'iec61966-2-1':13,'smpte2084':16,'arib-std-b67':18};
    const primarias={bt709:1,bt470bg:5,smpte170m:6,bt2020:9};
    const color=grupo(0x55b0,[
      numero(0x55b1,matrices[colorSpace.matrix]??2),numero(0x55b2,8),
      numero(0x55b9,colorSpace.fullRange===true?2:colorSpace.fullRange===false?1:0),
      numero(0x55ba,transferencias[colorSpace.transfer]??2),numero(0x55bb,primarias[colorSpace.primaries]??2)
    ]);
    const tracks=grupo(0x1654ae6b,[grupo(0xae,[
      numero(0xd7,1),numero(0x73c5,1),numero(0x83,1),texto(0x86,codec.startsWith('vp09')?'V_VP9':'V_VP8'),
      numero(0x23e383,33333333),grupo(0xe0,[numero(0xb0,width),numero(0xba,height),color])
    ])]);
    const clusters=[];let bloques=[],inicio=0;
    const cerrarCluster=()=>{
      if(bloques.length)clusters.push(grupo(0x1f43b675,[numero(0xe7,inicio),...bloques]));
      bloques=[];
    };
    for(const chunk of chunks){
      const tiempo=Math.round(chunk.timestamp/1000);
      // El timestamp de SimpleBlock es un entero con signo de 16 bits.
      // Dividir los vídeos largos evita que se vuelva negativo a los 32,7 s.
      if(tiempo-inicio>=30000){cerrarCluster();inicio=tiempo;}
      const bloque=new Uint8Array(4+chunk.data.length);bloque[0]=0x81;
      new DataView(bloque.buffer).setInt16(1,tiempo-inicio);
      bloque[3]=chunk.key?0x80:0;bloque.set(chunk.data,4);bloques.push(elemento(0xa3,bloque));
    }
    cerrarCluster();
    return new Blob([cabecera,grupo(0x18538067,[info,tracks,...clusters])],{type:'video/webm'});
  }
  // MediaRecorder escribe WebM como un stream, a menudo sin duración.
  // Completar Info y retirar índices opcionales conserva sus bloques de vídeo.
  async function withDuration(blob,duration) {
    const source=new Uint8Array(await blob.arrayBuffer());
    function leer(offset,id=false) {
      let largo=1,mask=0x80;
      while(largo<8&&!(source[offset]&mask)){largo++;mask>>=1;}
      let valor=id?source[offset]:source[offset]&(mask-1);
      let desconocido=!id&&valor===mask-1;
      for(let i=1;i<largo;i++){valor=valor*256+source[offset+i];desconocido=desconocido&&source[offset+i]===255;}
      return {largo,valor,desconocido};
    }
    function nodo(offset,limite) {
      const id=leer(offset,true),size=leer(offset+id.largo);
      const data=offset+id.largo+size.largo,end=size.desconocido?limite:data+size.valor;
      if(data>limite||end>limite||end<=offset)throw Error('WebM incompleto');
      return {id:id.valor,start:offset,data,end};
    }
    try {
      let segment,offset=0;
      while(offset<source.length){const n=nodo(offset,source.length);if(n.id===0x18538067){segment=n;break;}offset=n.end;}
      if(!segment)return blob;
      const hijos=[];
      for(let p=segment.data;p<segment.end;){const n=nodo(p,segment.end);hijos.push(n);p=n.end;}
      const info=hijos.find(n=>n.id===0x1549a966);if(!info)return blob;
      let escala=1000000;const contenido=[];
      for(let p=info.data;p<info.end;){
        const n=nodo(p,info.end);
        if(n.id===0x2ad7b1){escala=0;for(let i=n.data;i<n.end;i++)escala=escala*256+source[i];}
        if(n.id!==0x4489)contenido.push(source.slice(n.start,n.end));p=n.end;
      }
      const valor=new Uint8Array(8);new DataView(valor.buffer).setFloat64(0,duration*1000000000/escala);
      const nuevoInfo=grupo(0x1549a966,[...contenido,elemento(0x4489,valor)]);
      const partes=hijos.filter(n=>n.id!==0x114d9b74&&n.id!==0x1c53bb6b).map(n=>n===info?nuevoInfo:source.slice(n.start,n.end));
      // Los clusters de MediaRecorder pueden tener tamaño desconocido: mantener
      // también el segmento como stream evita un padre de tamaño finito.
      const segmentoAbierto=new Uint8Array([0x18,0x53,0x80,0x67,0x01,0xff,0xff,0xff,0xff,0xff,0xff,0xff]);
      return new Blob([source.slice(0,segment.start),segmentoAbierto,...partes,source.slice(segment.end)],{type:blob.type});
    }catch{return blob;}
  }
  return {webm,withDuration};
})();
