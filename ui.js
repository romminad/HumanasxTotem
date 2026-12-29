/* UI de Humanas.
   1. El HTML de los controles está en index.html.
   2. Su estilo está en ui.css; las fuentes y el escenario, en style.css.
   3. Este archivo solo enlaza controles con la API de sketch.js.
   4. Los archivos descargables se generan en export.js.
*/
(() => {
  const $=id=>document.getElementById(id);
  let api,exporter,exportBusy=false,loadingBackground=false,alignmentPending=false;

  function message(text,error=false) {
    $('estado').textContent=text;$('estado').classList.toggle('is-error',error);
  }
  function alignPanel() {
    if(alignmentPending)return;
    alignmentPending=true;
    requestAnimationFrame(()=>{
      alignmentPending=false;
      if(window.matchMedia('(max-width: 760px)').matches)return;
      const brand=$('marca');
      const space=$('artboard').getBoundingClientRect().top-brand.getBoundingClientRect().height;
      const gap=Math.max(36,space/2);
      $('panel').style.setProperty('--panel-brand-top',gap+'px');
      $('panel').style.setProperty('--panel-brand-gap',Math.max(0,space-gap)+'px');
    });
  }
  function renderTextFields(state) {
    const list=$('text-fields-list');
    while(list.children.length>state.textos.length)list.lastElementChild.remove();
    while(list.children.length<state.textos.length) {
      const index=list.children.length,id='texto-'+(index+1),label=document.createElement('label');
      label.htmlFor=id;
      const name=document.createElement('span');name.textContent='Texto p'+(index+1);
      const input=document.createElement('textarea');
      Object.assign(input,{id,rows:2,maxLength:180,autocomplete:'off'});
      input.dataset.text=index;input.setAttribute('data-lock-export','');
      label.append(name,input);list.append(label);
    }
    list.querySelectorAll('[data-text]').forEach(input=>{
      if(document.activeElement!==input&&input.value!==state.textos[Number(input.dataset.text)])input.value=state.textos[Number(input.dataset.text)];
    });
  }
  function render(state) {
    $('animacion').checked=state.animando;
    $('cantidad').value=state.cantidad;$('cantidad-valor').textContent=state.cantidad;
    $('velocidad').value=state.velocidad;$('velocidad-valor').textContent=Number(state.velocidad.toFixed(1))+'×';
    $('conexiones').value=state.conexiones;
    $('color-elementos').value=state.color;
    $('mover').setAttribute('aria-pressed',String(state.mover));
    $('reiniciar').disabled=exportBusy||state.reiniciando;
    $('animacion').disabled=exportBusy;
    renderTextFields(state);
    const locked=exportBusy||loadingBackground||state.reiniciando;
    document.querySelectorAll('[data-lock-export]').forEach(el=>el.disabled=locked);
    $('agregar-texto').disabled=locked||state.textos.length>=state.maxTextos;
    $('quitar-texto').disabled=locked||state.textos.length<=1;
    document.querySelectorAll('[data-format]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.format===state.formato)));
    $('duracion-exportacion').value=state.duracion;
    $('exportar-loop').textContent='Loop '+state.duracion+'s';
    $('exportar-video').textContent='Grabación '+state.duracion+'s';
    $('fondo-gradiente').style.backgroundImage=state.fondoGradiente;
    $('fondo-gradiente').setAttribute('aria-pressed',String(state.fondoTipo==='gradiente'));
    const preview=$('fondo-imagen-preview'),upload=$('subir-fondo'),hasImage=!!state.fondoURL;
    preview.hidden=!hasImage;
    if(hasImage&&preview.getAttribute('src')!==state.fondoURL)preview.src=state.fondoURL;
    upload.classList.toggle('has-image',hasImage);
    upload.setAttribute('aria-pressed',String(state.fondoTipo==='imagen'));
    const label=hasImage?(state.fondoTipo==='imagen'?'Cambiar imagen':'Usar imagen'):'Subir imagen';
    upload.querySelector('.upload-label').textContent=label;
    upload.setAttribute('aria-label',label+(state.imagenNombre?' · '+state.imagenNombre:''));
  }
  function exportStatus(state) {
    exportBusy=state.busy;
    if(state.message)message(state.message,!!state.error);
    $('progreso-exportacion').hidden=!state.recording;
    $('cancelar-exportacion').hidden=!state.recording;
    if(state.progress!==undefined)$('progreso-exportacion').value=state.progress;
    render(api.getState());
  }
  async function cargarMarca() {
    try {
      const response=await fetch('assets/humana.svg');
      if(!response.ok)throw Error('SVG no disponible');
      const doc=new DOMParser().parseFromString(await response.text(),'image/svg+xml');
      const svg=doc.documentElement;
      if(svg.nodeName.toLowerCase()!=='svg')return;
      svg.setAttribute('role','img');svg.setAttribute('aria-label','Humanas');
      $('marca').replaceChildren(document.importNode(svg,true));
    }catch { /* La marca de texto permanece visible si el archivo no se puede abrir. */ }
  }
  async function subirFondo() {
    const file=$('archivo-fondo').files[0];if(!file)return;
    loadingBackground=true;render(api.getState());message('Abriendo imagen…');
    try {await api.setBackground(file);message('Fondo actualizado.');}
    catch(error){message(error.message,true);}
    finally{loadingBackground=false;$('archivo-fondo').value='';render(api.getState());}
  }
  function init() {
    api=window.HumanaArtwork;
    exporter=new window.HumanaExporter(api,exportStatus);
    $('animacion').addEventListener('change',e=>api.setAnimation(e.target.checked));
    $('reiniciar').addEventListener('click',()=>api.restart());
    $('cantidad').addEventListener('input',e=>api.setCount(e.target.value));
    $('conexiones').addEventListener('change',e=>api.setConnections(e.target.value));
    $('color-elementos').addEventListener('change',e=>api.setColor(e.target.value));
    $('velocidad').addEventListener('input',e=>api.setSpeed(e.target.value));
    $('mover').addEventListener('click',()=>api.setMoveMode(!api.getState().mover));
    $('randomizar').addEventListener('click',()=>api.randomize());
    $('text-fields-list').addEventListener('input',e=>{
      if(e.target.matches('textarea[data-text]'))api.setText(Number(e.target.dataset.text),e.target.value);
    });
    $('agregar-texto').addEventListener('click',()=>api.setTextCount(api.getState().textos.length+1));
    $('quitar-texto').addEventListener('click',()=>api.setTextCount(api.getState().textos.length-1));
    document.querySelectorAll('[data-format]').forEach(button=>button.addEventListener('click',()=>api.setFormat(button.dataset.format)));
    $('subir-fondo').addEventListener('click',()=>{
      const state=api.getState();
      if(state.fondoURL&&state.fondoTipo!=='imagen'){api.useImageBackground();message('Imagen seleccionada.');}
      else $('archivo-fondo').click();
    });
    $('archivo-fondo').addEventListener('change',subirFondo);
    $('fondo-gradiente').addEventListener('click',()=>{api.resetBackground();message('Degradado original restaurado.');});
    $('exportar-png').addEventListener('click',()=>exporter.png());
    $('duracion-exportacion').addEventListener('change',e=>api.setDuration(e.target.value));
    $('exportar-loop').addEventListener('click',()=>exporter.record({loop:true,duration:api.getState().duracion}));
    $('exportar-video').addEventListener('click',()=>exporter.record({loop:false,duration:api.getState().duracion}));
    $('cancelar-exportacion').addEventListener('click',()=>exporter.cancel());
    api.onChange(render);render(api.getState());cargarMarca();
    const alignmentObserver=new ResizeObserver(alignPanel);
    for(const id of ['workspace','artboard','marca'])alignmentObserver.observe($(id));
    alignPanel();
    document.fonts.load('14px "ABC Areal"');document.fonts.load('20px "Work Sans"');
    window.HumanaUI={ready:true,exporter,message};
  }
  document.addEventListener('humana:ready',init,{once:true});
})();
