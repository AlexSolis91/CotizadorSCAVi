(function(){
/* =====================================================================
   Pantallas: Cotizar · Catálogos (perfiles, herrajes, vidrios)
   El administrador consulta, edita, da de alta, desactiva y elimina. Cada cambio se guarda
   en la nube (catalogo/{tipo}) y el cotizador se recalcula con el precio nuevo.
   Alertas: por confirmar · sin precio · más de 1 año.
   Fechas de un artículo: act = día en que se actualizó en la app · f = fecha del precio (la de la factura o cotización, si la hay).
   ===================================================================== */
const C = window.COT, UI = window.UI, N = window.NUBE, $ = id => document.getElementById(id), esc = C.esc, mxn = C.mxn;
const CAT = window.__DATOS.cat;
const ADMIN = !!(N && N.admin);
const TIPOS = {perfiles:"Perfiles", herrajes:"Herrajes", vidrios:"Vidrios"};
const ALERTA = {pend:["Por confirmar","bad"], sin:["Sin precio","bad"], viejo:["Más de 1 año","est"]};
const st = {tipo:"perfiles", q:"", estado:"", prov:"", acab:"", orden:null, desc:false};
const fechaTxt = f => { const d=Date.parse(f||""); return isFinite(d) ? new Date(d+6e4*new Date().getTimezoneOffset()).toLocaleDateString("es-MX",{day:"numeric",month:"short",year:"numeric"}) : "—"; };
const actDe = x => x.act || x.f;
const celdaFecha = x => fechaTxt(actDe(x)) + (x.act && x.f && x.act!==x.f ? `<small class="doc-f" title="Fecha de la factura o cotización">doc. ${fechaTxt(x.f)}</small>` : "");
const num = v => { const n=parseFloat(String(v).replace(",",".")); return isFinite(n)&&n>=0 ? n : 0; };

/* ---------- Dónde se usa cada artículo (recetas SCAVi, recetas Cuprum, mosquiteros, Duovent) ---------- */
let USO = null;
function indiceUso(){
  const u = {p:new Map(), h:new Map()};
  const add = (m,k,n)=>{ k=String(k); if(!m.has(k)) m.set(k,new Set()); m.get(k).add(n); };
  C.SC.recetas.forEach(r=>r.configs.forEach(c=>{
    const n = r.nombre;
    c.perfiles.forEach(cp=>{ add(u.p,cp.clave,n); (cp.g||[]).forEach(g=>(g.op||[]).forEach(([cl])=>add(u.p,cl,n))); });
    c.herrajes.forEach(ch=>add(u.h,ch.id,n));
  }));
  const eq = C.DB.equivHerrajes||{};
  Object.values(C.DB.lineas).flat().forEach(p=>{
    const n = p.nombre+" (Cuprum)";
    const walk=o=>{ if(Array.isArray(o)) o.forEach(walk); else if(o&&typeof o==="object"){
      if(o.clave && (o.corte||o.pzs) && !o.u) add(u.p,o.clave,n);
      if(o.clave && o.u){ const e=eq[o.clave]; if(e) add(u.h,e.id,n); else if(C.HERR_CLAVE.has(o.clave)) add(u.h,C.HERR_CLAVE.get(o.clave).id,n); }
      if(o.scaviId) add(u.h,o.scaviId,n);
      Object.values(o).forEach(walk); } };
    walk(p.perfiles); walk(p.herrajes); walk(p.duovent); walk(p.adaptador);
    if(p.modelo){ const M=p.modelo; [M.marco, M.cabezal, M.intermedio, M.sello, ...(M.cercos||[]), ...(M.zoclos||[]), ...Object.values(M.junquillo||{})].forEach(x=>x&&add(u.p,x.clave,n));
      Object.values(M.herrajes||{}).flat().forEach(h=>add(u.h,h.id,n)); const op=M.opciones||{}; [op.calza, op.bisagra&&op.bisagra.libro, ...((op.bisagra||{}).piso||[]), ...(op.chapa||[]), ...(op.cierra||[]), ...(op.jaladera||[])].forEach(id=>id&&add(u.h,id,n)); }
  });
  const MQ = C.DB.mosquiteros||{kits:{}};
  Object.values(MQ.kits).forEach(k=>Object.values(k).forEach(t=>{
    ["perfilesHoja","perfilesCancel"].forEach(x=>(t[x]||[]).forEach(p=>add(u.p,p.clave,"Kit de mosquitero")));
    (t.cambios||[]).forEach(x=>add(u.p,x.a,"Kit de mosquitero"));
    ["herrajesHoja","herrajesCancel"].forEach(x=>(t[x]||[]).forEach(h=>add(u.h,h.id,"Kit de mosquitero")));
  }));
  return u;
}
const usos = (tipo, it) => { USO = USO || indiceUso(); const s = tipo==="perfiles" ? USO.p.get(String(it.clave)) : tipo==="herrajes" ? USO.h.get(String(it.id)) : null; return s ? [...s].sort() : []; };

/* ---------- Conteo de alertas ---------- */
function conteo(tipo){
  const c = {total:0, pend:0, sin:0, viejo:0, inactivo:0};
  CAT[tipo].forEach(x=>{ c.total++; if(x.inactivo){ c.inactivo++; return; } const a=C.alertaPrecio(x,tipo); if(a) c[a]++; });
  return c;
}
function pintarBadge(){
  const n = Object.keys(TIPOS).reduce((a,t)=>{ const c=conteo(t); return a+c.pend+c.sin+c.viejo; },0);
  const b=$("nav-badge"); b.textContent=n; b.hidden=!n; b.title=n+" precio(s) por confirmar, sin precio o con más de 1 año";
}

/* ---------- Navegación entre pantallas ---------- */
function vista(v){
  document.body.dataset.vista = v;
  document.querySelectorAll("[data-vista]").forEach(b=>b.setAttribute("aria-pressed", String(b.dataset.vista===v)));
  if(!ADMIN && v!=="cotizar") v="cotizar"; // Catálogos, Recetas y Usuarios son solo del admin
  document.querySelectorAll("[data-vista]").forEach(b=>b.setAttribute("aria-pressed", String(b.dataset.vista===v)));
  $("v-cat").hidden = v!=="catalogos"; $("v-rec").hidden = v!=="recetas"; $("v-usr").hidden = v!=="usuarios"; document.querySelector(".cols").hidden = v!=="cotizar";
  if(v==="usuarios" && window.USUARIOS) window.USUARIOS.pintar();
  if(v==="catalogos"){ TALLERES = null; cargarTalleres(); pintar(); }
  if(v==="recetas" && window.RECETAS) window.RECETAS.pintar();
  if(v==="cotizar") C.render();
}

$("nav").addEventListener("click", e=>{ const b=e.target.closest("[data-vista]"); if(b) vista(b.dataset.vista); });

/* ---------- Tabla del catálogo ---------- */
const COLS = {
  perfiles: [["clave","Clave"],["nombre","Nombre"],["acabado","Acabado"],["prov","Proveedor"],["tramo","Tramo","r"],["precio","Precio tramo","r"],["pml","$/ml","r"],["f","Actualizado"],["estado","Estado"]],
  herrajes: [["clave","Clave"],["d","Descripción"],["prov","Proveedor"],["pu","$/pza","r"],["ml","$/ml","r"],["m2","$/m²","r"],["f","Actualizado"],["estado","Estado"]],
  vidrios:  [["d","Descripción"],["tipo","Tipo"],["prov","Proveedor"],["lam","Lámina","r"],["lamina","Precio lámina","r"],["m2","$/m²","r"],["f","Actualizado"],["estado","Estado"]]
};
const valor = (x,k,tipo) => k==="pml" ? (+x.precio||0)/(+x.tramo||6.1) : k==="estado" ? (x.inactivo?"z":(C.alertaPrecio(x,tipo)||"y")) : k==="f" ? actDe(x) : k==="lam" ? (x.ancho*x.alto||0) : x[k];
function filtrados(){
  const t=st.tipo, q=st.q.toLowerCase().trim();
  let l = CAT[t].filter(x=>{
    if(st.estado==="inactivo" ? !x.inactivo : (x.inactivo && st.estado!=="todos")) return false;
    const a = C.alertaPrecio(x,t);
    if(st.estado==="alerta" && !a) return false;
    if(["pend","sin","viejo"].includes(st.estado) && a!==st.estado) return false;
    if(st.estado==="ok" && a) return false;
    if(st.prov && (x.prov||"")!==st.prov) return false;
    if(st.acab && t==="perfiles" && x.acabado!==st.acab) return false;
    if(q && !Object.values({c:x.clave,n:x.nombre,d:x.d,a:x.acabado,p:x.prov,t:x.tipo}).join(" ").toLowerCase().includes(q)) return false;
    return true;
  });
  const k = st.orden || (t==="vidrios" ? "d" : "clave");
  l.sort((a,b)=>{ const va=valor(a,k,t), vb=valor(b,k,t); const r = typeof va==="number"&&typeof vb==="number" ? va-vb : String(va??"").localeCompare(String(vb??""),"es",{numeric:true}); return st.desc?-r:r; });
  return l;
}
function chipEstado(x,t){
  if(x.inactivo) return `<span class="tg ext">Inactivo</span>`;
  const a=C.alertaPrecio(x,t); return a ? `<span class="tg ${ALERTA[a][1]}">${ALERTA[a][0]}</span>` : `<span class="tg calc">Confirmado</span>`;
}
function fila(x,t){
  const d = x.inactivo ? " inactivo" : C.alertaPrecio(x,t) ? " alerta-"+C.alertaPrecio(x,t) : "";
  const p = v => v>0 ? mxn(v) : `<span class="muted">—</span>`;
  if(t==="perfiles") return `<tr class="crow${d}" data-id="${esc(x.id)}"><td class="cl">${esc(x.clave)}${window.IMG?window.IMG.marca(x.clave, x.nombre):""}</td><td>${esc(x.nombre)}${chipTaller(x)}</td><td>${esc(x.acabado)}</td><td>${esc(x.prov||"")}</td><td class="r">${(+x.tramo||0).toFixed(2)} m</td><td class="r">${p(+x.precio)}</td><td class="r">${p((+x.precio||0)/(+x.tramo||6.1))}</td><td>${celdaFecha(x)}</td><td>${chipEstado(x,t)}</td></tr>`;
  if(t==="herrajes") return `<tr class="crow${d}" data-id="${esc(x.id)}"><td class="cl">${esc(x.clave||"")}${window.IMG?window.IMG.marca(x.clave, x.d):""}</td><td>${esc(x.d)}${chipTaller(x)}</td><td>${esc(x.prov||"")}</td><td class="r">${p(x.pu)}</td><td class="r">${p(x.ml)}</td><td class="r">${p(x.m2)}</td><td>${celdaFecha(x)}</td><td>${chipEstado(x,t)}</td></tr>`;
  return `<tr class="crow${d}" data-id="${esc(x.id)}"><td>${esc(x.d)}${chipTaller(x)}</td><td>${esc(x.tipo)}</td><td>${esc(x.prov||"")}</td><td class="r">${x.ancho&&x.alto?`${(+x.ancho).toFixed(2)} × ${(+x.alto).toFixed(2)}`:"—"}</td><td class="r">${p(x.lamina)}</td><td class="r">${p(x.m2)}</td><td>${celdaFecha(x)}</td><td>${chipEstado(x,t)}</td></tr>`;
}
function pintar(){
  const t=st.tipo, l=filtrados(), cs={};
  Object.keys(TIPOS).forEach(k=>cs[k]=conteo(k));
  const c=cs[t];
  const provs=[...new Set(CAT[t].map(x=>x.prov||"").filter(Boolean))].sort();
  const acabs=[...new Set(CAT.perfiles.map(x=>x.acabado).filter(Boolean))].sort();
  const banner = window.__DATOS.cat.origen!=="nube" ? `<div class="cat-aviso">${ADMIN && window.__DATOS.cat.origen==="local"
      ? `El catálogo editable todavía no está en la nube. <button class="btn mini pri" type="button" data-cat="subir">Subir catálogo a la nube</button>`
      : `Catálogo de solo lectura: todavía no se ha subido el catálogo editable a la nube.`}</div>` : "";
  $("v-cat").innerHTML = `<div class="cat-wrap">
    <div class="cat-head">
      <div class="cat-tabs" role="tablist">${Object.entries(TIPOS).map(([k,n])=>`<button class="chip" role="tab" type="button" data-tab="${k}" aria-pressed="${k===t}">${n} <small>${cs[k].total}</small>${cs[k].pend+cs[k].sin+cs[k].viejo?`<span class="nbadge">${cs[k].pend+cs[k].sin+cs[k].viejo}</span>`:""}</button>`).join("")}</div>
      ${ADMIN && window.__DATOS.cat.origen==="nube" ? `<span class="fila-btns"><button class="btn" type="button" data-cat="hist">Historial de precios</button><button class="btn" type="button" data-cat="imgs">Imágenes Cuprum</button>${t!=="herrajes"?`<button class="btn" type="button" data-cat="pct">% Actualizar por porcentaje</button>`:""}${t==="herrajes"&&Object.keys(window.__DATOS.alias||{}).length?`<button class="btn" type="button" data-cat="alias">Equivalencias de facturas</button>`:""}<button class="btn pri" type="button" data-cat="nuevo">+ ${t==="perfiles"?"Nuevo perfil":t==="herrajes"?"Nuevo herraje":"Nuevo vidrio"}</button></span>` : ""}
    </div>
    ${banner}
    <div class="cat-resumen">
      <button type="button" class="res bad${st.estado==="pend"?" on":""}" data-est="pend"><b>${c.pend}</b> por confirmar</button>
      <button type="button" class="res bad${st.estado==="sin"?" on":""}" data-est="sin"><b>${c.sin}</b> sin precio</button>
      <button type="button" class="res est${st.estado==="viejo"?" on":""}" data-est="viejo"><b>${c.viejo}</b> con más de 1 año</button>
      <button type="button" class="res ok${st.estado==="ok"?" on":""}" data-est="ok"><b>${c.total-c.pend-c.sin-c.viejo-c.inactivo}</b> confirmados</button>
      ${c.inactivo?`<button type="button" class="res${st.estado==="inactivo"?" on":""}" data-est="inactivo"><b>${c.inactivo}</b> inactivos</button>`:""}
    </div>
    <div class="cat-filtros">
      <input id="cf-q" type="search" placeholder="Buscar por clave, nombre o proveedor" value="${esc(st.q)}">
      <select id="cf-est" aria-label="Estado del precio"><option value="">Activos</option><option value="alerta">Con alerta</option><option value="pend">Por confirmar</option><option value="sin">Sin precio</option><option value="viejo">Más de 1 año</option><option value="ok">Confirmados</option><option value="inactivo">Inactivos</option><option value="todos">Todos</option></select>
      <select id="cf-prov" aria-label="Proveedor"><option value="">Todos los proveedores</option>${provs.map(p=>`<option${p===st.prov?" selected":""}>${esc(p)}</option>`).join("")}</select>
      ${t==="perfiles"?`<select id="cf-acab" aria-label="Acabado"><option value="">Todos los acabados</option>${acabs.map(a=>`<option${a===st.acab?" selected":""}>${esc(a)}</option>`).join("")}</select>`:""}
      <span class="note">${l.length} de ${CAT[t].length}</span>
    </div>
    <div class="cat-tabla"><table><thead><tr>${COLS[t].map(([k,n,r])=>`<th class="${r||""} sortable" data-orden="${k}" aria-sort="${st.orden===k?(st.desc?"descending":"ascending"):"none"}">${n}${st.orden===k?(st.desc?" ▾":" ▴"):""}</th>`).join("")}</tr></thead>
      <tbody>${l.slice(0,600).map(x=>fila(x,t)).join("") || `<tr><td colspan="9" class="empty">Sin resultados con estos filtros.</td></tr>`}</tbody></table>
      ${l.length>600?`<p class="note" style="padding:8px">Se muestran los primeros 600. Use el buscador o los filtros.</p>`:""}</div>
  </div>`;
  $("cf-est").value = st.estado;
  pintarBadge();
}
$("v-cat").addEventListener("click", async e=>{
  const tb=e.target.closest("[data-tab]"); if(tb){ st.tipo=tb.dataset.tab; st.prov=""; st.acab=""; st.orden=null; st.desc=false; pintar(); return; }
  const es=e.target.closest("[data-est]"); if(es){ st.estado = st.estado===es.dataset.est ? "" : es.dataset.est; pintar(); return; }
  const th=e.target.closest("[data-orden]"); if(th){ const k=th.dataset.orden; if(st.orden===k) st.desc=!st.desc; else { st.orden=k; st.desc=false; } pintar(); return; }
  const tr=e.target.closest("tr[data-id]"); if(tr){ const it=CAT[st.tipo].find(x=>String(x.id)===tr.dataset.id); if(it) editar(st.tipo, it); return; }
  const b=e.target.closest("[data-cat]"); if(!b) return;
  if(b.dataset.cat==="nuevo") editar(st.tipo, null);
  if(b.dataset.cat==="pct") porcentaje();
  if(b.dataset.cat==="imgs" && window.IMG) window.IMG.galeria();
  if(b.dataset.cat==="alias") verAlias();
  if(b.dataset.cat==="hist") historial();
  if(b.dataset.cat==="subir"){ b.disabled=true; b.textContent="Subiendo…";
    try{ for(const t of Object.keys(TIPOS)) await N.guardarCat(t, CAT[t]); window.__DATOS.cat.origen="nube"; UI.toast("Catálogo subido a la nube"); }
    catch(err){ UI.toast("No se pudo subir: "+err.message, true); }
    pintar(); }
});
$("v-cat").addEventListener("input", e=>{ if(e.target.id==="cf-q"){ st.q=e.target.value; const pos=e.target.selectionStart; pintar(); const q=$("cf-q"); q.focus(); q.setSelectionRange(pos,pos); } });
$("v-cat").addEventListener("change", e=>{
  if(e.target.id==="cf-est"){ st.estado=e.target.value; pintar(); }
  if(e.target.id==="cf-prov"){ st.prov=e.target.value; pintar(); }
  if(e.target.id==="cf-acab"){ st.acab=e.target.value; pintar(); }
});

/* ---------- Alta / edición ---------- */
/* Artículos exclusivos: un artículo con «taller» solo aparece al cotizar en ese taller */
let TALLERES = null;
const nomTaller = id => ((TALLERES||[]).find(t=>t.id===id)||{}).nombre || id;
async function cargarTalleres(){ if(TALLERES || !ADMIN) return; try{ TALLERES = await N.talleres(); }catch(e){ TALLERES = []; } if(!$("v-cat").hidden) pintar(); }
const chipTaller = x => x.taller ? ` <span class="tg est" title="Solo se ve al cotizar en este taller">solo ${esc(nomTaller(x.taller))}</span>` : "";
function selTaller(x){
  const ops = (TALLERES||[]).filter(t=>t.id!=="scavi").map(t=>`<option value="${esc(t.id)}"${x&&x.taller===t.id?" selected":""}>Solo ${esc(t.nombre||t.id)}</option>`).join("");
  return `<label class="full">Visible para<select id="ce-taller"><option value="">Todos los talleres</option>${x&&x.taller&&!(TALLERES||[]).some(t=>t.id===x.taller)?`<option value="${esc(x.taller)}" selected>Solo ${esc(x.taller)}</option>`:""}${ops}</select></label>`;
}
function campos(tipo, x){ return campos0(tipo, x) + selTaller(x); }
function campos0(tipo, x){
  const v = k => esc(x ? (x[k]??"") : "");
  const provs = [...new Set(CAT[tipo].map(y=>y.prov).filter(Boolean))].sort();
  const dl = `<datalist id="dl-prov">${provs.map(p=>`<option value="${esc(p)}">`).join("")}</datalist>`;
  if(tipo==="perfiles"){
    const acabs = [...new Set(C.ACABADOS.concat(CAT.perfiles.map(y=>y.acabado)).filter(Boolean))];
    return `${dl}<datalist id="dl-acab">${acabs.map(a=>`<option value="${esc(a)}">`).join("")}</datalist>
      <label>Clave<input id="ce-clave" value="${v("clave")}" maxlength="20" required></label>
      <label>Acabado<input id="ce-acabado" list="dl-acab" value="${x?v("acabado"):"Negro"}" maxlength="30"></label>
      <label class="full">Nombre<input id="ce-nombre" value="${v("nombre")}" maxlength="80"></label>
      <label>Proveedor<input id="ce-prov" list="dl-prov" value="${x?v("prov"):"CUPRUM"}" maxlength="40"></label>
      <label>Largo del tramo (m)<input id="ce-tramo" type="number" min="0" step="0.01" value="${x?v("tramo"):"6.10"}"></label>
      <label>Precio por tramo sin IVA<input id="ce-precio" type="number" min="0" step="0.01" value="${x?v("precio"):""}"></label>
      <label>Precio por metro<output id="ce-calc" class="calc-out"></output></label>`;
  }
  if(tipo==="herrajes") return `${dl}
      <label>Clave<input id="ce-clave" value="${v("clave")}" maxlength="30"></label>
      <label>Proveedor<input id="ce-prov" list="dl-prov" value="${v("prov")}" maxlength="40"></label>
      <label class="full">Descripción<input id="ce-d" value="${v("d")}" maxlength="90" required></label>
      <label>Precio por pieza<input id="ce-pu" type="number" min="0" step="0.01" value="${x?v("pu"):""}"></label>
      <label>Precio por metro lineal<input id="ce-ml" type="number" min="0" step="0.01" value="${x?v("ml"):""}"></label>
      <label>Precio por m²<input id="ce-m2" type="number" min="0" step="0.01" value="${x?v("m2"):""}"></label>
      <p class="note full">Llene solo el precio que aplique: pieza (tornillería, carretillas), metro (felpas, empaques) o m² (tela). Sin IVA.</p>
      <label>Se compra por<input id="ce-cu" value="${x&&x.compra?esc(x.compra.u):""}" maxlength="20" placeholder="cartucho, rollo…"></label>
      <label>Rinde (metros por unidad)<input id="ce-cr" type="number" min="0" step="0.1" value="${x&&x.compra?esc(x.compra.rinde):""}"></label>
      <label>Precio por unidad de compra<input id="ce-cp" type="number" min="0" step="0.01" value="${x&&x.compra?esc(x.compra.precio):""}"></label>
      <p class="note full">Para consumibles que se compran por cartucho o rollo (silicón, masking): capture el precio del cartucho o rollo y cuántos metros rinde; el precio por metro se calcula solo.</p>`;
  return `${dl}
      <label class="full">Descripción<input id="ce-d" value="${v("d")}" maxlength="80" required></label>
      <label>Tipo<select id="ce-tipo">${["SENCILLO","DUOVENT","TEMPLADO"].concat(x&&!["SENCILLO","DUOVENT","TEMPLADO"].includes(x.tipo)?[x.tipo]:[]).map(o=>`<option${(x?x.tipo:"SENCILLO")===o?" selected":""}>${esc(o)}</option>`).join("")}</select></label>
      <label>Proveedor<input id="ce-prov" list="dl-prov" value="${v("prov")}" maxlength="40"></label>
      <label>Ancho de lámina (m)<input id="ce-ancho" type="number" min="0" step="0.01" value="${x?v("ancho"):"3.60"}"></label>
      <label>Alto de lámina (m)<input id="ce-alto" type="number" min="0" step="0.01" value="${x?v("alto"):"2.60"}"></label>
      <label>Precio por lámina sin IVA<input id="ce-lamina" type="number" min="0" step="0.01" value="${x?v("lamina"):""}"></label>
      <label>Precio por m²<output id="ce-calc" class="calc-out"></output></label>
      <p class="note full">Si no tiene la medida de la lámina, deje ancho o alto en 0 y escriba el precio por m² en «Precio por lámina».</p>`;
}
const precioDe = (t,x) => t==="perfiles" ? {precio:+x.precio||0} : t==="herrajes" ? {pu:+x.pu||0, ml:+x.ml||0, m2:+x.m2||0} : {lamina:+x.lamina||0, m2:+x.m2||0};
const precioTxt = (t,h) => t==="perfiles" ? mxn(h.precio)+" / tramo" : t==="herrajes" ? [h.pu?mxn(h.pu)+"/pza":"", h.ml?mxn(h.ml)+"/ml":"", h.m2?mxn(h.m2)+"/m²":""].filter(Boolean).join(" · ")||"$0" : (h.lamina?mxn(h.lamina)+" lámina":mxn(h.m2)+"/m²");

function editar(tipo, x){
  const nuevo = !x, lectura = !ADMIN || window.__DATOS.cat.origen!=="nube";
  const us = x ? usos(tipo, x) : [];
  const al = x && !x.inactivo ? C.alertaPrecio(x, tipo) : null;
  const titulo = nuevo ? (tipo==="perfiles"?"Nuevo perfil":tipo==="herrajes"?"Nuevo herraje":"Nuevo vidrio") : (tipo==="perfiles" ? `${x.clave} · ${x.acabado}` : x.d);
  const otros = x && tipo==="perfiles" ? CAT.perfiles.filter(y=>y.clave===x.clave && y!==x) : [];
  const b = UI.modal(`<div class="mb-head"><h2>${esc(titulo)}</h2>${x?chipEstado(x,tipo):""}<button class="btn" type="button" id="ce-cerrar">Cerrar</button></div>
    ${al ? `<p class="cat-aviso">${al==="pend"?"Este precio está <b>por confirmar</b>"+(x.nota?": "+esc(x.nota):"")+".":al==="sin"?"Este artículo <b>no tiene precio</b>.":"Este precio tiene <b>más de 1 año</b> (es del "+fechaTxt(x.f)+"). Conviene pedirlo de nuevo."}</p>` : ""}
    <fieldset class="kv" ${lectura?"disabled":""}>${campos(tipo, x)}
      <label class="full check"><input type="checkbox" id="ce-conf" ${!x||x.est!=="pend"?"checked":""}> Precio confirmado (se marca con la fecha de hoy)</label></fieldset>
    ${otros.length ? `<div class="cat-sub"><b>Otros acabados de esta clave</b><div class="fila-btns">${otros.map(y=>`<button class="btn mini" type="button" data-otro="${esc(y.id)}">${esc(y.acabado)} · ${mxn(y.precio)}</button>`).join("")}</div></div>` : ""}
    ${x ? `<div class="cat-sub"><b>Se usa en</b> ${us.length ? `${us.length} receta(s): <span class="note">${esc(us.slice(0,12).join(", "))}${us.length>12?"…":""}</span>` : tipo==="vidrios" ? "<span class='note'>se elige en cada partida</span>" : "<span class='note'>ninguna receta</span>"}</div>` : ""}
    ${x && ((x.hist||[]).length || x.mot) ? `<div class="cat-sub"><b>Historial de precios</b><ul class="hist">${x.mot?`<li><b>Actual:</b> ${fechaTxt(actDe(x))} · ${esc(precioTxt(tipo,precioDe(tipo,x)))} · ${esc(x.mot)}</li>`:""}${(x.hist||[]).slice().reverse().map(h=>`<li>${fechaTxt(h.f)} · ${esc(precioTxt(tipo,h))}${h.mot?` · ${esc(h.mot)}`:""}${h.por?` <span class="note">(${esc(h.por)})</span>`:""}</li>`).join("")}</ul></div>` : ""}
    ${lectura ? "" : `<div class="fila-btns">
      <button class="btn pri" type="button" id="ce-guardar">${nuevo?"Dar de alta":"Guardar cambios"}</button>
      ${x && al && al!=="sin" ? `<button class="btn" type="button" id="ce-confirmar">Confirmar precio actual</button>` : ""}
      ${x && tipo==="perfiles" ? `<button class="btn" type="button" id="ce-acab">+ Otro acabado</button>` : ""}
      ${x ? `<button class="btn" type="button" id="ce-inact">${x.inactivo?"Reactivar":"Desactivar"}</button>` : ""}
      ${x ? `<button class="btn danger" type="button" id="ce-borrar" ${us.length?`disabled title="Se usa en recetas: desactívelo en lugar de eliminarlo"`:""}>Eliminar</button>` : ""}
    </div>${x&&us.length?`<p class="note">No se puede eliminar porque lo usan recetas. «Desactivar» lo oculta de las listas para agregar extras y vidrios, sin romper las recetas.</p>`:""}`}`);
  const q = id => b.querySelector("#"+id);
  const calc = ()=>{ const o=q("ce-calc"); if(!o) return;
    if(tipo==="perfiles"){ const t=num(q("ce-tramo").value)||0; o.textContent = t ? mxn(num(q("ce-precio").value)/t)+" /ml" : "—"; }
    else { const a=num(q("ce-ancho").value), h=num(q("ce-alto").value), l=num(q("ce-lamina").value); o.textContent = a&&h ? mxn(l/(a*h))+" /m² ("+(a*h).toFixed(2)+" m² por lámina)" : mxn(l)+" /m²"; } };
  calc(); b.addEventListener("input", calc);
  q("ce-cerrar").onclick = UI.cerrarModal;
  b.querySelectorAll("[data-otro]").forEach(o=>o.onclick=()=>editar(tipo, CAT.perfiles.find(y=>String(y.id)===o.dataset.otro)));
  if(lectura) return;
  q("ce-guardar").onclick = ()=>guardarItem(tipo, x, q);
  if(q("ce-confirmar")) q("ce-confirmar").onclick = ()=>cambiar(tipo, x, it=>{ it.est="ok"; it.f=it.act=C.hoyISO(); }, "Precio confirmado");
  if(q("ce-acab")) q("ce-acab").onclick = ()=>{ editar(tipo, null); const m=$("modal-box"); m.querySelector("#ce-clave").value=x.clave; m.querySelector("#ce-nombre").value=x.nombre; m.querySelector("#ce-prov").value=x.prov||""; m.querySelector("#ce-tramo").value=x.tramo; m.querySelector("#ce-acabado").value=""; m.querySelector("#ce-acabado").focus(); };
  if(q("ce-inact")) q("ce-inact").onclick = ()=>cambiar(tipo, x, it=>{ it.inactivo=!it.inactivo; if(!it.inactivo) delete it.inactivo; }, x.inactivo?"Reactivado":"Desactivado");
  if(q("ce-borrar")) q("ce-borrar").onclick = async ()=>{
    if(!(await UI.confirmar(`¿Eliminar ${titulo} del catálogo? No se puede deshacer.`, "Sí, eliminar"))){ editar(tipo, x); return; }
    await guardarLista(tipo, CAT[tipo].filter(y=>y!==x), "Eliminado del catálogo");
  };
}
/* Aplica un cambio a una copia de la lista, la guarda en la nube y solo entonces la usa */
async function cambiar(tipo, x, fn, msg){
  const lista = CAT[tipo].map(y=>y===x ? JSON.parse(JSON.stringify(y)) : y), it = lista[CAT[tipo].indexOf(x)];
  fn(it); await guardarLista(tipo, lista, msg, it);
}
async function guardarLista(tipo, lista, msg, abrir){
  const btns=[...$("modal-box").querySelectorAll("button")]; btns.forEach(x=>x.disabled=true);
  try{ await N.guardarCat(tipo, lista); }
  catch(e){ UI.toast("No se guardó: "+e.message, true); btns.forEach(x=>x.disabled=false); return false; }
  CAT[tipo] = lista; window.__DATOS.cat[tipo] = lista; USO = null;
  C.recargarCatalogo(); UI.toast(msg); pintar();
  if(abrir) editar(tipo, abrir); else UI.cerrarModal();
  return true;
}
async function guardarItem(tipo, x, q){
  const s = id => (q(id) ? q(id).value : "").trim();
  const it = x ? JSON.parse(JSON.stringify(x)) : {hist:[]};
  if(tipo==="perfiles"){
    Object.assign(it, {clave:s("ce-clave"), acabado:s("ce-acabado"), nombre:s("ce-nombre").toUpperCase(), prov:s("ce-prov").toUpperCase(), tramo:num(s("ce-tramo"))||6.1, precio:Math.round(num(s("ce-precio"))*100)/100});
    if(!it.clave){ UI.toast("Escriba la clave del perfil", true); return; }
    if(!it.acabado){ UI.toast("Escriba el acabado", true); return; }
    if(CAT.perfiles.some(y=>y!==x && y.clave===it.clave && y.acabado.toLowerCase()===it.acabado.toLowerCase())){ UI.toast(`Ya existe la clave ${it.clave} en acabado ${it.acabado}`, true); return; }
  } else if(tipo==="herrajes"){
    Object.assign(it, {clave:s("ce-clave"), d:s("ce-d").toUpperCase(), prov:s("ce-prov").toUpperCase(), pu:num(s("ce-pu")), ml:num(s("ce-ml")), m2:num(s("ce-m2"))});
    const cr = num(s("ce-cr")), cp = num(s("ce-cp"));
    if(cr>0 && cp>0){ it.compra = {u:s("ce-cu")||"pieza", rinde:cr, precio:Math.round(cp*100)/100}; it.ml = Math.round(cp/cr*10000)/10000; }
    else delete it.compra;
    if(!it.d){ UI.toast("Escriba la descripción", true); return; }
    if(it.clave && CAT.herrajes.some(y=>y!==x && y.clave && y.clave===it.clave)){ UI.toast(`Ya existe un herraje con la clave ${it.clave}`, true); return; }
  } else {
    Object.assign(it, {d:s("ce-d"), tipo:s("ce-tipo"), prov:s("ce-prov").toUpperCase(), ancho:num(s("ce-ancho")), alto:num(s("ce-alto")), lamina:Math.round(num(s("ce-lamina"))*100)/100});
    it.m2 = it.ancho&&it.alto ? it.lamina/(it.ancho*it.alto) : it.lamina;
    if(!it.d){ UI.toast("Escriba la descripción", true); return; }
  }
  const tv = s("ce-taller"); if(tv) it.taller = tv; else delete it.taller;
  const conf = q("ce-conf").checked;
  const antes = x ? precioDe(tipo, x) : null, ahora = precioDe(tipo, it);
  const cambioPrecio = !x || JSON.stringify(antes)!==JSON.stringify(ahora);
  if(x && cambioPrecio){ it.hist = (it.hist||[]).concat([{...antes, f:x.f, por:x.por||"", ...(x.mot?{mot:x.mot}:{})}]).slice(-20); delete it.mot; }
  if(cambioPrecio || (conf && x && x.est==="pend")){ it.f = it.act = C.hoyISO(); it.por = N.email; }
  it.est = conf ? "ok" : "pend";
  if(conf) delete it.nota;
  let lista;
  if(x){ lista = CAT[tipo].map(y=>y===x?it:y); }
  else {
    const ids = CAT[tipo].map(y=>parseInt(String(y.id).replace(/\D/g,""))||0).filter(n=>n<1e9); // ignora ids viejos tipo fecha
    const n = (ids.length?Math.max(...ids):0)+1; it.id = tipo==="perfiles" ? "p"+n : n;
    lista = CAT[tipo].concat([it]);
  }
  const reg = cambioPrecio ? prepararRegistro(tipo, lista, `${x?"Captura manual":"Alta"} · ${nombreArt(tipo, it)}`, {origen:"manual"}) : {lista, rec:null};
  const it2 = reg.lista.find(y=>y.id===it.id) || it;
  if(await guardarLista(tipo, reg.lista, x ? "Cambios guardados" : "Dado de alta en el catálogo", it2)) await guardarRegistro(reg.rec);
}

/* ---------- Historial de precios ----------
   Cada actualización (factura, cotización, porcentaje o captura manual) queda en precios_historial/{id}
   con lo que cambió (antes → después) y sus comprobantes (foto o PDF). Cada artículo guarda en «upd» el
   registro que le dio su precio actual; desde el detalle de la partida se llega a ese registro. */
const nombreArt = (t,x) => t==="perfiles" ? `${x.clave} · ${x.nombre} · ${x.acabado}` : x.d;
const mismoPrecio = (a,b) => { const ks = new Set([...Object.keys(a||{}), ...Object.keys(b||{})]); return [...ks].every(k=>Math.abs((+(a||{})[k]||0)-(+(b||{})[k]||0)) < 0.00005); };   // las pijas y felpas cuestan centavos: se compara a 4 decimales
let HIST = null;
// Compara la lista nueva contra la actual, marca los artículos que cambian con el id del registro y arma el registro
function prepararRegistro(tipo, lista, txt, meta){
  const id = "h"+Date.now(), prev = new Map(CAT[tipo].map(x=>[String(x.id), x])), items = [];
  const nueva = lista.map(x=>{
    const a = prev.get(String(x.id)), pa = a ? precioDe(tipo, a) : null, pn = precioDe(tipo, x);
    // Sin cambio de precio ni de documento: no se registra. Una factura que confirma el mismo precio sí queda en el historial.
    if(a && mismoPrecio(pa, pn) && a.mot===x.mot && a.f===x.f) return x;
    items.push({id:String(x.id), d:nombreArt(tipo, x), antes:pa, nuevo:pn, ...(a && a.upd ? {upd0:a.upd} : {})});
    return {...x, upd:id, act:C.hoyISO()};
  });
  return {lista:nueva, rec:items.length ? {id, f:new Date().toISOString(), tipo, txt, origen:"otro", ...(meta||{}), por:N.email, items, comp:[]} : null};
}
async function guardarRegistro(rec){
  if(!rec) return;
  try{ await N.histGuardar(rec.id, rec); if(HIST) HIST.unshift(rec); }
  catch(e){ UI.toast("Se guardaron los precios, pero no el historial: "+e.message, true); }
}
/* Guarda una lista nueva del catálogo y deja el registro en el historial (con lo que había antes, para poder deshacer) */
async function aplicarMasivo(tipo, lista, txt, meta){
  const {lista:nueva, rec} = prepararRegistro(tipo, lista, txt, meta||{origen:"masivo"});
  const ok = await guardarLista(tipo, nueva, txt);
  if(!ok) return false;
  await guardarRegistro(rec); window.CATALOGOS.ultimo = rec;
  pintar(); return true;
}
async function cargarHist(forzar){
  if(HIST && !forzar) return HIST;
  HIST = (await N.histListar()).sort((a,b)=>String(b.f).localeCompare(String(a.f)));
  return HIST;
}
const ORIGEN_TXT = {documento:"Documento", porcentaje:"Porcentaje", manual:"Captura manual", masivo:"Actualización masiva", deshacer:"Deshacer", otro:"Actualización"};
const fechaHora = f => { const d = new Date(f); return isFinite(d) ? d.toLocaleString("es-MX",{dateStyle:"medium", timeStyle:"short"}) : "—"; };
const sinAc = s => String(s||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
// Pantalla de historial. filtro: {id} abre ese registro; {q} prellena la búsqueda
async function historial(filtro){
  filtro = filtro||{};
  const b = UI.modal(`<div class="mb-head"><h2>Historial de precios</h2><button class="btn" type="button" id="hi-cerrar">Cerrar</button></div><div class="mb-cuerpo" id="hi-cuerpo"><p class="note">Cargando…</p></div>`, true);
  b.querySelector("#hi-cerrar").onclick = UI.cerrarModal;
  try{ await cargarHist(true); }catch(e){ b.querySelector("#hi-cuerpo").innerHTML = `<p class="cat-aviso">No se pudo leer el historial: ${esc(e.message)}</p>`; return; }
  if(filtro.id && HIST.some(r=>r.id===filtro.id)) return verRegistro(b, HIST.find(r=>r.id===filtro.id), filtro.q||"");
  listaHist(b, filtro.q||"");
}
function listaHist(b, q){
  const cu = b.querySelector("#hi-cuerpo");
  const pinta = ()=>{
    const w = sinAc(q).split(/\s+/).filter(Boolean);
    const l = HIST.filter(r=>{ const t = sinAc([r.txt, r.folio, r.prov, r.doc, TIPOS[r.tipo], fechaHora(r.f), (r.items||[]).map(i=>i.d).join(" ")].join(" ")); return w.every(x=>t.includes(x)); });
    cu.querySelector("#hi-lista").innerHTML = l.length ? l.map(r=>`<button type="button" class="hi-fila${r.deshecho?" deshecho":""}" data-hi="${esc(r.id)}">
        <span class="hi-f">${esc(fechaHora(r.f))}</span>
        <span class="hi-t"><b>${esc(r.txt||"")}</b><small>${esc(TIPOS[r.tipo]||r.tipo)} · ${esc(ORIGEN_TXT[r.origen]||"")}${r.prov?" · "+esc(r.prov):""} · ${(r.items||[]).length} precio(s)</small></span>
        <span class="hi-m">${(r.comp||[]).length?`<span class="tg ok">📎 ${(r.comp||[]).length}</span>`:r.origen==="documento"?`<span class="tg est">sin comprobante</span>`:""}${r.deshecho?` <span class="tg bad">deshecho</span>`:""}</span></button>`).join("")
      : `<p class="note" style="padding:10px">${HIST.length?"Ninguna actualización coincide con la búsqueda.":"Todavía no hay actualizaciones registradas. Se registran a partir de ahora."}</p>`;
  };
  cu.innerHTML = `<p class="note">Cada actualización de precios con su fecha, el documento del que salieron y lo que cambió. Busque por folio de factura o cotización, proveedor o artículo.</p>
    <input id="hi-q" type="search" placeholder="Folio, proveedor o artículo" value="${esc(q)}">
    <div id="hi-lista" class="hi-lista"></div>`;
  pinta();
  const inp = cu.querySelector("#hi-q"); inp.oninput = ()=>{ q = inp.value; pinta(); }; if(!q) inp.focus();
  cu.querySelector("#hi-lista").onclick = e=>{ const f = e.target.closest("[data-hi]"); if(f) verRegistro(b, HIST.find(r=>r.id===f.dataset.hi), q); };
}
function verRegistro(b, r, q){
  const cu = b.querySelector("#hi-cuerpo"), t = r.tipo, actual = new Map(CAT[t].map(x=>[String(x.id), x]));
  const vr = (a,n) => { const pa = a && (t==="perfiles"?a.precio:t==="vidrios"?(+a.lamina||+a.m2):(+a.pu||+a.ml||+a.m2)), pn = t==="perfiles"?n.precio:t==="vidrios"?(+n.lamina||+n.m2):(+n.pu||+n.ml||+n.m2); return pa ? `${pn>=pa?"+":""}${((pn/pa-1)*100).toFixed(1)}%` : "alta"; };
  const filas = (r.items||[]).map(i=>{ const x = actual.get(String(i.id)), sigue = x && mismoPrecio(precioDe(t,x), i.nuevo);
    return `<tr><td>${esc(i.d)}</td><td class="r">${i.antes?esc(precioTxt(t,i.antes)):"—"}</td><td class="r"><b>${esc(precioTxt(t,i.nuevo))}</b></td><td class="r">${vr(i.antes,i.nuevo)}</td><td>${!x?'<span class="tg bad">ya no existe</span>':sigue?'<span class="tg ok">vigente</span>':'<span class="tg est">cambió después</span>'}</td></tr>`; }).join("");
  cu.innerHTML = `<div class="fila-btns"><button class="btn" type="button" id="hi-volver">← Todas las actualizaciones</button></div>
    <h3 class="hi-tit">${esc(r.txt||"")}</h3>
    <p class="note">${esc(fechaHora(r.f))} · ${esc(TIPOS[t]||t)} · ${esc(ORIGEN_TXT[r.origen]||"")}${r.doc?` · ${esc(r.doc)} ${esc(r.folio||"")}`:""}${r.prov?` · ${esc(r.prov)}`:""}${r.fechaDoc?` · fecha del documento ${esc(fechaTxt(r.fechaDoc))}`:""} · ${esc(r.por||"")}</p>
    ${r.deshecho?`<p class="cat-aviso">Deshecho el ${esc(fechaHora(r.deshecho.f))}: ${r.deshecho.n} precio(s) regresaron a su valor anterior${r.deshecho.saltados?`; ${r.deshecho.saltados} no se tocaron porque cambiaron después`:""}.</p>`:""}
    <div class="cat-sub"><b>Factura o cotización</b>
      <div class="hi-comp" id="hi-comp">${(r.comp||[]).map((c,k)=>`<span class="hi-c"><button class="btn mini" type="button" data-ver="${k}">${c.mime==="application/pdf"?"📄":"🖼️"} ${esc(c.nombre)}</button><button class="btn mini danger" type="button" data-quitar="${k}" title="Quitar este archivo">×</button></span>`).join("") || `<span class="note">Sin archivo adjunto.</span>`}</div>
      <div class="fila-btns"><label class="btn" for="hi-file">Adjuntar foto o PDF</label><input id="hi-file" type="file" accept="image/*,application/pdf" multiple hidden></div>
      <div id="hi-visor" class="hi-visor"></div></div>
    <div class="cat-tabla" style="flex:none;max-height:46vh"><table><thead><tr><th>Artículo</th><th class="r">Antes</th><th class="r">Después</th><th class="r">Variación</th><th>Hoy</th></tr></thead><tbody>${filas}</tbody></table></div>
    ${!r.deshecho && r.origen!=="deshacer" ? `<div class="fila-btns"><button class="btn danger" type="button" id="hi-deshacer">Deshacer esta actualización</button></div>
      <p class="note">Al deshacer, cada precio regresa a su valor anterior solo si no ha cambiado después; las altas de artículos nuevos no se borran.</p>` : ""}`;
  cu.querySelector("#hi-volver").onclick = ()=>listaHist(b, q);
  cu.querySelector("#hi-file").onchange = async e=>{ const fs=[...e.target.files]; e.target.value=""; if(fs.length) await adjuntar(b, r, fs, q); };
  cu.querySelectorAll("[data-ver]").forEach(x=>x.onclick = ()=>verComprobante(cu.querySelector("#hi-visor"), r.comp[+x.dataset.ver]));
  cu.querySelectorAll("[data-quitar]").forEach(x=>x.onclick = ()=>quitarComp(b, r, +x.dataset.quitar, q));
  if(cu.querySelector("#hi-deshacer")) cu.querySelector("#hi-deshacer").onclick = ()=>deshacerRegistro(b, r, q);
  if((r.comp||[]).length) verComprobante(cu.querySelector("#hi-visor"), r.comp[0]);
}
/* Comprobantes: las fotos se reducen (JPEG ≤ 2000 px, < 850 KB); los PDF se guardan tal cual, en pedazos */
const PARTE = 850000;
function leerURL(f){ return new Promise((ok,mal)=>{ const fr = new FileReader(); fr.onload = ()=>ok(fr.result); fr.onerror = ()=>mal(fr.error); fr.readAsDataURL(f); }); }
async function fotoReducida(f){
  const img = await new Promise((ok,mal)=>{ const i = new Image(); i.onload = ()=>ok(i); i.onerror = ()=>mal(new Error("no se pudo leer la imagen")); leerURL(f).then(u=>i.src=u, mal); });
  let lado = 2000, q = .78, url = "";
  for(let k=0;k<8;k++){
    const s = Math.min(1, lado/Math.max(img.width, img.height)), c = document.createElement("canvas");
    c.width = Math.round(img.width*s); c.height = Math.round(img.height*s);
    const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0,0,c.width,c.height); g.drawImage(img,0,0,c.width,c.height);
    url = c.toDataURL("image/jpeg", q); if(url.length < PARTE) return url;
    if(q > .55) q -= .08; else lado = Math.round(lado*.8);
  }
  return url;
}
async function adjuntar(b, r, files, q){
  const cu = b.querySelector("#hi-cuerpo"), aviso = m => { const v = cu.querySelector("#hi-visor"); if(v) v.innerHTML = `<p class="note">${esc(m)}</p>`; };
  const nuevos = [];
  try{
    for(const f of files){
      const pdf = f.type==="application/pdf" || /\.pdf$/i.test(f.name);
      if(!pdf && !/^image\//.test(f.type)){ UI.toast(`«${f.name}» no es imagen ni PDF`, true); continue; }
      if(pdf && f.size > 12e6){ UI.toast(`«${f.name}» pesa más de 12 MB`, true); continue; }
      aviso(`Subiendo ${f.name}…`);
      const url = pdf ? await leerURL(f) : await fotoReducida(f), cid = r.id+"_"+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
      const partes = Math.ceil(url.length/PARTE);
      for(let i=0;i<partes;i++) await N.compGuardar(`${cid}_${i}`, {hid:r.id, i, data:url.slice(i*PARTE, (i+1)*PARTE)});
      nuevos.push({id:cid, nombre:f.name, mime:pdf?"application/pdf":"image/jpeg", partes, kb:Math.round(url.length*.75/1024), f:new Date().toISOString()});
    }
    if(!nuevos.length){ aviso(""); return; }
    r.comp = (r.comp||[]).concat(nuevos);
    await N.histGuardar(r.id, {comp:r.comp});
    UI.toast(nuevos.length>1 ? `${nuevos.length} archivos adjuntados` : "Archivo adjuntado");
  }catch(e){ UI.toast("No se pudo adjuntar: "+e.message, true); }
  verRegistro(b, r, q);
}
const urlCache = new Map();
async function urlComprobante(c){
  if(urlCache.has(c.id)) return urlCache.get(c.id);
  const ps = await Promise.all(Array.from({length:c.partes}, (_,i)=>N.compLeer(`${c.id}_${i}`)));
  if(ps.some(p=>!p)) throw new Error("faltan partes del archivo");
  let url = ps.map(p=>p.data).join("");
  if(c.mime==="application/pdf"){ const bin = atob(url.split(",")[1]), a = new Uint8Array(bin.length); for(let i=0;i<bin.length;i++) a[i]=bin.charCodeAt(i); url = URL.createObjectURL(new Blob([a], {type:"application/pdf"})); }
  urlCache.set(c.id, url); return url;
}
async function verComprobante(v, c){
  if(!v || !c) return; v.innerHTML = `<p class="note">Abriendo ${esc(c.nombre)}…</p>`;
  try{ const url = await urlComprobante(c);
    v.innerHTML = (c.mime==="application/pdf" ? `<iframe src="${url}" title="${esc(c.nombre)}"></iframe>` : `<img src="${url}" alt="${esc(c.nombre)}">`)
      + `<p class="note"><a href="${url}" target="_blank" rel="noopener" download="${esc(c.nombre.replace(/\.[a-z]+$/i,"")+(c.mime==="application/pdf"?".pdf":".jpg"))}">Abrir o descargar</a> · ${c.kb} KB</p>`; }
  catch(e){ v.innerHTML = `<p class="cat-aviso">No se pudo abrir: ${esc(e.message)}</p>`; }
}
async function quitarComp(b, r, k, q){
  const c = r.comp[k];
  if(!(await UI.confirmar(`¿Quitar «${c.nombre}» de esta actualización? El archivo se borra y no se puede recuperar.`, "Sí, quitar"))){ historial({id:r.id, q}); return; }
  try{ for(let i=0;i<c.partes;i++) await N.compBorrar(`${c.id}_${i}`); r.comp = r.comp.filter((_,j)=>j!==k); await N.histGuardar(r.id, {comp:r.comp}); UI.toast("Archivo quitado"); }
  catch(e){ UI.toast("No se pudo quitar: "+e.message, true); }
  historial({id:r.id, q});
}
// Deshacer un registro: solo regresan los precios que siguen con el valor de esa actualización
async function deshacerRegistro(b, r, q){
  const t = r.tipo, porId = new Map((r.items||[]).filter(i=>i.antes && !mismoPrecio(i.antes, i.nuevo)).map(i=>[String(i.id), i]));
  const vuelven = CAT[t].filter(x=>{ const i = porId.get(String(x.id)); return i && mismoPrecio(precioDe(t,x), i.nuevo); });
  const saltados = porId.size - vuelven.length, altas = (r.items||[]).filter(i=>!i.antes).length;
  if(!vuelven.length){ UI.toast("Ningún precio sigue con el valor de esa actualización; no hay nada que deshacer", true); return; }
  if(!(await UI.confirmar(`¿Deshacer «${r.txt}»? ${vuelven.length} precio(s) regresan a su valor anterior.${saltados?` ${saltados} no se tocan porque cambiaron después.`:""}${altas?` Las ${altas} alta(s) no se borran.`:""}`, "Sí, deshacer"))){ historial({id:r.id, q}); return; }
  const hoy = C.hoyISO(), mot = "Deshecho: "+r.txt;
  const lista = CAT[t].map(x=>{
    if(!vuelven.includes(x)) return x;
    const i = porId.get(String(x.id)), it = JSON.parse(JSON.stringify(x));
    it.hist = (it.hist||[]).concat([{...precioDe(t,x), f:x.f, por:x.por||"", ...(x.mot?{mot:x.mot}:{})}]).slice(-20);
    Object.assign(it, i.antes, {f:hoy, act:hoy, por:N.email, mot}); if(i.upd0) it.upd = i.upd0; else delete it.upd;
    return it;
  });
  try{ await N.guardarCat(t, lista); }catch(e){ UI.toast("No se deshizo: "+e.message, true); return; }
  CAT[t] = lista; window.__DATOS.cat[t] = lista; USO = null; C.recargarCatalogo(); pintar();
  r.deshecho = {f:new Date().toISOString(), por:N.email, n:vuelven.length, saltados};
  try{ await N.histGuardar(r.id, {deshecho:r.deshecho}); }catch(e){ UI.toast("Se deshizo, pero no se marcó en el historial: "+e.message, true); }
  UI.toast(`${vuelven.length} precio(s) regresaron a su valor anterior`);
  historial({id:r.id, q});
}

/* ---------- Actualización por porcentaje (perfiles y vidrios) ---------- */
const redondear = (v, modo) => modo==="peso" ? Math.round(v) : Math.round(v*100)/100;
const precioBase = (t,x) => t==="perfiles" ? +x.precio||0 : (+x.lamina>0 ? +x.lamina : +x.m2||0);
function conPct(t, x, pct, modo, mot){
  const it = JSON.parse(JSON.stringify(x)), antes = precioDe(t, x), f = 1+pct/100;
  if(t==="perfiles") it.precio = redondear(x.precio*f, modo);
  else if(+x.lamina>0){ it.lamina = redondear(x.lamina*f, modo); it.m2 = it.ancho&&it.alto ? it.lamina/(it.ancho*it.alto) : it.lamina; }
  else it.m2 = redondear(x.m2*f, modo);
  it.hist = (it.hist||[]).concat([{...antes, f:x.f, por:x.por||"", ...(x.mot?{mot:x.mot}:{})}]).slice(-20);
  it.f = C.hoyISO(); it.por = N.email; it.mot = mot; // el estado (confirmado / por confirmar) no cambia
  return it;
}
function porcentaje(){
  const t = st.tipo, todos = filtrados().filter(x=>!x.inactivo), base = todos.filter(x=>precioBase(t,x)>0);
  const sinPrecio = todos.length - base.length;
  const filtro = [st.prov&&("proveedor "+st.prov), st.acab&&("acabado "+st.acab), st.q&&("búsqueda «"+st.q+"»"), st.estado&&st.estado!=="todos"&&("estado: "+st.estado)].filter(Boolean).join(", ");
  const nombre = x => t==="perfiles" ? `${x.clave} · ${x.nombre} · ${x.acabado}` : x.d;
  const b = UI.modal(`<div class="mb-head"><h2>Actualizar ${TIPOS[t].toLowerCase()} por porcentaje</h2><button class="btn" type="button" id="pc-cerrar">Cerrar</button></div><div class="mb-cuerpo">
    <p class="note">Se aplica a los <b>${base.length}</b> ${TIPOS[t].toLowerCase()} que se ven con los filtros actuales${filtro?` (${esc(filtro)})`:" (todos los activos)"}.${sinPrecio?` ${sinPrecio} sin precio no se tocan.`:""} Para limitarlo, cierre esta ventana y use los filtros de proveedor${t==="perfiles"?", acabado":""} o el buscador.</p>
    <div class="kv">
      <label>Porcentaje (use − para bajar)<input id="pc-pct" type="number" step="0.1" inputmode="decimal" placeholder="8"></label>
      <label>Redondeo<select id="pc-red"><option value="cent">A centavos</option><option value="peso">A peso cerrado</option></select></label>
      <label class="full">Motivo (queda en el historial)<input id="pc-mot" type="text" placeholder="Aumento Cuprum enero"></label>
    </div>
    <p class="note">${t==="perfiles"?"Cambia el precio por tramo sin IVA.":"Cambia el precio de la lámina (y con él el m²); los vidrios sin lámina cambian su precio por m²."} Los precios «por confirmar» siguen por confirmar. Los proyectos guardados no cambian hasta que usted les dé «Actualizar precios».</p>
    <div id="pc-prev"></div>
    <div class="fila-btns"><button class="btn pri" type="button" id="pc-ok" disabled>Aplicar</button></div></div>`, true);
  const q = id => b.querySelector("#"+id);
  const leer = ()=>({pct:parseFloat(q("pc-pct").value), modo:q("pc-red").value, mot:q("pc-mot").value.trim()});
  const prev = ()=>{
    const {pct, modo} = leer();
    if(!isFinite(pct) || !pct || pct<=-100){ q("pc-prev").innerHTML = `<p class="note">Escriba un porcentaje para ver cómo quedan los precios.</p>`; q("pc-ok").disabled = true; return; }
    const nuevos = base.map(x=>[x, conPct(t, x, pct, modo, "")]);
    const sa = nuevos.reduce((a,[x])=>a+precioBase(t,x),0), sd = nuevos.reduce((a,[,y])=>a+precioBase(t,y),0);
    q("pc-prev").innerHTML = `${Math.abs(pct)>30?`<p class="cat-aviso">Es un cambio de <b>${pct>0?"+":""}${pct}%</b>. Revise que sea correcto antes de aplicar.</p>`:""}
      <p class="note">${nuevos.length} artículos · suma de precios ${mxn(sa)} → <b>${mxn(sd)}</b></p>
      <div class="cat-tabla" style="flex:none;max-height:42vh"><table><thead><tr><th>${t==="perfiles"?"Perfil":"Vidrio"}</th><th class="r">Antes</th><th class="r">Después</th><th>Estado</th></tr></thead><tbody>
      ${nuevos.slice(0,300).map(([x,y])=>`<tr><td>${esc(nombre(x))}</td><td class="r">${mxn(precioBase(t,x))}</td><td class="r"><b>${mxn(precioBase(t,y))}</b></td><td>${chipEstado(x,t)}</td></tr>`).join("")}</tbody></table>
      ${nuevos.length>300?`<p class="note" style="padding:6px">…y ${nuevos.length-300} más.</p>`:""}</div>`;
    q("pc-ok").disabled = !nuevos.length; q("pc-ok").textContent = `Aplicar ${pct>0?"+":""}${pct}% a ${nuevos.length} artículos`;
  };
  prev(); b.addEventListener("input", prev); b.addEventListener("change", prev);
  q("pc-cerrar").onclick = UI.cerrarModal;
  q("pc-ok").onclick = async ()=>{
    const {pct, modo, mot} = leer(), s = `${pct>0?"+":""}${pct}%`;
    const m = new Map(base.map(x=>[x, conPct(t, x, pct, modo, "Masivo "+s+(mot?" · "+mot:""))]));
    await aplicarMasivo(t, CAT[t].map(x=>m.get(x)||x), `${s} a ${base.length} ${TIPOS[t].toLowerCase()}${mot?" · "+mot:""}`, {origen:"porcentaje"});
  };
}

/* ---------- Equivalencias aprendidas de facturas (se llenan desde el chat) ---------- */
function verAlias(){
  const A = window.__DATOS.alias||{}, H = new Map(CAT.herrajes.map(h=>[String(h.id),h]));
  const filas = Object.entries(A).flatMap(([prov,m])=>Object.entries(m).map(([k,v])=>({prov,k,...v})));
  const conv = r => r.factor && r.factor!==1 ? `1 ${esc(r.uf||"unidad")} = ${r.factor} ${r.campo==="ml"?"m":r.campo==="m2"?"m²":"pzas"}` : "—";
  const b = UI.modal(`<div class="mb-head"><h2>Equivalencias de facturas</h2><button class="btn" type="button" id="al-cerrar">Cerrar</button></div><div class="mb-cuerpo">
    <p class="note">Cómo aparece cada artículo en las facturas de cada proveedor y a qué herraje de su catálogo corresponde. Se aprenden al actualizar precios con facturas.</p>
    <div class="cat-tabla" style="flex:none;max-height:60vh"><table><thead><tr><th>Proveedor</th><th>En la factura</th><th>Herraje del catálogo</th><th class="r">Conversión</th><th></th></tr></thead><tbody>
    ${filas.map((r,i)=>`<tr><td>${esc(r.prov)}</td><td>${esc(r.txt||r.k)}</td><td>${esc((r.tipo==="vidrios" ? CAT.vidrios.find(v=>String(v.id)===String(r.id)) : H.get(String(r.id)))?.d||"(ya no existe: "+r.id+")")}</td><td class="r">${conv(r)}</td><td><button class="btn mini danger" type="button" data-al="${i}">Quitar</button></td></tr>`).join("")}</tbody></table></div></div>`, true);
  b.querySelector("#al-cerrar").onclick = UI.cerrarModal;
  b.querySelectorAll("[data-al]").forEach(x=>x.onclick = async ()=>{
    const r = filas[+x.dataset.al], nuevo = JSON.parse(JSON.stringify(A)); delete nuevo[r.prov][r.k]; if(!Object.keys(nuevo[r.prov]).length) delete nuevo[r.prov];
    try{ await N.guardarCat("alias_facturas", nuevo); window.__DATOS.alias = nuevo; UI.toast("Equivalencia quitada"); verAlias(); }catch(e){ UI.toast("No se guardó: "+e.message, true); }
  });
}

if(ADMIN){ pintarBadge(); cargarTalleres(); document.querySelectorAll(".solo-admin").forEach(x=>x.hidden=false); }
window.CATALOGOS = {vista, pintar, aplicarMasivo, precioDe, fechaTxt, historial, prepararRegistro, guardarRegistro, cargarHist};

})();
