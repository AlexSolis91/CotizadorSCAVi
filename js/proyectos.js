(function(){
/* =====================================================================
   Proyectos, partidas y extras.
   Almacenamiento: por ahora en este navegador (localStorage) con respaldo
   exportable. La interfaz Almacen se reemplaza por Firebase sin tocar la UI.
   ===================================================================== */
const C = window.COT, $ = id => document.getElementById(id), esc = C.esc, mxn = C.mxn;

/* ---------- Ventanas, avisos y confirmaciones (nunca alert/confirm del navegador) ---------- */
const UI = window.UI = {
  toast(msg, err){ const t=$("toast"); t.textContent=msg; t.className="toast"+(err?" err":""); t.hidden=false; clearTimeout(UI._t); UI._t=setTimeout(()=>t.hidden=true, 2600); },
  modal(html, ancho){ const viejo=$("modal-box"), b=viejo.cloneNode(false); viejo.replaceWith(b); /* caja nueva: sin escuchas de ventanas anteriores */ b.className="modal-box"+(ancho?" ancho":""); b.innerHTML=html; $("modal").hidden=false; const f=b.querySelector("input,select,button"); if(f) f.focus(); return b; },
  cerrarModal(){ $("modal").hidden=true; $("modal-box").innerHTML=""; },
  drawer(html){ $("drawer-in").innerHTML=html; $("drawer").hidden=false; },
  cerrarDrawer(){ $("drawer").hidden=true; $("drawer-in").innerHTML=""; },
  confirmar(msg, si="Sí, continuar", no="Cancelar"){
    return new Promise(ok=>{
      const b=UI.modal(`<h2>Confirmar</h2><p>${esc(msg)}</p><div class="fila-btns"><button class="btn pri" id="cf-si" type="button">${esc(si)}</button><button class="btn" id="cf-no" type="button">${esc(no)}</button></div>`);
      b.querySelector("#cf-si").onclick=()=>{ UI.cerrarModal(); ok(true); };
      b.querySelector("#cf-no").onclick=()=>{ UI.cerrarModal(); ok(false); };
    });
  }
};
$("modal").addEventListener("click", e=>{ if(e.target.id==="modal") UI.cerrarModal(); });
$("drawer").addEventListener("click", e=>{ if(e.target.id==="drawer") UI.cerrarDrawer(); });
document.addEventListener("keydown", e=>{ if(e.key==="Escape"){ if(!$("modal").hidden) UI.cerrarModal(); else if(!$("drawer").hidden) UI.cerrarDrawer(); } });

/* ---------- Almacén local (se sustituye por Firebase) ---------- */
const KEY = "cotizadorLineas.proyectos.v1";
const Local = {
  nombre: "este navegador",
  _leer(){ try{ return JSON.parse(localStorage.getItem(KEY)||"[]"); }catch(e){ return []; } },
  _escribir(a){ try{ localStorage.setItem(KEY, JSON.stringify(a)); return true; }catch(e){ UI.toast("No se pudo guardar en este navegador: "+e.message, true); return false; } },
  async listar(){ return this._leer(); },
  async guardar(p){ const a=this._leer(), i=a.findIndex(x=>x.id===p.id); if(i>=0) a[i]=p; else a.push(p); return this._escribir(a); },
  async borrar(id){ return this._escribir(this._leer().filter(x=>x.id!==id)); }
};
// En la nube (Firebase) cuando hay sesión; si falla, se avisa y no se pierde nada del editor
const N = window.NUBE;
const Nube = N && {
  get nombre(){ return "la base de datos del cotizador (Firebase), no en su Google Drive ni en su correo · taller " + ((window.PERFIL&&window.PERFIL.datosTaller.nombre)||N.taller) + " · sesión " + N.email; },
  _cache: null,
  async listar(){ const t=N.taller;
    try{ this._cache = await N.listar(); this._cacheT = t; }
    catch(e){ UI.toast("No se pudieron leer los proyectos de la nube: "+e.message, true); if(this._cacheT!==t){ this._cache = []; this._cacheT = t; } else this._cache = this._cache||[]; } // nunca muestra los de otro taller
    return this._cache; },
  async guardar(p, forzar){ try{ return await N.guardar(p, forzar); }catch(e){ if(e.code==="conflicto") return {conflicto:true, otro:e.otro}; UI.toast("No se pudo guardar en la nube: "+e.message, true); return false; } },
  async borrar(id){ try{ await N.borrar(id); return true; }catch(e){ UI.toast("No se pudo eliminar en la nube: "+e.message, true); return false; } }
};
const Almacen = window.Almacen = Nube || Local;

/* ---------- Estado ---------- */
let P = nuevoProyecto();          // proyecto abierto
let editIdx = null;               // partida en edición (índice) o null
function nuevoProyecto(){ return {id:null, folio:"", cliente:"", proyecto:"", fecha:new Date().toISOString(), factorUtilidad:1.35, cotVentaIva:false, mediosTramos:false, partidas:[]}; }
/* Abre un proyecto: sus partidas se calculan con los precios que tenía guardados (P.precios) */
function ponerP(p){ P = p; C.setSnap(P.precios||null); }
/* Guarda en el proyecto los precios vigentes de todo lo que usan sus partidas y aún no tenía */
function capturar(p){
  const s = p.precios || {p:{}, h:{}, v:{}, f:C.hoyISO()};
  p.partidas.forEach(pd=>C.capturarPrecios(s, C.buildPartida(pd, p.precios||null)));
  p.precios = s; if(p===P) C.setSnap(s);
}
async function siguienteFolio(){
  const y=new Date().getFullYear(), pre=`CL-${y}-`;
  const n=(await Almacen.listar()).map(p=>String(p.folio||"")).filter(f=>f.startsWith(pre)).map(f=>parseInt(f.slice(pre.length))||0);
  const max=n.length?Math.max(...n):0;
  // En la nube el consecutivo lo lleva el taller (lo comparten todos sus usuarios)
  let k=max+1; if(Nube && N.folio){ try{ k=await N.folio(String(y), max); }catch(e){ console.warn("Folio:", e.message); } }
  return pre + String(k).padStart(4,"0");
}
async function guardar(silencio){
  if(!P.id){ P.id = Date.now(); P.folio = await siguienteFolio(); }
  P.actualizado = new Date().toISOString();
  capturar(P);
  let r = await Almacen.guardar(JSON.parse(JSON.stringify(P)));
  if(r && r.conflicto){ // otro usuario guardó este proyecto mientras estaba abierto aquí
    const o=r.otro||{}, quien=o.modNombre||o.modPor||"Otro usuario", cuando=o.actualizado?new Date(o.actualizado).toLocaleString("es-MX",{dateStyle:"short",timeStyle:"short"}):"";
    const cargar = await UI.confirmar(`${quien} modificó el proyecto ${P.folio}${cuando?" ("+cuando+")":""} mientras usted lo tenía abierto. Si guarda sus cambios encima, se pierden los suyos.`, "Cargar su versión", "Guardar mis cambios encima");
    if(cargar){ ponerP(o); editIdx=null; pintarBarra("Guardado"); UI.toast("Se cargó la versión más reciente de "+P.folio); return false; }
    r = await Almacen.guardar(JSON.parse(JSON.stringify(P)), true);
  }
  if(r && typeof r==="object" && r.rev){ P.rev=r.rev; P.modPor=r.modPor; P.modNombre=r.modNombre; if(r.creadoPor) P.creadoPor=r.creadoPor; }
  const ok = !!r;
  pintarBarra(ok ? "Guardado" : "Sin guardar");
  if(ok && !silencio) UI.toast("Proyecto "+P.folio+" guardado");
  return ok;
}
const tituloP = p => p.proyecto || p.cliente || p.folio || "Nuevo";
function pintarBarra(estado){
  $("proy-nombre").textContent = (P.folio?P.folio+" · ":"") + tituloP(P);
  $("n-partidas").textContent = P.partidas.length;
  if(estado) $("guardado-estado").textContent = estado;
  document.body.classList.toggle("editando", editIdx!=null);
  $("btn-add").textContent = editIdx!=null ? `Actualizar partida ${editIdx+1}` : "Agregar partida";
  $("btn-cancel").hidden = editIdx==null;
  const ct=$("como-taller"), otro=window.PERFIL && window.PERFIL.admin && window.PERFIL.taller!=="scavi";
  if(ct){ ct.hidden=!otro; if(otro) ct.textContent="Cotizando para: "+(window.PERFIL.datosTaller.nombre||window.PERFIL.taller); }
}
/* Calcula todas las partidas con precios vigentes del catálogo */
const calcular = p => p.partidas.map(pd=>({pd, R:C.buildPartida(pd, p.precios||null)}));
const nombrePartida = (pd,R) => (R ? R.p.nombre : pd.prodId) + " · " + pd.cfg;
window.PROY = {get actual(){ return P; }, calcular, guardar, nombrePartida};

/* ---------- Agregar / actualizar partida ---------- */
$("btn-add").addEventListener("click", async ()=>{
  const pd = C.leerEditor();
  if(!C.build()){ UI.toast("Elija un producto con receta", true); return; }
  if(editIdx!=null){ pd.id = P.partidas[editIdx].id; if(P.partidas[editIdx].precioFijo) pd.precioFijo = P.partidas[editIdx].precioFijo; P.partidas[editIdx] = pd; UI.toast(`Partida ${editIdx+1} actualizada`); editIdx=null; }
  else { pd.id = Date.now(); P.partidas.push(pd); UI.toast(`Partida ${P.partidas.length} agregada al proyecto`); }
  await guardar(true);
  pintarBarra();
});
$("btn-cancel").addEventListener("click", ()=>{ editIdx=null; pintarBarra(); UI.toast("Edición cancelada"); });

/* ---------- Panel de partidas ---------- */
const esAdmin = () => !window.PERFIL || !!window.PERFIL.admin;
/* Precio de venta fijo por pieza (sin IVA) que indica el cliente: sustituye al calculado en la cotización con utilidad */
function modalPrecioFijo(i){
  const pd = P.partidas[i], R = C.buildPartida(pd), f = +P.factorUtilidad||1.35;
  const b = UI.modal(`<div class="mb-head"><h2>Precio fijo · partida ${i+1}</h2><button class="btn" type="button" id="pf-cerrar">Cerrar</button></div>
    <p class="note">${esc(nombrePartida(pd,R))} · ${pd.cantidad} pza. En la cotización con utilidad esta partida sale con el precio que usted fije, en lugar del calculado. Precio por pieza, antes de IVA.</p>
    <p class="note">Costo del cotizador ${R?mxn(R.unit):"—"} c/u · con factor ${f} ≈ ${R?mxn(R.unit*f):"—"} c/u</p>
    <div class="kv"><label class="field">Precio por pieza sin IVA<input id="pf-val" type="number" min="0" step="0.01" value="${pd.precioFijo>0?pd.precioFijo:""}" placeholder="0.00"></label></div>
    <p class="note" id="pf-tot"></p>
    <div class="fila-btns"><button class="btn pri" type="button" id="pf-ok">Guardar</button>${pd.precioFijo>0?`<button class="btn danger" type="button" id="pf-quitar">Quitar precio fijo</button>`:""}</div>`);
  const q = x => b.querySelector("#"+x), tot = () => { const v = +q("pf-val").value||0; q("pf-tot").textContent = v>0 ? `Subtotal de la partida: ${mxn(v*pd.cantidad)} sin IVA` : ""; };
  q("pf-val").oninput = tot; tot();
  const fin = async v => { if(v>0) pd.precioFijo = Math.round(v*100)/100; else delete pd.precioFijo; UI.cerrarModal(); await guardar(true); panelPartidas(); UI.toast(v>0 ? `Precio fijo de la partida ${i+1}: ${mxn(pd.precioFijo)} c/u` : `Partida ${i+1} sin precio fijo`); };
  q("pf-cerrar").onclick = ()=>{ UI.cerrarModal(); panelPartidas(); };
  q("pf-ok").onclick = ()=>{ const v = +q("pf-val").value; if(!(v>0)){ UI.toast("Escriba un precio mayor a cero", true); return; } fin(v); };
  if(q("pf-quitar")) q("pf-quitar").onclick = ()=>fin(0);
}
function panelPartidas(){
  const rows = calcular(P);
  const total = rows.reduce((a,{pd,R})=>a+(R?R.unit*pd.cantidad:0),0);
  UI.drawer(`<div class="dr-head"><h2>Partidas · ${esc(tituloP(P))}</h2><button class="btn" type="button" data-cerrar>Cerrar</button></div>
  <div class="dr-body">${rows.length ? rows.map(({pd,R},i)=>`<div class="item${editIdx===i?" on":""}">
      <h3>${i+1}. ${esc(nombrePartida(pd,R))}</h3>
      <div class="meta2">${pd.ubicacion?`<span>${esc(pd.ubicacion)}</span>`:""}<span>${C.medidasPd(pd).w.toFixed(2)} × ${C.medidasPd(pd).h.toFixed(2)} m</span><span>${pd.cantidad} pza</span><span>${esc(pd.acabado)}</span>${(pd.extras||[]).length?`<span>${pd.extras.length} extra(s)</span>`:""}</div>
      <div class="meta2"><span>P. unitario ${R?mxn(R.unit):"—"}</span><span class="monto">Subtotal ${R?mxn(R.unit*pd.cantidad):"receta no encontrada"}</span></div>
      ${pd.precioFijo>0?`<div class="meta2 fijo"><span><b>Precio fijo ${mxn(pd.precioFijo)} c/u</b> · subtotal ${mxn(pd.precioFijo*pd.cantidad)} sin IVA · se usa en la cotización con utilidad</span></div>`:""}
      ${pd.secciones?`<div class="meta2"><span>Cancel combinado: ${pd.secciones.length} secciones</span></div>`:""}
      <div class="acc"><button class="btn mini" type="button" data-ed="${i}">Editar</button><button class="btn mini" type="button" data-dup="${i}">Duplicar</button>${esAdmin()?`<button class="btn mini${pd.precioFijo>0?" pri":""}" type="button" data-pfijo="${i}">Precio fijo</button>`:""}
        ${pd.secciones?`<button class="btn mini" type="button" data-sepc="${i}">Separar</button>`:`<label class="check sel-comb"><input type="checkbox" data-selc="${i}"> Combinar</label>`}
        <button class="btn mini" type="button" data-up="${i}" ${i?"":"disabled"} aria-label="Subir">↑</button><button class="btn mini" type="button" data-down="${i}" ${i<rows.length-1?"":"disabled"} aria-label="Bajar">↓</button>
        <button class="btn mini danger" type="button" data-del="${i}">Eliminar</button></div></div>`).join("")
    : `<p class="empty">Este proyecto no tiene partidas. Configure un cancel y use «Agregar partida».</p>`}
    ${rows.length>1?`<div class="item"><div class="meta2"><span>Para cotizar un cancel que combina varias recetas (p. ej. puerta + antepecho), marque «Combinar» en sus partidas.</span></div><div class="acc"><button class="btn mini pri" type="button" data-accion="combinar" id="btn-comb" disabled>Combinar en un cancel</button></div></div>`:""}</div>
  ${rows.length && P.precios ? (()=>{ const n=C.preciosCambiados(P.precios); return `<div class="item${n?" aviso":""}"><div class="meta2"><span>Precios guardados el ${esc(P.precios.f||"")}</span>${n?`<span><b>${n} precio(s) cambiaron en el catálogo</b></span>`:"<span>Al día con el catálogo</span>"}</div>
      ${n?`<div class="acc"><button class="btn mini pri" type="button" data-accion="act-precios">Actualizar precios</button></div>`:""}</div>`; })() : ""}
  <div class="dr-foot"><div class="tot-proy"><span>${rows.length} partidas · ${rows.reduce((a,x)=>a+(+x.pd.cantidad||0),0)} piezas · costo sin IVA</span><b>${mxn(total)}</b></div>
    <div class="fila-btns">${!window.PERFIL||window.PERFIL.admin?`<button class="btn" type="button" data-imp="costo" ${rows.length?"":"disabled"}>Cotización de materiales</button>`:""}
    <button class="btn pri" type="button" data-imp="venta" ${rows.length?"":"disabled"}>Cotización con utilidad</button>
    <button class="btn" type="button" data-imp="lista" ${rows.length?"":"disabled"}>Lista de material</button>
    <button class="btn" type="button" data-imp="pedido" ${rows.length?"":"disabled"}>Pedido de vidrio</button>
    <button class="btn" type="button" data-imp="laminas" ${rows.length?"":"disabled"}>Láminas de vidrio</button></div></div>`);
}
$("btn-partidas").addEventListener("click", panelPartidas);
$("drawer").addEventListener("change", e=>{ if(e.target.dataset.selc!=null){ const b=$("btn-comb"); if(b) b.disabled = $("drawer").querySelectorAll("[data-selc]:checked").length<2; } });

/* ---------- Cancel combinado: secciones (filas de abajo hacia arriba) y uniones ---------- */
function modalCombinado(sel, idx){
  const base = idx!=null ? JSON.parse(JSON.stringify(P.partidas[idx])) : null;
  const secs = base ? base.secciones : sel.map(i=>JSON.parse(JSON.stringify(P.partidas[i])));
  if(!base){ const orden=[...secs].sort((a,b)=>(+b.alto)-(+a.alto)); secs.forEach(s=>{ s.fila = orden.indexOf(s)+1; }); }  // por defecto la más alta abajo
  const st = {nombre: base ? base.nombre : "Cancel combinado", ubicacion: base ? base.ubicacion||"" : (secs.find(s=>s.ubicacion)||{}).ubicacion||"",
    cantidad: base ? base.cantidad : Math.max(...secs.map(s=>+s.cantidad||1)), uniones: base ? {...(base.uniones||{})} : {},
    marco: base && base.marco ? {...base.marco} : null, tubos: base ? JSON.parse(JSON.stringify(base.tubos||{})) : {}, subs: base ? JSON.parse(JSON.stringify(base.subs||{})) : {}, sel: null};
  const Rde = s => C.buildPartida({...s, cantidad:1});
  const UT = [["auto","Según las secciones (mulión, tapa lisa o directa)"],["mangete","Mangete (escalonado + junquillo + tapa bolsa)"],["moldura","Mulión / moldura de unión de la serie"],
    ["tapa","Tapa lisa del fijo"],["tubo","Tubo / perfil entre secciones (suma su grosor)"],["directa","Directa (cada sección completa)"]];
  const opts = (key, def, sinMangete) => { const v = st.uniones[key] || def;
    return UT.filter(([k])=>!(sinMangete && k==="mangete")).map(([k,t])=>`<option value="${k}"${v===k?" selected":""}>${esc(t)}${k===def?" · sugerida":""}</option>`).join(""); };
  const tuboUI = key => { if(st.uniones[key]!=="tubo") return ""; const T = C.tuboDe(st, key);
    return `<div class="kv"><label class="field">Clave del tubo<input data-tc="${key}" value="${esc(T.clave)}"></label><label class="field">Grosor que suma (mm)<input data-tg="${key}" type="number" step="0.01" min="0" value="${Math.round((+T.grosor||0)*100000)/100}"></label></div>`; };
  const LTX = {sup:"Superior", izq:"Lateral izquierdo", der:"Lateral derecho", inf:"Inferior"};
  const marcoUI = () => { const M = st.marco;
    return `<div class="item"><h3>Marco perimetral</h3><label class="check"><input type="checkbox" id="cb-mk"${M?" checked":""}> El cancel lleva un marco que rodea todas las secciones (sus cortes son del ancho / alto total; los fijos no repiten esos lados)</label>
      ${M?`<div class="kv"><label class="field">Clave del perfil<input id="cb-mkc" value="${esc(M.clave||"")}" placeholder="p. ej. 13614"></label></div>
      <div class="kv">${C.MARCO_LADOS.map(l=>`<label class="check"><input type="checkbox" data-mkl="${l}"${M[l]?" checked":""}> ${LTX[l]}</label>`).join("")}</div>`:""}</div>`; };
  // Perfiles del cancel que corresponden a lo que se tocó en la elevación
  const filasSel = R => { const S = st.sel; if(!S || !R) return [];
    if(S.sec==null) return R.perfiles.filter(x=>x.seccion==null && x.m===S.m);
    const Rs = R.combinado.Rs[S.sec]; if(!Rs) return [];
    return R.perfiles.filter(x=>x.seccion===S.sec && (Rs.fijo ? x.m===S.m : Rs.p.tipo==="scavi" ? String(x.m).includes(S.m) : x.m===S.m)); };
  const selUI = R => { const rows = filasSel(R); if(!st.sel) return `<p class="note">Toque un perfil en el dibujo para ver qué clave lleva cada corte y cambiarla.</p>`;
    if(!rows.length) return `<p class="note">Esa parte del dibujo no tiene un perfil propio en este cancel.</p>`;
    return `<div class="cb-sel">${rows.map(r=>`<div class="item"><h3>${esc(r.clave)} · ${esc(r.desc)}${r.sufijo?` <span class="lado">· ${esc(r.sufijo)}</span>`:""}${r.clave!==r.claveOrig?` <span class="changed">· cambiado (receta: ${esc(r.claveOrig)})</span>`:""}</h3>
      <div class="meta2"><span>Cortes ${r.cortes.map(c=>`${c.n} × ${(+c.len).toFixed(3)} m`).join(" + ")}</span><span>${(+r.ml||0).toFixed(2)} ml</span><span>${r.cat?mxn(r.pu)+"/ml":"sin precio en este acabado"}</span><span class="monto">${mxn(r.imp||0)}</span></div>
      <div class="kv"><label class="field">Cambiar por la clave<input data-subk="${esc(r.key)}" placeholder="clave del perfil"></label>
      <div class="fila-btns"><button class="btn mini pri" type="button" data-subok="${esc(r.key)}">Sustituir</button>${r.clave!==r.claveOrig?`<button class="btn mini" type="button" data-subdel="${esc(r.key)}">Regresar a ${esc(r.claveOrig)}</button>`:""}</div></div></div>`).join("")}</div>`; };
  const pinta = () => {
    const filas = C.filasDe({secciones:secs}), maxF = secs.length;
    const uni = filas.slice(0,-1).map((f,k)=>{ const hi=filas[k+1], key=f.f+"-"+hi.f, def=C.unionDefecto(f.ss.map(x=>Rde(x.s)), hi.ss.map(x=>Rde(x.s)));
      return `<label class="field full">Unión entre fila ${f.f} y fila ${hi.f}<select data-cu="${key}">${opts(key, def)}</select></label>${tuboUI(key)}`; }).join("")
      + filas.flatMap(f=>f.ss.slice(0,-1).map((x,j)=>{ const y=f.ss[j+1], key=`${f.f}:${j+1}-${j+2}`, sug=C.unionPar(Rde(x.s), Rde(y.s)), def = sug==="mangete" ? "directa" : sug;
        return `<label class="field full">Unión lado a lado en fila ${f.f} (sección ${j+1} con ${j+2})<select data-cu="${key}">${opts(key, def, true)}</select></label>${tuboUI(key)}`; })).join("");
    let R = null; try{ R = C.buildPartida(armar()); }catch(e){ R = null; }
    b.querySelector("#cb-cuerpo").innerHTML = `<div class="kv">
      <label class="field full">Nombre<input id="cb-nom" value="${esc(st.nombre)}"></label>
      <label class="field">Ubicación<input id="cb-ubi" value="${esc(st.ubicacion)}"></label><label class="field">Cantidad (canceles completos)<input id="cb-q" type="number" min="1" value="${st.cantidad}"></label></div>
      <div class="elev-cb elev-int">${R ? C.elevSVG(R, 640, 440, st.sel) : ""}</div>
      ${R?`<p class="note" id="cb-med">Medida total ${(R.L/1000).toFixed(3)} × ${(R.H/1000).toFixed(3)} m · costo ${mxn(R.unit)} por cancel</p>`:""}
      <div id="cb-selp">${selUI(R)}</div>
      <p class="note">Fila 1 = abajo. Las secciones con la misma fila van lado a lado, de izquierda a derecha en el orden de la lista.</p>
      ${secs.map((s,k)=>{ const R=Rde(s); return `<div class="item"><h3>${esc(R?R.p.nombre:s.prodId)} ${esc(s.cfg)} · <span data-med="${k}">${(+s.ancho).toFixed(2)} × ${(+s.alto).toFixed(2)} m</span></h3>
        <div class="kv"><label class="field">Ancho (m)<input data-cw="${k}" type="number" step="0.01" min="0.1" value="${+(+s.ancho).toFixed(4)}"></label>
        <label class="field">Alto (m)<input data-ch="${k}" type="number" step="0.01" min="0.1" value="${+(+s.alto).toFixed(4)}"></label>
        <label class="field">Fila<select data-cf="${k}">${Array.from({length:maxF},(_,j)=>`<option value="${j+1}"${+s.fila===j+1?" selected":""}>${j+1}${j===0?" (abajo)":j===maxF-1?" (arriba)":""}</option>`).join("")}</select></label>
        <label class="field">Lado superior inclinado: alto menor (m)<input data-ci="${k}" type="number" step="0.01" min="0" value="${s.incl?s.incl.menor:""}" placeholder="recto (0 = triángulo)"></label>
        <label class="field">Lado más bajo<select data-cl="${k}"><option value="der"${!(s.incl&&s.incl.lado==="izq")?" selected":""}>derecho</option><option value="izq"${s.incl&&s.incl.lado==="izq"?" selected":""}>izquierdo</option></select></label></div></div>`; }).join("")}
      ${uni}
      ${marcoUI()}`;
  };
  // Al escribir en un campo solo se actualizan el dibujo, la medida y el costo: si se reemplazaran los campos se perdería el clic siguiente
  const refresca = () => { let R = null; try{ R = C.buildPartida(armar()); }catch(e){ R = null; }
    const el = b.querySelector(".elev-cb"), md = b.querySelector("#cb-med"); if(!R || !el || !md){ pinta(); return; }
    el.innerHTML = C.elevSVG(R, 640, 440, st.sel); md.textContent = `Medida total ${(R.L/1000).toFixed(3)} × ${(R.H/1000).toFixed(3)} m · costo ${mxn(R.unit)} por cancel`;
    b.querySelector("#cb-selp").innerHTML = selUI(R);
    secs.forEach((s,k)=>{ const h = b.querySelector(`[data-med="${k}"]`); if(h) h.textContent = `${(+s.ancho).toFixed(2)} × ${(+s.alto).toFixed(2)} m`; }); };
  const armar = () => { const m = C.medidasPd({secciones:secs, uniones:st.uniones, tubos:st.tubos});
    const tubos = {}; Object.keys(st.tubos).forEach(k=>{ if(st.uniones[k]==="tubo") tubos[k]=st.tubos[k]; });
    Object.keys(st.uniones).forEach(k=>{ if(st.uniones[k]==="tubo" && !tubos[k]) tubos[k] = {clave:C.TUBO_DEF.clave, desc:C.TUBO_DEF.desc, grosor:C.TUBO_DEF.grosor}; });
    const pd = {id: base ? base.id : Date.now(), nombre: st.nombre||"Cancel combinado", ubicacion: st.ubicacion, cantidad: Math.max(1, parseInt(st.cantidad)||1),
      acabado: secs[0].acabado, vidrioId: secs[0].vidrioId, noVid: secs.every(s=>s.noVid), cfg: `${secs.length} secciones`, ancho: m.w, alto: m.h,
      secciones: secs.map(s=>{ const x={...s}; delete x.id; delete x.cantidad; delete x.ubicacion; return x; }), uniones: {...st.uniones}};
    if(Object.keys(tubos).length) pd.tubos = tubos;
    if(st.marco && st.marco.clave) pd.marco = {...st.marco};
    if(Object.keys(st.subs).length) pd.subs = {...st.subs};
    return pd; };
  const b = UI.modal(`<h2>${base?"Cancel combinado":"Combinar en un cancel"}</h2><div id="cb-cuerpo"></div>
    <div class="fila-btns"><button class="btn pri" type="button" id="cb-ok">${base?"Guardar cambios":"Combinar"}</button><button class="btn" type="button" id="cb-no">Cancelar</button></div>`, true);
  pinta();
  // Elevación interactiva: tocar un perfil muestra su clave y cortes; se puede sustituir por otra clave (todo el corte)
  b.addEventListener("click", e=>{
    const ok = e.target.closest("[data-subok]"), del = e.target.closest("[data-subdel]");
    if(ok || del){ e.stopPropagation();
      const key = (ok||del).dataset.subok || (ok||del).dataset.subdel, R = C.buildPartida(armar()), r = R && R.perfiles.find(x=>x.key===key); if(!r) return;
      const sec = r.seccion, kOrig = sec!=null ? key.replace(/^s\d+:/,"") : key, dest = sec!=null ? (secs[sec].subs = {...(secs[sec].subs||{})}) : st.subs;
      if(del){ delete dest[kOrig]; pinta(); return; }
      const cl = String(b.querySelector(`[data-subk="${CSS.escape(key)}"]`).value||"").trim(); if(!cl){ UI.toast("Escriba la clave del perfil", true); return; }
      const acab = secs[0].acabado, cat = C.perfilCat(cl, acab), alguno = C.PERF_L.find(x=>String(x.clave)===cl);
      if(!cat && !alguno){ UI.toast(`La clave ${cl} no está en el catálogo de perfiles`, true); return; }
      if(cl===String(r.claveOrig)) delete dest[kOrig]; else dest[kOrig] = {clave:cl, desc:(cat||alguno).nombre};
      pinta(); UI.toast(cat ? `Corte cambiado a ${cl}` : `Corte cambiado a ${cl} (no tiene precio en ${acab})`, !cat); return; }
    const m = e.target.closest(".elev-int [data-m]"); if(!m) return;
    e.stopPropagation();
    const g = m.closest("[data-sec]"), sec = g ? +g.dataset.sec : null; let sel = {sec, m:m.dataset.m};
    // el lado de un fijo que da el marco perimetral selecciona el marco
    if(sec!=null && /^f-(sup|inf|izq|der)$/.test(sel.m)){ const R = C.buildPartida(armar()), Rs = R && R.combinado.Rs[sec], l = sel.m.slice(2);
      if(Rs && Rs.fijo && Rs.fijo.lados[l]==="marco") sel = {sec:null, m:"cm-"+l}; }
    st.sel = st.sel && st.sel.sec===sel.sec && st.sel.m===sel.m ? null : sel; pinta();
    const p = b.querySelector("#cb-selp"); if(p && st.sel) p.scrollIntoView({block:"nearest"}); }, true);
  b.addEventListener("change", e=>{ const t=e.target, ds=t.dataset;
    if(ds.subk!=null) return;
    if(ds.cf!=null){ secs[+ds.cf].fila=+t.value; st.uniones={}; st.sel=null; }
    else if(ds.cw!=null || ds.ch!=null){ // medida de una sección: recalcula el cancel completo
      const s=secs[+(ds.cw!=null?ds.cw:ds.ch)], c=ds.cw!=null?"ancho":"alto", v=parseFloat(t.value);
      if(!(v>=0.1 && v<=20)) { UI.toast("Escriba la medida en metros (por ejemplo 2.20)", true); t.value=s[c]; } else s[c]=v; }
    else if(ds.ci!=null){ const v=parseFloat(t.value); const s=secs[+ds.ci]; if(v>=0) s.incl={menor:v, lado:(s.incl&&s.incl.lado)||"der"}; else delete s.incl; }
    else if(ds.cl!=null){ const s=secs[+ds.cl]; if(s.incl) s.incl.lado=t.value; }
    else if(ds.cu!=null){ st.uniones[ds.cu]=t.value; if(t.value==="tubo" && !st.tubos[ds.cu]) st.tubos[ds.cu] = {clave:C.TUBO_DEF.clave, desc:C.TUBO_DEF.desc, grosor:C.TUBO_DEF.grosor}; }
    else if(ds.tc!=null){ st.tubos[ds.tc] = {...C.tuboDe(st, ds.tc), clave:String(t.value).trim()}; }
    else if(ds.tg!=null){ st.tubos[ds.tg] = {...C.tuboDe(st, ds.tg), grosor:Math.max(0, parseFloat(t.value)||0)/1000}; }
    else if(t.id==="cb-mk"){ st.marco = t.checked ? {clave:"", sup:true, izq:true, der:true, inf:false} : null; }
    else if(t.id==="cb-mkc"){ if(st.marco) st.marco.clave = String(t.value).trim(); }
    else if(ds.mkl!=null){ if(st.marco) st.marco[ds.mkl] = t.checked; }
    else if(t.id==="cb-nom") st.nombre=t.value; else if(t.id==="cb-ubi") st.ubicacion=t.value; else if(t.id==="cb-q") st.cantidad=t.value;
    if(t.matches("input[type=number],input:not([type])")) refresca(); else pinta(); });
  b.querySelector("#cb-no").onclick = () => { UI.cerrarModal(); panelPartidas(); };
  b.querySelector("#cb-ok").onclick = async () => {
    const pd = armar(); if(!C.buildPartida(pd)){ UI.toast("No se pudo calcular el cancel combinado", true); return; }
    if(base){ if(base.precioFijo) pd.precioFijo = base.precioFijo; P.partidas[idx] = pd; }
    else { const i0 = Math.min(...sel); P.partidas = P.partidas.filter((x,i)=>!sel.includes(i)); P.partidas.splice(i0, 0, pd); }
    editIdx = null; UI.cerrarModal(); await guardar(true); pintarBarra(); panelPartidas(); UI.toast(base ? "Cancel combinado actualizado" : "Partidas combinadas en un solo cancel"); };
}
$("drawer").addEventListener("click", async e=>{
  const t=e.target.closest("button"); if(!t) return;
  if(t.hasAttribute("data-cerrar")){ UI.cerrarDrawer(); return; }
  const d=t.dataset;
  if(d.ed!=null && P.partidas[+d.ed].secciones){ modalCombinado(null, +d.ed); return; }
  if(d.sepc!=null){ const i=+d.sepc, c=P.partidas[i];
    if(!(await UI.confirmar(`¿Separar «${c.nombre||"Cancel combinado"}» en ${c.secciones.length} partidas independientes?`,"Sí, separar"))){ panelPartidas(); return; }
    const sueltas=c.secciones.map((s,k)=>{ const x=JSON.parse(JSON.stringify(s)); delete x.fila; delete x.incl; x.id=Date.now()+k; x.cantidad=c.cantidad; x.ubicacion=c.ubicacion||x.ubicacion||""; return x; });
    P.partidas.splice(i,1,...sueltas); editIdx=null; await guardar(true); pintarBarra(); panelPartidas(); return; }
  if(d.accion==="combinar"){ const sel=[...$("drawer").querySelectorAll("[data-selc]:checked")].map(x=>+x.dataset.selc); if(sel.length>1) modalCombinado(sel, null); return; }
  if(d.ed!=null){ editIdx=+d.ed; C.cargarEnEditor(P.partidas[editIdx]); UI.cerrarDrawer(); pintarBarra(); UI.toast(`Editando partida ${editIdx+1}: cambie lo necesario y pulse «Actualizar partida»`); return; }
  if(d.pfijo!=null){ if(esAdmin()) modalPrecioFijo(+d.pfijo); return; }
  if(d.dup!=null){ const c=JSON.parse(JSON.stringify(P.partidas[+d.dup])); c.id=Date.now(); P.partidas.splice(+d.dup+1,0,c); await guardar(true); panelPartidas(); return; }
  if(d.up!=null||d.down!=null){ const i=+(d.up??d.down), j=d.up!=null?i-1:i+1; [P.partidas[i],P.partidas[j]]=[P.partidas[j],P.partidas[i]]; if(editIdx===i) editIdx=j; else if(editIdx===j) editIdx=i; await guardar(true); panelPartidas(); return; }
  if(d.del!=null){ const i=+d.del; if(!(await UI.confirmar(`¿Eliminar la partida ${i+1} (${nombrePartida(P.partidas[i], C.buildPartida(P.partidas[i]))})?`,"Sí, eliminar"))){ panelPartidas(); return; }
    P.partidas.splice(i,1); if(editIdx===i) editIdx=null; else if(editIdx>i) editIdx--; await guardar(true); pintarBarra(); panelPartidas(); return; }
  if(d.imp){ if(window.IMPR) window.IMPR.abrir(d.imp); return; }
  if(d.abrir!=null){ const a=await Almacen.listar(), p=a.find(x=>String(x.id)===d.abrir); if(p){ ponerP(p); editIdx=null; pintarBarra("Guardado"); UI.cerrarDrawer(); UI.toast("Proyecto "+p.folio+" abierto"); } return; }
  if(d.dupp!=null){ const a=await Almacen.listar(), p=a.find(x=>String(x.id)===d.dupp); if(p){ ponerP(JSON.parse(JSON.stringify(p))); P.id=null; P.folio=""; P.proyecto=(P.proyecto||"")+" (copia)"; editIdx=null; await guardar(); panelProyectos(); } return; }
  if(d.delp!=null){ const a=await Almacen.listar(), p=a.find(x=>String(x.id)===d.delp); if(!p) return;
    if(!(await UI.confirmar(`¿Eliminar el proyecto ${p.folio} (${tituloP(p)}) y sus ${p.partidas.length} partidas? No se puede deshacer.`,"Sí, eliminar"))){ panelProyectos(); return; }
    await Almacen.borrar(p.id); if(P.id===p.id){ ponerP(nuevoProyecto()); editIdx=null; pintarBarra("Sin guardar"); } panelProyectos(); return; }
  if(d.accion==="guardar"){ leerDatos(); await guardar(); panelProyectos(); return; }
  if(d.accion==="act-precios"){
    const antes=calcular(P).reduce((a,{pd,R})=>a+(R?R.unit*pd.cantidad:0),0);
    const desp=P.partidas.reduce((a,pd)=>{ const R=C.buildPartida(pd,null); return a+(R?R.unit*pd.cantidad:0); },0);
    if(!(await UI.confirmar(`Se cambiarán los precios guardados por los del catálogo vigente. Total del proyecto: ${mxn(antes)} → ${mxn(desp)} (sin IVA).`,"Sí, actualizar precios"))){ panelPartidas(); return; }
    P.precios=null; capturar(P); await guardar(true); UI.toast("Precios del proyecto actualizados"); panelPartidas(); return; }
  if(d.accion==="nuevo"){ ponerP(nuevoProyecto()); editIdx=null; pintarBarra("Sin guardar"); panelProyectos(); UI.toast("Proyecto nuevo: agregue partidas"); return; }
  if(d.accion==="subir-catalogo"){ t.disabled=true; t.textContent="Subiendo…";
    try{ await N.subirCatalogo(); UI.toast("Catálogo subido a la nube"); }catch(e){ UI.toast("No se pudo subir el catálogo: "+e.message, true); }
    panelProyectos(); return; }
  if(d.accion==="migrar"){ const loc=Local._leer(), ya=new Set((await Almacen.listar()).map(p=>p.id)); let n=0;
    for(const p of loc){ if(!ya.has(p.id) && await Almacen.guardar(p)) n++; }
    if(n===loc.filter(p=>!ya.has(p.id)).length){ try{ localStorage.removeItem(KEY); }catch(e){} }
    UI.toast(`${n} proyecto(s) subidos a la nube`); panelProyectos(); return; }
  if(d.accion==="salir"){ if(await UI.confirmar("¿Cerrar sesión en este equipo?","Sí, cerrar sesión")) N.salir(); else panelProyectos(); return; }
  if(d.accion==="exportar"){ exportar(); return; }
  if(d.accion==="importar"){ $("imp-file").click(); return; }
});

/* ---------- Panel de proyectos ---------- */
function leerDatos(){ const v=id=>($(id)||{}).value; P.cliente=(v("pr-cliente")||"").trim(); P.proyecto=(v("pr-proyecto")||"").trim(); }
async function panelProyectos(){
  const lista=(await Almacen.listar()).sort((a,b)=>String(b.actualizado||b.fecha).localeCompare(String(a.actualizado||a.fecha)));
  const fecha=d=>new Date(d).toLocaleDateString("es-MX",{day:"numeric",month:"short",year:"numeric"});
  const totalP=p=>calcular(p).reduce((a,{pd,R})=>a+(R?R.unit*pd.cantidad:0),0);
  UI.drawer(`<div class="dr-head"><h2>Proyectos</h2><button class="btn" type="button" data-cerrar>Cerrar</button></div>
  <div class="dr-body">
    ${window.PERFIL&&window.PERFIL.admin?`<div class="item como"><label class="kv-l">Cotizar para el taller<select id="pr-taller"><option value="${esc(window.PERFIL.taller)}">${esc(window.PERFIL.datosTaller.nombre||window.PERFIL.taller)}</option></select></label>
      <span class="note">Elija un taller cliente para ver y editar sus proyectos o cotizar a su nombre: las impresiones salen con sus datos y su logo.</span></div>`:""}
    <div class="item on"><h3>${P.folio?esc(P.folio):"Proyecto nuevo (sin guardar)"}</h3>
      <div class="kv"><label class="full">Cliente<input id="pr-cliente" value="${esc(P.cliente)}" maxlength="80" placeholder="Nombre del cliente"></label>
      <label class="full">Proyecto<input id="pr-proyecto" value="${esc(P.proyecto)}" maxlength="80" placeholder="Ej. Casa Cipreses 54"></label></div>
      ${window.PERFIL&&window.PERFIL.admin&&N&&N.taller==="scavi"?`<label class="full kv-l">Imprimir con datos de<select id="pr-marca"><option value="">SCAVi (consultoría)</option></select></label>`:""}
      <div class="acc"><button class="btn pri mini" type="button" data-accion="guardar">Guardar datos</button><button class="btn mini" type="button" data-accion="nuevo">Nuevo proyecto</button></div></div>
    <input id="pr-busca" type="search" placeholder="Buscar por folio, cliente o proyecto" style="font:500 .86rem var(--f-body);padding:7px 9px;border:1px solid var(--line);border-radius:6px;background:var(--surface);color:var(--ink)">
    <div id="pr-lista">${lista.length?lista.map(p=>`<div class="item${p.id===P.id?" on":""}" data-busca="${esc((p.folio+" "+p.cliente+" "+p.proyecto).toLowerCase())}">
      <h3>${esc(p.folio)} · ${esc(tituloP(p))}</h3>
      <div class="meta2">${p.cliente?`<span>${esc(p.cliente)}</span>`:""}<span>${p.partidas.length} partidas</span><span>${fecha(p.actualizado||p.fecha)}${p.modNombre&&Nube&&window.PERFIL&&window.PERFIL.rol!=="normal"?" · "+esc(p.modNombre):""}</span><span class="monto">${mxn(totalP(p))}</span></div>
      <div class="acc"><button class="btn mini pri" type="button" data-abrir="${p.id}">Abrir</button><button class="btn mini" type="button" data-dupp="${p.id}">Duplicar</button><button class="btn mini danger" type="button" data-delp="${p.id}">Eliminar</button></div></div>`).join("")
      :`<p class="empty">Aún no hay proyectos guardados. Al agregar la primera partida el proyecto se guarda solo.</p>`}</div></div>
  <div class="dr-foot"><span class="note">Los proyectos se guardan en ${esc(Almacen.nombre)}.</span>
    ${window.VIGENCIA&&VIGENCIA.nota() ? `<span class="note" id="pr-vigencia"><b>${esc(VIGENCIA.nota())}.</b></span>` : ""}
    ${N && window.__DATOS.origenCatalogo==="local" ? `<span class="note"><b>El catálogo de recetas y precios todavía no está en la nube.</b> Súbalo para usar el cotizador desde cualquier equipo.</span>` : ""}
    ${N && Local._leer().length ? `<span class="note">Hay ${Local._leer().length} proyecto(s) guardados solo en este navegador.</span>` : ""}
    <div class="fila-btns">
      ${N && window.__DATOS.origenCatalogo==="local" ? `<button class="btn pri" type="button" data-accion="subir-catalogo">Subir catálogo a la nube</button>` : ""}
      ${N && Local._leer().length ? `<button class="btn" type="button" data-accion="migrar">Subir proyectos de este navegador</button>` : ""}
      <button class="btn" type="button" data-accion="exportar">Descargar respaldo</button><button class="btn" type="button" data-accion="importar">Cargar respaldo</button>
      ${N ? `<button class="btn" type="button" data-accion="salir">Cerrar sesión</button>` : ""}</div></div>`);
  if($("pr-taller")) llenarTalleres();
  if($("pr-marca")) llenarMarca();
  $("pr-busca").addEventListener("input", e=>{ const q=e.target.value.toLowerCase().trim(); document.querySelectorAll("#pr-lista .item").forEach(it=>it.hidden=q&&!it.dataset.busca.includes(q)); });
  ["pr-cliente","pr-proyecto"].forEach(id=>$(id).addEventListener("change", async ()=>{ leerDatos(); if(P.id) await guardar(true); pintarBarra(); }));
}
$("btn-proy").addEventListener("click", panelProyectos);
/* Admin, en SCAVi: imprimir un proyecto con los datos de otro taller (cuando el cliente lo pide) */
async function llenarMarca(){
  const s=$("pr-marca"); if(!s) return; let ts=[]; try{ ts=await N.talleres(); }catch(e){ return; }
  ts.filter(t=>t.id!=="scavi").sort((a,b)=>String(a.nombre||a.id).localeCompare(String(b.nombre||b.id),"es")).forEach(t=>{ (window.TALLERES_IMP=window.TALLERES_IMP||{})[t.id]=t; s.insertAdjacentHTML("beforeend",`<option value="${esc(t.id)}"${P.marcaTaller===t.id?" selected":""}>${esc(t.nombre||t.id)}</option>`); });
  s.onchange=async ()=>{ if(s.value) P.marcaTaller=s.value; else delete P.marcaTaller; if(P.id) await guardar(true); UI.toast(s.value?"Este proyecto se imprimirá con los datos de "+s.selectedOptions[0].text:"Este proyecto se imprimirá con los datos de SCAVi"); };
}
/* Admin: cambiar el taller con el que se cotiza (sus proyectos, folios, datos y logo) */
async function llenarTalleres(){
  const s=$("pr-taller"); if(!s) return;
  let ts=[]; try{ ts=await N.talleres(); }catch(e){ return; }
  const act=window.PERFIL.taller;
  ts.sort((a,b)=>(a.id==="scavi"?-1:b.id==="scavi"?1:String(a.nombre||a.id).localeCompare(String(b.nombre||b.id),"es")));
  s.innerHTML=ts.map(t=>`<option value="${esc(t.id)}"${t.id===act?" selected":""}>${esc(t.id==="scavi"?"SCAVi (mi consultoría)":(t.nombre||t.id))}</option>`).join("");
  s.onchange=async ()=>{
    const id=s.value; s.disabled=true;
    try{ await N.cambiarTaller(id); ponerP(nuevoProyecto()); editIdx=null; pintarBarra("Sin guardar");
      UI.toast(id==="scavi"?"Cotizando para SCAVi":"Cotizando para "+(window.PERFIL.datosTaller.nombre||id)); }
    catch(e){ UI.toast("No se pudo cambiar de taller: "+e.message, true); }
    panelProyectos();
  };
}

/* ---------- Respaldo ---------- */
async function exportar(){
  const data=JSON.stringify({app:"cotizador-lineas", version:1, exportado:new Date().toISOString(), proyectos:await Almacen.listar()}, null, 1);
  const a=document.createElement("a"); a.href=URL.createObjectURL(new Blob([data],{type:"application/json"}));
  a.download=`respaldo-cotizador-${new Date().toISOString().slice(0,10)}.json`; document.body.appendChild(a); a.click(); a.remove();
  UI.toast("Respaldo descargado");
}
const inp=document.createElement("input"); inp.type="file"; inp.accept=".json,application/json"; inp.id="imp-file"; inp.hidden=true; document.body.appendChild(inp);
inp.addEventListener("change", async ()=>{
  const f=inp.files[0]; inp.value=""; if(!f) return;
  try{ const d=JSON.parse(await f.text()); const ps=d.proyectos||[]; if(!Array.isArray(ps)) throw new Error("formato no reconocido");
    const ya=new Set((await Almacen.listar()).map(p=>p.id)); let n=0;
    for(const p of ps){ if(p && p.id && Array.isArray(p.partidas) && !ya.has(p.id)){ await Almacen.guardar(p); n++; } }
    UI.toast(`${n} proyecto(s) cargados del respaldo`+(ps.length>n?` · ${ps.length-n} ya existían`:"")); panelProyectos();
  }catch(e){ UI.toast("No se pudo leer el respaldo: "+e.message, true); }
});

/* ---------- Perfil y herraje extra (como en SCAVi) ---------- */
function modalExtra(tipo){
  const W=C.toMM($("in-w").value)/1000, H=C.toMM($("in-h").value)/1000, acab=$("in-acab").value;
  const esP = tipo==="perfil";
  const items = esP ? C.PERF_L.filter(x=>!x.inactivo && C.visible(x) && (x.acabado===acab || /sin\s*acabado/i.test(x.acabado))).map(x=>({id:x.clave, t:x.nombre, s:x.clave+" · "+mxn(x.pml)+"/ml"}))
                    : [...C.HERR.values()].filter(h=>!h.inactivo && C.visible(h)).map(h=>({id:String(h.id), clave:h.clave, t:h.d, s:[h.ml?mxn(h.ml)+"/ml":"", h.pu?mxn(h.pu)+"/pza":"", h.m2?mxn(h.m2)+"/m²":""].filter(Boolean).join(" · ")}));
  let elegido=null;
  const b=UI.modal(`<div class="mb-head"><h2>${esP?"Perfil extra":"Herraje extra"}</h2><button class="btn" type="button" id="ex-cerrar">Cerrar</button></div>
    <p class="note">${esP?`Acabado ${esc(acab)}. `:""}Cortes verticales usan el alto (${H.toFixed(2)} m) y horizontales el ancho (${W.toFixed(2)} m), salvo que indique otro largo.</p>
    <input id="ex-busca" type="search" placeholder="${esP?"Buscar por clave o nombre":"Buscar herraje"}" style="font:500 .86rem var(--f-body);padding:7px 9px;border:1px solid var(--line);border-radius:6px;background:var(--surface);color:var(--ink)">
    <div class="lista-busq" id="ex-lista"></div>
    <div class="kv">
      ${esP?"":`<label class="full">Piezas<input id="ex-cant" type="number" min="0" step="1" value="0"></label>`}
      <label>Cortes verticales<input id="ex-v" type="number" min="0" step="1" value="${esP?1:0}"></label><label>Largo vertical (m, 0 = alto)<input id="ex-lv" type="number" min="0" step="0.01" value="0"></label>
      <label>Cortes horizontales<input id="ex-h" type="number" min="0" step="1" value="0"></label><label>Largo horizontal (m, 0 = ancho)<input id="ex-lh" type="number" min="0" step="0.01" value="0"></label>
    </div>
    <p class="prev" id="ex-prev">Elija ${esP?"un perfil":"un herraje"} de la lista.</p>
    <div class="fila-btns"><button class="btn pri" type="button" id="ex-ok">Agregar a la partida</button></div>`);
  const pintar=q=>{ q=(q||"").toLowerCase().trim(); const f=items.filter(x=>!q||(x.t+" "+x.id).toLowerCase().includes(q)).slice(0,80);
    b.querySelector("#ex-lista").innerHTML=f.map(x=>`<button type="button" data-id="${esc(x.id)}" class="${elegido===x.id?"on":""}"><span>${esc(x.t)}${window.IMG?window.IMG.marca(esP?x.id:x.clave, x.t, true):""}</span><small>${esc(x.s)}</small></button>`).join("")||`<p class="empty" style="padding:8px">Sin resultados.</p>`; };
  const num=id=>+(b.querySelector("#"+id)||{}).value||0;
  const prev=()=>{ if(!elegido){ return; }
    const v=num("ex-v"), h=num("ex-h"), lv=num("ex-lv")||H, lh=num("ex-lh")||W, ml=v*lv+h*lh;
    if(esP){ const c=C.perfilCat(elegido,acab); b.querySelector("#ex-prev").innerHTML=c?`<b>${esc(c.clave)} ${esc(c.nombre)}</b> · ${ml.toFixed(2)} ml × ${mxn(c.pml)} = <b>${mxn(ml*c.pml)}</b>`:`Clave ${esc(elegido)} sin precio en acabado ${esc(acab)}.`; }
    else { const hh=C.HERR.get(elegido), pz=num("ex-cant"), costo=(hh.ml||0)*ml+(hh.pu||0)*pz; b.querySelector("#ex-prev").innerHTML=`<b>${esc(hh.d)}</b> · ${ml?ml.toFixed(2)+" ml":""}${ml&&pz?" + ":""}${pz?pz+" pza":""} = <b>${mxn(costo)}</b>`; } };
  pintar("");
  b.querySelector("#ex-busca").addEventListener("input", e=>pintar(e.target.value));
  b.querySelector("#ex-lista").addEventListener("click", e=>{ const t=e.target.closest("[data-id]"); if(!t) return; elegido=t.dataset.id; b.querySelectorAll("#ex-lista button").forEach(x=>x.classList.toggle("on",x===t)); prev(); });
  b.addEventListener("input", e=>{ if(e.target.type==="number") prev(); });
  b.querySelector("#ex-cerrar").onclick=UI.cerrarModal;
  b.querySelector("#ex-ok").onclick=()=>{
    if(!elegido){ UI.toast("Elija "+(esP?"un perfil":"un herraje"), true); return; }
    const ex = esP ? {tipo:"perfil", clave:elegido, v:num("ex-v"), lv:num("ex-lv"), h:num("ex-h"), lh:num("ex-lh")}
                   : {tipo:"herraje", herrajeId:elegido, cant:num("ex-cant"), v:num("ex-v"), lv:num("ex-lv"), h:num("ex-h"), lh:num("ex-lh")};
    if(esP && !(ex.v>0||ex.h>0)){ UI.toast("Indique al menos un corte", true); return; }
    if(!esP && !(ex.cant>0||ex.v>0||ex.h>0)){ UI.toast("Indique piezas o cortes", true); return; }
    C.st.extras.push(ex); C.render(); UI.cerrarModal(); UI.toast((esP?"Perfil":"Herraje")+" extra agregado a la partida");
  };
}
$("btn-ex-perfil").addEventListener("click", ()=>modalExtra("perfil"));
$("btn-ex-herraje").addEventListener("click", ()=>modalExtra("herraje"));

pintarBarra("Sin guardar");
})();
