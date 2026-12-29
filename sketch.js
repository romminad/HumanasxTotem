/* © 2026, Rommina Dolorier todos los derechos reservados.
   Creado para OFF, Chelas y código creativo.

   Motor del artwork. No consulta controles del panel: ui.js utiliza
   la API HumanaArtwork que se publica al final de este archivo.
*/

const OPCIONES = {
  diametro: 24, salida: 2400, escalonado: 75, ritmoOrbital:1.12,
  impulsoSalida: .22, impulsoRegreso: .28,
  retrasoLineas: 420, retrasoLineasPares: 45,
  retrasoTexto: 1100,
  regreso: 700, variacionRegreso: 350, escalonadoRegreso: 420,
  retrasoLineaRegreso: 65, pausaCentro: 160,
  diametroLinea: 1, separacion: 7.5, margenCentro:8,
  estelaDuracion: 120, estelaMuestras: 5, estelaOpacidad: 3
};
const FORMATOS = {
  '16:9': [1920, 1080], '4:5': [1080, 1350],
  '9:16': [1080, 1920], '1:1': [1080, 1080]
};
const MAX_TEXTOS = 16;
const COMPOSICION_INICIAL=window.HumanaInitialComposition;
const borradoresTexto=Array(MAX_TEXTOS).fill('');
const ajustes = {
  animando: false, cantidad: COMPOSICION_INICIAL.points.length, conexiones: 'pares', velocidad: .4,
  mover: false, formato: '16:9', color:'#000', escalaExportacion: 2, duracion:15, textos: COMPOSICION_INICIAL.labels.map(label=>label.text)
};
let composicionInicial=true;
let puntos = COMPOSICION_INICIAL.points.map(([x,y],i)=>({...crearPunto(i),x:x/COMPOSICION_INICIAL.width*2-1,y:y/COMPOSICION_INICIAL.height*2-1}));
let parejas = COMPOSICION_INICIAL.pairs.map(pair=>[...pair]);
let lienzo, camara, encuadre, shaderPuntos, inicioAnimacion = 0, inicioTexto = 0, tiempoOrbita = 0;
let mallaConexiones=null,capacidadConexiones=0;
let ultimoFotograma = null;
let posicionesActuales = [], reinicio = null, transicion = null;
let historialPosiciones=[],tipografia,anclasPendientes=true;
let fondoImagen = null, fondoURL = null, fondoNombre = 'Degradado original', fondoTipo = 'gradiente';
let arrastre = null, gestosCamara, capturaLoop = null, listo = false;
const cambios = new Set(), fotogramas = new Set();
const limitar = (v,a,b) => Math.min(b,Math.max(a,v));
const suave = t => t*t*t*(t*(t*6-15)+10);
// Un impulso breve adelanta el tramo rápido y alarga el frenado. La curva
// conserva velocidad y aceleración nulas en los extremos, sin sobrepasarlos.
const recorrido = (t,impulso) => {
  t=limitar(t,0,1);
  return suave(t+impulso*t*(1-t)*(2*t-.2));
};
const retrasoConexion = () => ajustes.conexiones==='pares'?OPCIONES.retrasoLineasPares:OPCIONES.retrasoLineas;
const finSalida = () => OPCIONES.salida + (puntos.length-1)*OPCIONES.escalonado + retrasoConexion();

function crearPunto(i,x=0,y=0,z=0) {
  const factor = Math.min(1,.96/(Math.hypot(x,y,z)||1));
  return {x:x*factor,y:y*factor,z:z*factor,
    velocidad:(.14+i*.018)*OPCIONES.ritmoOrbital*(i%2===0?1:-1), inclinacion:.35+(i%5)*.2};
}

function setup() {
  setAttributes('antialias',true);
  pixelDensity(Math.max(2,displayDensity()));
  const size = ajustarMarco();
  lienzo = createCanvas(size.w,size.h,WEBGL);
  lienzo.parent('sketch-container');
  lienzo.elt.setAttribute('aria-label','Artwork interactivo de Humanas');
  lienzo.elt.setAttribute('aria-describedby','perspectiva-ayuda');
  camara = createCamera();
  encuadre=new window.HumanaFraming();
  restablecerCamara();
  shaderPuntos = crearShaderPuntos();
  // La apertura muestra la composición resuelta. Reiniciar y Loop conservan
  // su propia entrada escalonada desde el centro y los textos por letras.
  inicioAnimacion = millis()-10000;
  tipografia=new window.HumanaTypography();
  tipografia.resize(ajustes.textos.length,inicioAnimacion);
  ajustes.textos.forEach((texto,i)=>tipografia.setText(i,texto,inicioAnimacion));
  programarTextos(inicioAnimacion);
  registrarGestos(lienzo.elt);
  document.addEventListener('visibilitychange',()=>{ultimoFotograma=millis();historialPosiciones=[];});
  new ResizeObserver(() => redimensionar()).observe(document.getElementById('workspace'));
  listo = true;
  posicionesActuales=calcularPosiciones(millis());ajustarEncuadre();dibujarEscena();
  actualizarCapas();
  document.fonts.ready.then(() => {tipografia.invalidate();dibujarTextos();});
  document.fonts.addEventListener('loadingdone',()=>tipografia.invalidate());
  document.dispatchEvent(new CustomEvent('humana:ready'));
  notificar();
}

function radios() {
  if(composicionInicial)return {x:width/2,y:height/2,z:Math.min(width,height)/2};
  const margen = OPCIONES.diametro/2 + 27;
  return {x:Math.max(1,width/2-margen),y:Math.max(1,height/2-margen),z:Math.max(1,Math.min(width,height)/2-margen)};
}

function ajustarMarco() {
  const area = document.getElementById('workspace');
  const css = getComputedStyle(area);
  const disponibleW = Math.max(100,area.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight));
  const ayuda=document.getElementById('perspectiva-ayuda');
  const espacioAyuda=ayuda.getBoundingClientRect().height+(parseFloat(css.rowGap)||0);
  const disponibleH = Math.max(100,area.clientHeight-parseFloat(css.paddingTop)-parseFloat(css.paddingBottom)-espacioAyuda);
  const [fw,fh] = FORMATOS[ajustes.formato];
  const escala = Math.min(disponibleW/fw,disponibleH/fh);
  const size = {w:Math.max(100,Math.floor(fw*escala)),h:Math.max(100,Math.floor(fh*escala))};
  const marco = document.getElementById('artboard');
  marco.style.width = size.w+'px'; marco.style.height = size.h+'px';
  marco.style.setProperty('--artwork-gradient',window.HumanaBackground.css(size.w,size.h));
  return size;
}

function redimensionar() {
  if (!lienzo) return;
  const zoom = Math.abs(camara.projMatrix.mat4[0]*width/2)||1;
  const size = ajustarMarco();
  if (size.w===width && size.h===height) return;
  resizeCanvas(size.w,size.h);
  historialPosiciones=[];tipografia.invalidate();
  const distancia=Math.hypot(camara.eyeX-camara.centerX,camara.eyeY-camara.centerY,camara.eyeZ-camara.centerZ);
  camara.ortho(-width/(2*zoom),width/(2*zoom),-height/(2*zoom),height/(2*zoom),0,distancia+Math.max(width,height)*6+1000);
  actualizarCapas();
}
function windowResized() { redimensionar(); }
function restablecerCamara() {
  encuadre?.reset();
  const distancia = Math.max(width,height)*3;
  camara.camera(0,0,distancia,0,0,0,0,1,0);
  camara.ortho(-width/2,width/2,-height/2,height/2,0,distancia*4);
}
function ajustarEncuadre() {
  if(!encuadre||!camara)return;
  const r=radios(),cloud=[];let radius=Math.max(.96,...puntos.map(p=>Math.hypot(p.x,p.y,p.z)));
  for(const p of posicionesActuales)for(const point of [p,p.linea,...p.estela]) {
    radius=Math.max(radius,Math.hypot(point.x/r.x,point.y/r.y,point.z/r.z));
    cloud.push(point);
  }
  encuadre.fit(camara,width,height,r,radius,OPCIONES.diametro/2,composicionInicial?cloud:null);
}

function estado() {
  return {...ajustes,textos:[...ajustes.textos],maxTextos:MAX_TEXTOS,listo,reiniciando:!!reinicio,
    fondoURL,fondoTipo,imagenNombre:fondoURL?fondoNombre:null,fondoNombre:fondoTipo==='imagen'?fondoNombre:'Degradado original',fondoGradiente:window.HumanaBackground.css(72,36,ajustes.formato!=='16:9'),resolucion:[...FORMATOS[ajustes.formato]],
    resolucionExportacion:FORMATOS[ajustes.formato].map(n=>n*ajustes.escalaExportacion)};
}
function notificar() { for (const cb of cambios) cb(estado()); }
function establecerAnimacion(activa) {
  if (capturaLoop) return;
  if(ajustes.animando!==!!activa)ultimoFotograma=millis();
  ajustes.animando = !!activa;
  if (activa) { ajustes.mover=false; arrastre=null; }
  document.getElementById('artboard').classList.toggle('is-moving',ajustes.mover);
  notificar();
}

function randomizarDestinos() {
  composicionInicial=false;
  const sector = Math.PI*2/puntos.length, giro = Math.random()*Math.PI*2;
  puntos.forEach((p,i) => {
    const a = giro+(i+(Math.random()-.5)*.4)*sector;
    const radio = .42+Math.random()*.51;
    p.x=Math.cos(a)*radio; p.y=Math.sin(a)*radio; p.z=0;
    delete p.inicioSalida;
  });
  crearParejas();
  anclasPendientes=true;
}
function crearParejas() {
  const indices=Array.from({length:puntos.length},(_,i)=>i);
  for(let i=indices.length-1;i>0;i--) {
    const j=Math.floor(Math.random()*(i+1));
    [indices[i],indices[j]]=[indices[j],indices[i]];
  }
  parejas=[];
  for(let i=0;i+1<indices.length;i+=2)parejas.push([indices[i],indices[i+1]]);
}
function iniciarReinicio() {
  if (reinicio || capturaLoop) return;
  transicion=null; arrastre=null; ajustes.mover=false;
  document.getElementById('artboard').classList.remove('is-moving','is-dragging');
  reinicio={inicio:millis(),desde:posicionesActuales.map(copiarPosicion)};
  notificar();
}
function copiarPosicion(p) { return {...p,linea:{...p.linea},estela:[]}; }
function programarTextos(inicio,demora=OPCIONES.retrasoTexto) {
  inicioTexto=inicio+demora;
  tipografia.restart(inicio,demora);
}
function randomizarAhora() {
  if (capturaLoop) return;
  const desde = posicionesActuales.map(copiarPosicion);
  reinicio=null; randomizarDestinos(); tiempoOrbita=0;
  inicioAnimacion=millis()-finSalida();
  programarTextos(millis());
  transicion={inicio:millis(),desde}; notificar();
}
function cambiarCantidad(valor) {
  if (capturaLoop||reinicio) return;
  const cantidad=limitar(Math.round(Number(valor)||12),2,16);
  if(cantidad===puntos.length) return;
  fijarAnclasTexto();
  const anterior=puntos.length,ahora=millis(),anclas=tipografia.anchors.slice(0,Math.min(anterior,cantidad));
  if(cantidad<anterior) {
    puntos.length=cantidad;
    if(arrastre?.indice>=cantidad)gestosCamara.cancel();
  } else {
    const r=radios();
    for(let i=anterior;i<cantidad;i++) {
      const angulo=Math.random()*Math.PI*2,radio=.42+Math.random()*.51;
      const punto=crearPunto(i,Math.cos(angulo)*radio,Math.sin(angulo)*radio);
      punto.inicioSalida=ahora+(i-anterior)*OPCIONES.escalonado;
      puntos.push(punto);
      const v=vectorOrbital(punto,tiempoOrbita),s=proyectar({x:v.x*r.x,y:v.y*r.y,z:v.z*r.z});
      anclas.push({x:s.x/width,y:s.y/height});
      if(i<ajustes.textos.length)tipografia.starts[i]=punto.inicioSalida+OPCIONES.retrasoTexto+tipografia.delay(i);
    }
  }
  ajustes.cantidad=cantidad;
  // Conservar las parejas existentes y conectar únicamente los puntos libres.
  parejas=parejas.filter(([a,b])=>a<cantidad&&b<cantidad);
  const usados=new Set(parejas.flat()),libres=Array.from({length:cantidad},(_,i)=>i).filter(i=>!usados.has(i));
  for(let i=0;i+1<libres.length;i+=2)parejas.push([libres[i],libres[i+1]]);
  const centro=proyectar({x:0,y:0,z:0});anclas.push({x:centro.x/width,y:centro.y/height});
  // Si las etiquetas ya estaban visibles, conservar su layout en caché:
  // añadir esferas sin etiqueta no debe recolocar ni reiniciar los textos.
  if(Math.min(anterior,ajustes.textos.length)!==Math.min(cantidad,ajustes.textos.length))tipografia.setAnchors(anclas,cantidad);
  else {tipografia.anchors=anclas;tipografia.labelCount=cantidad;}
  posicionesActuales=calcularPosiciones(ahora);
  notificar();
}

// Cada punto recorre su propio plano. Las posiciones se calculan en un
// espacio normalizado; las esferas se dibujan sin escalarlas por eje.
function vectorOrbital(p,tiempo) {
  const base=[p.x,p.y,p.z], radio=Math.hypot(...base);
  if(radio<1e-9) return {x:0,y:0,z:0};
  const n=base.map(v=>v/radio);
  let h=normalizar(cruz([0,0,1],n));
  if(Math.hypot(...h)<.01) h=normalizar(cruz([0,1,0],n));
  const v=cruz(n,h), a=tiempo*p.velocidad;
  const c=Math.cos(a),s=Math.sin(a),ci=Math.cos(p.inclinacion),si=Math.sin(p.inclinacion);
  const r=base.map((b,i)=>b*c+radio*(h[i]*ci+v[i]*si)*s);
  return {x:r[0],y:r[1],z:r[2]};
}
function normalizar(v) { const l=Math.hypot(...v)||1;return v.map(x=>x/l); }
function cruz(a,b) { return [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]; }
function escalar(p,f) { return {x:p.x*f,y:p.y*f,z:p.z*f}; }
function interpolar(a,b,t) { return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t}; }

// Una distribución determinista conserva el mismo regreso al previsualizar,
// exportar o renderizar los fotogramas en un orden diferente.
function perfilRegreso(indice,exportado=false) {
  const orden=((indice*7)%17)/16,variacion=((indice*11)%13)/12;
  return exportado
    ? {inicio:10400+orden*1500,duracion:2100+variacion*650,retrasoLinea:120}
    : {inicio:orden*OPCIONES.escalonadoRegreso,duracion:OPCIONES.regreso+variacion*OPCIONES.variacionRegreso,retrasoLinea:OPCIONES.retrasoLineaRegreso};
}
function factoresRegreso(indice,tiempo,exportado=false) {
  const perfil=perfilRegreso(indice,exportado);
  return {
    punto:1-recorrido((tiempo-perfil.inicio)/perfil.duracion,OPCIONES.impulsoRegreso),
    linea:1-recorrido((tiempo-perfil.inicio-perfil.retrasoLinea)/perfil.duracion,OPCIONES.impulsoRegreso)
  };
}
function duracionReinicio() {
  return Math.max(...puntos.map((_,i)=>{const p=perfilRegreso(i);return p.inicio+p.duracion+p.retrasoLinea;}))+OPCIONES.pausaCentro;
}

// Cronología común a todos los fotogramas exportados, independiente de los fps.
// Los tiempos canónicos describen la secuencia completa de quince segundos.
function estadoSecuencia(progreso,duracion) {
  const p=limitar(progreso,0,1),actual=p*duracion,extra=Math.max(0,duracion-15000);
  // Las duraciones largas amplían las órbitas, sin ralentizar la salida ni el
  // regreso. La rotación se solapa con el despliegue para evitar una parada.
  const tiempo=duracion<15000?p*15000:Math.min(actual,Math.max(10000,actual-extra));
  const escala=Math.min(1,duracion/15000);
  const segundos=actual/1000,inicio=1.35*escala,fin=duracion/1000-2.4*escala;
  const aceleracion=.55*escala,frenado=.75*escala;
  const u=limitar(segundos-inicio,0,fin-inicio),largo=fin-inicio;
  let rotacion;
  if(u<aceleracion){const s=u/aceleracion;rotacion=aceleracion*(s*s*s-.5*s*s*s*s);}
  else if(u>largo-frenado){const s=(u-largo+frenado)/frenado;rotacion=largo-frenado-aceleracion/2+frenado*(s-s*s*s+.5*s*s*s*s);}
  else rotacion=u-aceleracion/2;
  return {tiempo,rotacion};
}
function progresoCaptura() {
  return capturaLoop.progreso??limitar((performance.now()-capturaLoop.inicio)/capturaLoop.duracion,0,1);
}
function posicionCapturada(indice,progreso) {
  const secuencia=estadoSecuencia(progreso,capturaLoop.duracion),r=radios();
  const fase=capturaLoop.tiempoInicial+secuencia.rotacion*capturaLoop.velocidad;
  const pos=vectorOrbital(capturaLoop.bases[indice],fase);
  const tiempoPunto=secuencia.tiempo-150-indice*OPCIONES.escalonado;
  const entrada=recorrido(tiempoPunto/OPCIONES.salida,OPCIONES.impulsoSalida);
  const conexion=recorrido((tiempoPunto-retrasoConexion())/OPCIONES.salida,OPCIONES.impulsoSalida);
  const retorno=factoresRegreso(indice,secuencia.tiempo,true);
  const world={x:pos.x*r.x,y:pos.y*r.y,z:pos.z*r.z};
  return {...escalar(world,entrada*retorno.punto),linea:escalar(world,conexion*retorno.linea),estela:[],opacidad:entrada*retorno.punto,returnFactor:retorno.punto};
}

function calcularPosiciones(ahora) {
  const r=radios(), tiempo=ahora-inicioAnimacion;
  return puntos.map((p,i)=>{
    if(capturaLoop)return posicionCapturada(i,progresoCaptura());
    if(reinicio) {
      const f=factoresRegreso(i,ahora-reinicio.inicio);
      const origen=reinicio.desde[i]||{x:0,y:0,z:0,linea:{x:0,y:0,z:0}};
      return {...escalar(origen,f.punto),linea:escalar(origen.linea,f.linea),estela:[],opacidad:f.punto,returnFactor:f.punto};
    }
    const tp=p.inicioSalida===undefined?tiempo-i*OPCIONES.escalonado:ahora-p.inicioSalida;
    const avance=recorrido(tp/OPCIONES.salida,OPCIONES.impulsoSalida);
    const v=vectorOrbital(p,tiempoOrbita), orbit={x:v.x*r.x,y:v.y*r.y,z:v.z*r.z};
    const linea=escalar(orbit,recorrido((tp-retrasoConexion())/OPCIONES.salida,OPCIONES.impulsoSalida));
    let salida={...escalar(orbit,avance),linea,estela:[],opacidad:avance,returnFactor:1};
    if(transicion && transicion.desde[i]) {
      const f=recorrido((ahora-transicion.inicio)/900,OPCIONES.impulsoSalida);
      salida={...interpolar(transicion.desde[i],salida,f),linea:interpolar(transicion.desde[i].linea,linea,f),estela:[],opacidad:1,returnFactor:1};
    }
    return salida;
  });
}

// La preview utiliza posiciones históricas reales; la exportación reconstruye
// las mismas muestras desde su cronología, sin depender del orden de render.
function actualizarEstelas(ahora) {
  if(!capturaLoop) {
    const muestra={tiempo:ahora,puntos:posicionesActuales.map(p=>({x:p.x,y:p.y,z:p.z}))};
    if(historialPosiciones.at(-1)?.tiempo===ahora)historialPosiciones[historialPosiciones.length-1]=muestra;
    else historialPosiciones.push(muestra);
    while(historialPosiciones.length>2&&historialPosiciones[1].tiempo<ahora-OPCIONES.estelaDuracion)historialPosiciones.shift();
  }
  posicionesActuales.forEach((p,i)=>{
    p.estela=[];
    for(let m=1;m<=OPCIONES.estelaMuestras;m++) {
      const retraso=OPCIONES.estelaDuracion*m/OPCIONES.estelaMuestras;
      let anterior;
      if(capturaLoop)anterior=posicionCapturada(i,Math.max(0,progresoCaptura()-retraso/capturaLoop.duracion));
      else {
        const tiempo=ahora-retraso;
        if(!historialPosiciones.length||tiempo<historialPosiciones[0].tiempo)continue;
        for(let h=1;h<historialPosiciones.length;h++) {
          const a=historialPosiciones[h-1],b=historialPosiciones[h];
          if(tiempo<=b.tiempo&&a.puntos[i]&&b.puntos[i]){anterior=interpolar(a.puntos[i],b.puntos[i],limitar((tiempo-a.tiempo)/(b.tiempo-a.tiempo||1),0,1));break;}
        }
      }
      if(anterior&&Math.hypot(p.x-anterior.x,p.y-anterior.y,p.z-anterior.z)>.15) {
        p.estela.push({...anterior,muestra:m,opacidad:OPCIONES.estelaOpacidad*(1-m/(OPCIONES.estelaMuestras+1))});
      }
    }
  });
}

function draw() {
  const ahora=millis(),anterior=ultimoFotograma??ahora;
  // La rapidez no depende de los fps de la preview ni de la carga del grabador.
  const paso=document.hidden?0:Math.max(0,ahora-anterior);
  ultimoFotograma=ahora;
  gestosCamara.update();
  if(!capturaLoop) {
    if(reinicio && ahora-reinicio.inicio>=duracionReinicio()) {
      randomizarDestinos(); tiempoOrbita=0; inicioAnimacion=ahora; reinicio=null; notificar();
      programarTextos(ahora);
    }
    if(transicion&&ahora-transicion.inicio>=900)transicion=null;
    if(ajustes.animando&&!reinicio&&!arrastre) tiempoOrbita+=paso/1000*ajustes.velocidad;
  }
  posicionesActuales=calcularPosiciones(ahora);
  actualizarEstelas(ahora);
  ajustarEncuadre();
  dibujarEscena();
  dibujarTextos();
  for(const cb of fotogramas) cb();
}

function dibujarEscena() {
  clear(); noStroke(); noLights();
  // En proyección ortográfica, la silueta de una esfera sin luz es un disco.
  // Las estelas usan esos discos en cinco lotes, evitando otras 80 esferas.
  drawingContext.disable(drawingContext.DEPTH_TEST);
  shader(shaderPuntos);
  shaderPuntos.setUniform('uResolucion',[width,height]);
  shaderPuntos.setUniform('uColor',ajustes.color==='#fff'?[1,1,1]:[0,0,0]);
  shaderPuntos.setUniform('uBorde',.5/pixelDensity());
  shaderPuntos.setUniform('uConexion',false);
  shaderPuntos.setUniform('uRadio',OPCIONES.diametro/2*Math.abs(camara.projMatrix.mat4[0]*width/2));
  for(let i=0;i<OPCIONES.estelaMuestras;i++) {
    const alpha=OPCIONES.estelaOpacidad/255*(1-(i+1)/(OPCIONES.estelaMuestras+1));
    shaderPuntos.setUniform('uOpacidad',1-(1-alpha)**2);
    beginShape(TRIANGLES);
    for(const p of posicionesActuales) {
      const m=p.estela.find(m=>m.muestra===i+1);if(m)agregarDisco(m.x,m.y,m.z);
    }
    endShape();
  }
  resetShader();
  drawingContext.enable(drawingContext.DEPTH_TEST);drawingContext.depthMask(true);
  // Primero las superficies opacas: evita agujeros debidos al alpha de los puntos.
  fill(ajustes.color);
  for(const p of posicionesActuales)dibujarEsfera(p.x,p.y,p.z);
  if(ajustes.conexiones==='centro')dibujarEsfera(0,0,0);
  shader(shaderPuntos);
  shaderPuntos.setUniform('uRadio',OPCIONES.diametroLinea/2);
  shaderPuntos.setUniform('uConexion',true);
  shaderPuntos.setUniform('uOpacidad',1);
  const conexiones=ajustes.conexiones==='centro'
    ? posicionesActuales.map(p=>[{x:0,y:0,z:0},p.linea])
    : parejas.map(([a,b])=>[posicionesActuales[a].linea,posicionesActuales[b].linea]);
  const inicios=Array(48).fill(0),finales=Array(48).fill(0);
  let largo=0;
  conexiones.forEach(([a,b],i)=>{
    inicios.splice(i*3,3,a.x,a.y,a.z);finales.splice(i*3,3,b.x,b.y,b.z);
    largo=Math.max(largo,Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z));
  });
  const r=radios();
  prepararMallaConexiones(Math.max(largo,2*Math.max(r.x,r.y,r.z)));
  shaderPuntos.setUniform('uInicios',inicios);shaderPuntos.setUniform('uFinales',finales);
  shaderPuntos.setUniform('uMargen',OPCIONES.diametro/2+OPCIONES.diametroLinea/2);
  const centro=proyectar({x:0,y:0,z:0});
  shaderPuntos.setUniform('uLimpiarCentro',ajustes.conexiones==='centro');
  shaderPuntos.setUniform('uCentroLimpio',[centro.x,centro.y]);
  shaderPuntos.setUniform('uRadioLimpio',OPCIONES.diametro/2*Math.abs(camara.projMatrix.mat4[0]*width/2)+OPCIONES.margenCentro);
  model(mallaConexiones);resetShader();
}
function dibujarEsfera(x,y,z=0) { push();translate(x,y,z);sphere(OPCIONES.diametro/2,64,48);pop(); }
function agregarDisco(x,y,z) {
  vertex(x,y,z,0,0);vertex(x,y,z,1,0);vertex(x,y,z,1,1);
  vertex(x,y,z,0,0);vertex(x,y,z,1,1);vertex(x,y,z,0,1);
}
// La GPU conserva una sola malla para las conexiones: solo cambian sus
// extremos. No se reconstruyen miles de vértices con cada giro de los pares.
function prepararMallaConexiones(largo) {
  const necesarios=Math.max(32,Math.ceil(largo/OPCIONES.separacion/32)*32);
  if(mallaConexiones&&necesarios<=capacidadConexiones)return;
  if(mallaConexiones)freeGeometry(mallaConexiones);
  capacidadConexiones=necesarios;
  mallaConexiones=new p5.Geometry();
  for(let linea=0;linea<16;linea++)for(let i=0;i<necesarios;i++) {
    const n=mallaConexiones.vertices.length;
    for(const uv of [[0,0],[1,0],[1,1],[0,1]]) {
      mallaConexiones.vertices.push(createVector(i*OPCIONES.separacion,linea,0));
      mallaConexiones.uvs.push(...uv);
    }
    mallaConexiones.faces.push([n,n+1,n+2],[n,n+2,n+3]);
  }
}

// Proyección compartida por los textos y la selección con el mouse.
function proyectar(p) {
  const multiplicar=(m,v)=>[0,1,2,3].map(i=>m[i]*v[0]+m[i+4]*v[1]+m[i+8]*v[2]+m[i+12]*v[3]);
  const v=multiplicar(camara.projMatrix.mat4,multiplicar(camara.cameraMatrix.mat4,[p.x,p.y,p.z,1]));
  return {x:(v[0]/v[3]+1)*width/2,y:(1-v[1]/v[3])*height/2,z:v[2]/v[3]};
}
function congelarPosiciones() {
  const r=radios();
  posicionesActuales.forEach((p,i)=>Object.assign(puntos[i],{x:p.x/r.x,y:p.y/r.y,z:p.z/r.z}));
  for(const punto of puntos)delete punto.inicioSalida;
  tiempoOrbita=0;inicioAnimacion=millis()-finSalida();reinicio=null;transicion=null;
}
function establecerMover(activa) {
  if(capturaLoop)return;
  gestosCamara.cancel();
  if(activa) { congelarPosiciones();ajustes.animando=false; }
  ajustes.mover=!!activa;arrastre=null;
  document.getElementById('artboard').classList.toggle('is-moving',ajustes.mover);
  notificar();
}
function registrarGestos(canvas) {
  const terminar=()=>{
    const id=arrastre?.pointerId;arrastre=null;
    if(id!==undefined&&canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);
    document.getElementById('artboard').classList.remove('is-dragging');
  };
  gestosCamara=new window.HumanaInteraction(lienzo._pInst,canvas,()=>!ajustes.mover&&!capturaLoop,terminar);
  canvas.addEventListener('pointerdown',e=>{
    if(!ajustes.mover||capturaLoop||e.button!==0)return;
    const rect=canvas.getBoundingClientRect(),x=(e.clientX-rect.left)*width/rect.width,y=(e.clientY-rect.top)*height/rect.height;
    let indice=-1,distancia=22;
    posicionesActuales.forEach((p,i)=>{const s=proyectar(p),d=Math.hypot(s.x-x,s.y-y);if(d<distancia){distancia=d;indice=i;}});
    if(indice<0)return;
    const ejeZ=normalizar([camara.eyeX-camara.centerX,camara.eyeY-camara.centerY,camara.eyeZ-camara.centerZ]);
    const derecha=normalizar(cruz([camara.upX,camara.upY,camara.upZ],ejeZ));
    const abajo=cruz(ejeZ,derecha);
    const r=radios(),origen=posicionesActuales[indice];
    arrastre={indice,pointerId:e.pointerId,x:e.clientX,y:e.clientY,origen:{...origen},derecha,abajo,
      limite:Math.max(.96,Math.hypot(origen.x/r.x,origen.y/r.y,origen.z/r.z)),
      zoomX:Math.abs(camara.projMatrix.mat4[0]*width/2),zoomY:Math.abs(camara.projMatrix.mat4[5]*height/2)};
    canvas.setPointerCapture(e.pointerId);canvas.parentElement.parentElement.classList.add('is-dragging');e.preventDefault();
  });
  canvas.addEventListener('pointermove',e=>{
    if(arrastre&&arrastre.pointerId===e.pointerId) {
      if(!e.buttons){terminar();return;}
      const r=radios(),dx=(e.clientX-arrastre.x)/(arrastre.zoomX||1),dy=(e.clientY-arrastre.y)/(arrastre.zoomY||1);
      const v=[arrastre.origen.x,arrastre.origen.y,arrastre.origen.z].map((n,i)=>n+arrastre.derecha[i]*dx+arrastre.abajo[i]*dy);
      const normalized=[v[0]/r.x,v[1]/r.y,v[2]/r.z],factor=Math.min(1,arrastre.limite/(Math.hypot(...normalized)||1));
      Object.assign(puntos[arrastre.indice],{x:normalized[0]*factor,y:normalized[1]*factor,z:normalized[2]*factor});
    }
  });
  for(const name of ['pointerup','pointercancel','lostpointercapture'])window.addEventListener(name,e=>{if(arrastre?.pointerId===e.pointerId)terminar();},true);
  canvas.addEventListener('contextmenu',e=>e.preventDefault());
}

function actualizarCapas() {
  const d=pixelDensity();
  for(const id of ['fondo-canvas','textos-canvas']) {
    const c=document.getElementById(id);c.width=Math.round(width*d);c.height=Math.round(height*d);
    c.getContext('2d').setTransform(d,0,0,d,0,0);
  }
  dibujarFondo(document.getElementById('fondo-canvas').getContext('2d'),width,height);
  dibujarTextos();
}
function dibujarFondo(ctx,w,h,imagen=fondoTipo==='imagen'?fondoImagen:null) {
  if(imagen) {
    const f=Math.max(w/imagen.naturalWidth,h/imagen.naturalHeight);
    ctx.drawImage(imagen,(w-imagen.naturalWidth*f)/2,(h-imagen.naturalHeight*f)/2,imagen.naturalWidth*f,imagen.naturalHeight*f);
  } else {
    window.HumanaBackground.draw(ctx,w,h);
  }
}
function fijarAnclasTexto() {
  if(!tipografia||!camara||!anclasPendientes)return;
  const r=radios();
  const anclas=puntos.map(p=>proyectar({x:p.x*r.x,y:p.y*r.y,z:p.z*r.z}));
  anclas.push(proyectar({x:0,y:0,z:0}));
  tipografia.setAnchors(anclas.map((p,i)=>({x:p.x/width,y:p.y/height,
    placement:composicionInicial&&COMPOSICION_INICIAL.labels[i]?{
      ...COMPOSICION_INICIAL.labels[i],x:COMPOSICION_INICIAL.labels[i].x/COMPOSICION_INICIAL.width,
      y:COMPOSICION_INICIAL.labels[i].y/COMPOSICION_INICIAL.height,
      fontRatio:COMPOSICION_INICIAL.fontSize/COMPOSICION_INICIAL.height
    }:null
  })),puntos.length);
  anclasPendientes=false;
}
function dibujarTextos(ctxExterno=null,w=width,h=height,frame=null) {
  const ctx=ctxExterno||document.getElementById('textos-canvas').getContext('2d');
  if(!ctxExterno)ctx.clearRect(0,0,width,height);
  const type=frame?.type??tipografia;
  if(!type||!camara)return;
  if(!frame)fijarAnclasTexto();
  let capture=null;
  if(!frame&&capturaLoop) {
    const secuencia=estadoSecuencia(progresoCaptura(),capturaLoop.duracion);
    capture={time:secuencia.tiempo,textStart:150+OPCIONES.retrasoTexto};
  }
  const project=frame?.project??proyectar;
  const positions=(frame?.positions??posicionesActuales).map(p=>({...project(p),returnFactor:p.returnFactor??1}));
  const nodeRadius=OPCIONES.diametro/2*(frame?.zoom??Math.abs(camara.projMatrix.mat4[0]*width/2));
  type.draw(ctx,{width:frame?.width??width,height:frame?.height??height,outputWidth:w,outputHeight:h,positions,nodeRadius,now:frame?.now??millis(),capture,color:frame?.color??ajustes.color});
}

async function establecerFondo(archivo) {
  if(!archivo.type.startsWith('image/'))throw Error('Selecciona un archivo de imagen.');
  const url=URL.createObjectURL(archivo),imagen=new Image();imagen.src=url;
  try { await imagen.decode(); } catch { URL.revokeObjectURL(url);throw Error('No se pudo abrir esta imagen.'); }
  if(fondoURL)URL.revokeObjectURL(fondoURL);
  fondoURL=url;fondoImagen=imagen;fondoNombre=archivo.name;fondoTipo='imagen';actualizarCapas();notificar();
}
function restaurarFondo() {
  fondoTipo='gradiente';actualizarCapas();notificar();
}
function usarFondoImagen() {
  if(!fondoImagen)return;
  fondoTipo='imagen';actualizarCapas();notificar();
}
function establecerColor(valor) {
  if(capturaLoop||!['#000','#fff'].includes(valor)||valor===ajustes.color)return;
  ajustes.color=valor;
  // Cambiar el color de todas las capas en el mismo turno, sin reutilizar
  // muestras de la estela anterior ni tocar la imagen o el degradado.
  historialPosiciones=[];
  for(const punto of posicionesActuales)punto.estela=[];
  dibujarEscena();dibujarTextos();notificar();
}
function cambiarCantidadTexto(valor) {
  if(capturaLoop||reinicio)return;
  const cantidad=limitar(Math.round(Number(valor)||2),1,MAX_TEXTOS),anterior=ajustes.textos.length;
  if(cantidad===anterior)return;
  ajustes.textos.forEach((texto,i)=>borradoresTexto[i]=texto);
  ajustes.textos=Array.from({length:cantidad},(_,i)=>ajustes.textos[i]??borradoresTexto[i]);
  const ahora=millis();tipografia.resize(cantidad,ahora);
  for(let i=anterior;i<cantidad;i++)tipografia.setText(i,ajustes.textos[i],ahora+tipografia.delay(i));
  dibujarTextos();notificar();
}

// Las esferas sin iluminación se proyectan como círculos exactos. Exportar
// esa geometría a la resolución final evita ampliar el bitmap de la preview.
function dibujarGraficosExportados(ctx,w,h,frame=null) {
  ctx.save();ctx.scale(w/(frame?.width??width),h/(frame?.height??height));ctx.fillStyle=frame?.color??ajustes.color;
  const zoom=frame?.zoom??Math.abs(camara.projMatrix.mat4[0]*width/2);
  const positions=frame?.positions??posicionesActuales,project=frame?.project??proyectar;
  const connections=frame?.connections??ajustes.conexiones,pairs=frame?.pairs??parejas;
  const radio=OPCIONES.diametro/2*zoom;
  const centro=connections==='centro'?project({x:0,y:0,z:0}):null;
  const disco=(p,r,alpha=1,dot=false)=>{
    const s=project(p);if(s.z<-1||s.z>1)return;
    if(dot&&centro&&Math.hypot(s.x-centro.x,s.y-centro.y)<radio+OPCIONES.margenCentro+r)return;
    ctx.globalAlpha=alpha;ctx.beginPath();ctx.arc(s.x,s.y,r,0,Math.PI*2);ctx.fill();
  };
  for(const p of positions)for(const m of p.estela)disco(m,radio,1-(1-m.opacidad/255)**2);
  const conexion=(a,b)=>{
    const delta={x:b.x-a.x,y:b.y-a.y,z:b.z-a.z},l=Math.hypot(delta.x,delta.y,delta.z);
    const margen=OPCIONES.diametro/2+OPCIONES.diametroLinea/2;
    for(let t=margen;t<l-margen;t+=OPCIONES.separacion) {
      disco({x:a.x+delta.x*t/l,y:a.y+delta.y*t/l,z:a.z+delta.z*t/l},OPCIONES.diametroLinea/2,1,true);
    }
  };
  if(connections==='centro')for(const p of positions)conexion({x:0,y:0,z:0},p.linea);
  else for(const [a,b] of pairs)conexion(positions[a].linea,positions[b].linea);
  for(const p of positions)disco(p,radio);
  if(connections==='centro')disco({x:0,y:0,z:0},radio);
  ctx.restore();
}

// Composición nativa: fondo, geometría y texto, sin capturar ni ampliar la UI.
function componer(ctx,w,h) {
  ajustarEncuadre();
  ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=1;
  ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
  dibujarFondo(ctx,w,h);dibujarGraficosExportados(ctx,w,h);dibujarTextos(ctx,w,h);ctx.restore();
}
function crearGrabacion() {
  ajustarEncuadre();
  fijarAnclasTexto();
  const type=new window.HumanaTypography(),imagen=fondoTipo==='imagen'?fondoImagen:null,sourceWidth=width,sourceHeight=height;
  type.texts=[...tipografia.texts];type.starts=[...tipografia.starts];
  type.setAnchors(tipografia.anchors,tipografia.labelCount);
  return new window.HumanaRecording({
    width:sourceWidth,height:sourceHeight,type,color:ajustes.color,connections:ajustes.conexiones,pairs:parejas.map(pair=>[...pair]),sphereRadius:OPCIONES.diametro/2,
    trail:{duration:OPCIONES.estelaDuracion,samples:OPCIONES.estelaMuestras,opacity:OPCIONES.estelaOpacidad},
    snapshot:()=>({
      now:millis(),positions:posicionesActuales.map(copiarPosicion),
      matrix:window.HumanaRecording.multiply(camara.projMatrix.mat4,camara.cameraMatrix.mat4),
      zoom:Math.abs(camara.projMatrix.mat4[0]*sourceWidth/2)
    }),
    draw(ctx,w,h,frame){
      ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=1;
      ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
      dibujarFondo(ctx,w,h,imagen);dibujarGraficosExportados(ctx,w,h,frame);dibujarTextos(ctx,w,h,frame);ctx.restore();
    }
  });
}
function suspenderRender() {
  gestosCamara.cancel();
  const running=isLooping(),inicio=millis(),canvas=lienzo.elt,pointerEvents=canvas.style.pointerEvents;
  let resumed=false;
  noLoop();canvas.style.pointerEvents='none';
  return ()=>{
    if(resumed)return;resumed=true;
    const pausa=millis()-inicio;
    inicioAnimacion+=pausa;inicioTexto+=pausa;tipografia.shiftClock(pausa);
    for(const punto of puntos)if(punto.inicioSalida!==undefined)punto.inicioSalida+=pausa;
    if(reinicio)reinicio.inicio+=pausa;
    if(transicion)transicion.inicio+=pausa;
    historialPosiciones=[];ultimoFotograma=millis();canvas.style.pointerEvents=pointerEvents;
    if(running)loop();else redraw();
  };
}
function empezarCapturaLoop(duracion,manual=false) {
  gestosCamara.cancel();
  fijarAnclasTexto();
  const cameraPose=[camara.eyeX,camara.eyeY,camara.eyeZ,camara.centerX,camara.centerY,camara.centerZ,camara.upX,camara.upY,camara.upZ];
  capturaLoop={
    inicio:performance.now(),inicioEscena:millis(),duracion,manual,looping:isLooping(),
    velocidad:ajustes.velocidad,tiempoInicial:tiempoOrbita,bases:puntos.map(p=>({...p})),
    cameraPose,framing:encuadre.state()
  };
  camara.camera(cameraPose[0]-cameraPose[3],cameraPose[1]-cameraPose[4],cameraPose[2]-cameraPose[5],0,0,0,...cameraPose.slice(6));
  posicionesActuales=calcularPosiciones(millis());actualizarEstelas(millis());
  ajustarEncuadre();
  if(manual)noLoop();
  notificar();
}
function terminarCapturaLoop() {
  const reanudar=capturaLoop?.manual&&capturaLoop.looping;
  if(capturaLoop) {
    const pausa=millis()-capturaLoop.inicioEscena;
    inicioAnimacion+=pausa;
    inicioTexto+=pausa;
    if(reinicio)reinicio.inicio+=pausa;
    if(transicion)transicion.inicio+=pausa;
    tipografia.shiftClock(pausa);
    for(const punto of puntos)if(punto.inicioSalida!==undefined)punto.inicioSalida+=pausa;
    camara.camera(...capturaLoop.cameraPose);
    encuadre.restore(capturaLoop.framing,camara,width,height);
  }
  capturaLoop=null;historialPosiciones=[];ultimoFotograma=millis();
  posicionesActuales=calcularPosiciones(millis());
  if(reanudar)loop();else redraw();notificar();
}

window.HumanaArtwork = {
  getState:estado,
  onChange(cb){cambios.add(cb);return()=>cambios.delete(cb);},
  onFrame(cb){fotogramas.add(cb);return()=>fotogramas.delete(cb);},
  setAnimation:establecerAnimacion,setCount:cambiarCantidad,
  setSpeed(v){ajustes.velocidad=limitar(Number(v)||1,.1,2);notificar();},
  setConnections(v){if(['centro','pares'].includes(v)){ajustes.conexiones=v;if(v==='pares')crearParejas();notificar();}},
  setColor:establecerColor,
  setMoveMode:establecerMover,restart:iniciarReinicio,randomize:randomizarAhora,
  setText(i,v){if(Number.isInteger(i)&&i>=0&&i<ajustes.textos.length){ajustes.textos[i]=String(v);borradoresTexto[i]=String(v);tipografia?.setText(i,String(v),Math.max(millis(),inicioTexto+tipografia.delay(i)));notificar();}},
  setTextCount:cambiarCantidadTexto,
  setFormat(v){if(FORMATOS[v]){ajustes.formato=v;redimensionar();notificar();}},
  setExportScale(v){if([1,2].includes(Number(v))){ajustes.escalaExportacion=Number(v);notificar();}},
  setDuration(v){if([15,30,45].includes(Number(v))){ajustes.duracion=Number(v);notificar();}},
  setBackground:establecerFondo,resetBackground:restaurarFondo,useImageBackground:usarFondoImagen,
  composite:componer,createRecording:crearGrabacion,suspendRendering:suspenderRender,beginLoopCapture:empezarCapturaLoop,endLoopCapture:terminarCapturaLoop,
  renderLoopFrame(progreso,preview=false){
    if(capturaLoop){
      capturaLoop.progreso=limitar(progreso,0,1);
      posicionesActuales=calcularPosiciones(millis());actualizarEstelas(millis());
      ajustarEncuadre();
      if(preview)redraw();
    }
  },
  getCanvas(){return lienzo?.elt;}
};
function crearShaderPuntos() {
  return createShader(`
    precision highp float;
    attribute vec3 aPosition;
    attribute vec2 aTexCoord;
    uniform mat4 uModelViewMatrix;
    uniform mat4 uProjectionMatrix;
    uniform vec2 uResolucion;
    uniform float uRadio;
    uniform float uBorde;
    uniform bool uConexion;
    uniform vec3 uInicios[16];
    uniform vec3 uFinales[16];
    uniform float uMargen;
    uniform bool uLimpiarCentro;
    uniform vec2 uCentroLimpio;
    uniform float uRadioLimpio;
    varying vec2 vDisco;

    void main() {
      vDisco = (aTexCoord * 2.0 - 1.0) * (uRadio + uBorde);
      vec3 centro = aPosition;
      if (uConexion) {
        int indice = int(aPosition.y + 0.5);
        vec3 inicio = uInicios[indice];
        vec3 delta = uFinales[indice] - inicio;
        float longitud = length(delta);
        float distancia = uMargen + aPosition.x;
        if (distancia >= longitud - uMargen) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }
        centro = inicio + delta * distancia / max(longitud, 0.001);
      }
      gl_Position = uProjectionMatrix * uModelViewMatrix * vec4(centro, 1.0);
      if (uConexion && uLimpiarCentro) {
        vec2 pantalla = (gl_Position.xy / gl_Position.w * vec2(0.5, -0.5) + 0.5) * uResolucion;
        if (distance(pantalla, uCentroLimpio) < uRadioLimpio + uRadio + uBorde) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }
      }
      gl_Position.xy += vDisco * 2.0 / uResolucion * gl_Position.w;
    }
  `, `
    precision highp float;
    uniform float uRadio;
    uniform float uBorde;
    uniform float uOpacidad;
    uniform vec3 uColor;
    varying vec2 vDisco;

    void main() {
      float cobertura = 1.0 - smoothstep(
        max(0.0, uRadio - uBorde), uRadio + uBorde, length(vDisco)
      );
      if (cobertura <= 0.001) discard;
      // p5 y el canvas componen con alpha premultiplicado (ONE,
      // ONE_MINUS_SRC_ALPHA). También el RGB debe respetar la cobertura.
      float alpha = cobertura * uOpacidad;
      gl_FragColor = vec4(uColor * alpha, alpha);
    }
  `);
}

