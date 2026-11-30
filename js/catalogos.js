(function(){
/* =====================================================================
   Pantallas: Cotizar · Catálogos (perfiles, herrajes, vidrios)
   El administrador consulta, edita, da de alta, desactiva y elimina. Cada cambio se guarda
   en la nube (catalogo/{tipo}) y el cotizador se recalcula con el precio nuevo.
   Alertas: por confirmar · sin precio · más de 90 días sin revisar.
   ===================================================================== */
const C = window.COT, UI = window.UI, N = window.NUBE, $ = id => document.getElementById(id), esc = C.esc, mxn = C.mxn;
const CAT = window.__DATOS.cat;
const ADMIN = !!(N && N.admin);
const TIPOS = {perfiles:"Perfiles", herrajes:"Herrajes", vidrios:"Vidrios"};
const ALERTA = {pend:["Por confirmar","bad"], sin:["Sin precio","bad"], viejo:["Más de "+C.DIAS_VIGENCIA+" días","est"]};
const st = {tipo:"perfiles", q:"", estado:"", prov:"", acab:"", orden:null, desc:false};
const fechaTxt = f => { const d=Date.parse(f||""); return isFinite(d) ? new Date(d+6e4*new Date().getTimezoneOffset()).toLocaleDateString("es-MX",{day:"numeric",month:"short",year:"numeric"}) : "—"; };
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
  const n = Object.keys(TIPOS).reduce((a,t)=>{ const c=conteo(t); return a+c.pend+c.sin; },0);
  const b=$("nav-badge"); b.textContent=n; b.hidden=!n; b.title=n+" precio(s) por confirmar o sin precio";
}

/* ---------- Navegación entre pantallas ---------- */
function vista(v){
  document.body.dataset.vista = v;
  document.querySelectorAll("[data-vista]").forEach(b=>b.setAttribute("aria-pressed", String(b.dataset.vista===v)));
  $("v-cat").hidden = v!=="catalogos"; $("v-rec").hidden = v!=="recetas"; document.querySelector(".cols").hidden = v!=="cotizar";
  if(v==="catalogos") pintar();
  if(v==="recetas") $("v-rec").innerHTML = `<div class="cat-wrap"><div class="cat-empty"><h2>Recetas</h2><p>En preparación: aquí podrá consultar cada línea, producto y configuración con sus perfiles, herrajes, descuentos y mosquitero.</p></div></div>`;
  if(v==="cotizar") C.render();
}

$("nav").addEventListener("click", e=>{ const b=e.target.closest("[data-vista]"); if(b) vista(b.dataset.vista); });

/* ---------- Tabla del catálogo ---------- */
const COLS = {
  perfiles: [["clave","Clave"],["nombre","Nombre"],["acabado","Acabado"],["prov","Proveedor"],["tramo","Tramo","r"],["precio","Precio tramo","r"],["pml","$/ml","r"],["f","Actualizado"],["estado","Estado"]],
  herrajes: [["clave","Clave"],["d","Descripción"],["prov","Proveedor"],["pu","$/pza","r"],["ml","$/ml","r"],["m2","$/m²","r"],["f","Actualizado"],["estado","Estado"]],
  vidrios:  [["d","Descripción"],["tipo","Tipo"],["prov","Proveedor"],["lam","Lámina","r"],["lamina","Precio lámina","r"],["m2","$/m²","r"],["f","Actualizado"],["estado","Estado"]]
};
const valor = (x,k,tipo) => k==="pml" ? (+x.precio||0)/(+x.tramo||6.1) : k==="estado" ? (x.inactivo?"z":(C.alertaPrecio(x,tipo)||"y")) : k==="lam" ? (x.ancho*x.alto||0) : x[k];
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
  if(t==="perfiles") return `<tr class="crow${d}" data-id="${esc(x.id)}"><td class="cl">${esc(x.clave)}</td><td>${esc(x.nombre)}</td><td>${esc(x.acabado)}</td><td>${esc(x.prov||"")}</td><td class="r">${(+x.tramo||0).toFixed(2)} m</td><td class="r">${p(+x.precio)}</td><td class="r">${p((+x.precio||0)/(+x.tramo||6.1))}</td><td>${fechaTxt(x.f)}</td><td>${chipEstado(x,t)}</td></tr>`;
  if(t==="herrajes") return `<tr class="crow${d}" data-id="${esc(x.id)}"><td class="cl">${esc(x.clave||"")}</td><td>${esc(x.d)}</td><td>${esc(x.prov||"")}</td><td class="r">${p(x.pu)}</td><td class="r">${p(x.ml)}</td><td class="r">${p(x.m2)}</td><td>${fechaTxt(x.f)}</td><td>${chipEstado(x,t)}</td></tr>`;
  return `<tr class="crow${d}" data-id="${esc(x.id)}"><td>${esc(x.d)}</td><td>${esc(x.tipo)}</td><td>${esc(x.prov||"")}</td><td class="r">${x.ancho&&x.alto?`${(+x.ancho).toFixed(2)} × ${(+x.alto).toFixed(2)}`:"—"}</td><td class="r">${p(x.lamina)}</td><td class="r">${p(x.m2)}</td><td>${fechaTxt(x.f)}</td><td>${chipEstado(x,t)}</td></tr>`;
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
      <div class="cat-tabs" role="tablist">${Object.entries(TIPOS).map(([k,n])=>`<button class="chip" role="tab" type="button" data-tab="${k}" aria-pressed="${k===t}">${n} <small>${cs[k].total}</small>${cs[k].pend+cs[k].sin?`<span class="nbadge">${cs[k].pend+cs[k].sin}</span>`:""}</button>`).join("")}</div>
      ${ADMIN && window.__DATOS.cat.origen==="nube" ? `<button class="btn pri" type="button" data-cat="nuevo">+ ${t==="perfiles"?"Nuevo perfil":t==="herrajes"?"Nuevo herraje":"Nuevo vidrio"}</button>` : ""}
    </div>
    ${banner}
    <div class="cat-resumen">
      <button type="button" class="res bad${st.estado==="pend"?" on":""}" data-est="pend"><b>${c.pend}</b> por confirmar</button>
      <button type="button" class="res bad${st.estado==="sin"?" on":""}" data-est="sin"><b>${c.sin}</b> sin precio</button>
      <button type="button" class="res est${st.estado==="viejo"?" on":""}" data-est="viejo"><b>${c.viejo}</b> con más de ${C.DIAS_VIGENCIA} días</button>
      <button type="button" class="res ok${st.estado==="ok"?" on":""}" data-est="ok"><b>${c.total-c.pend-c.sin-c.viejo-c.inactivo}</b> confirmados</button>
      ${c.inactivo?`<button type="button" class="res${st.estado==="inactivo"?" on":""}" data-est="inactivo"><b>${c.inactivo}</b> inactivos</button>`:""}
    </div>
    <div class="cat-filtros">
      <input id="cf-q" type="search" placeholder="Buscar por clave, nombre o proveedor" value="${esc(st.q)}">
      <select id="cf-est" aria-label="Estado del precio"><option value="">Activos</option><option value="alerta">Con alerta</option><option value="pend">Por confirmar</option><option value="sin">Sin precio</option><option value="viejo">Más de ${C.DIAS_VIGENCIA} días</option><option value="ok">Confirmados</option><option value="inactivo">Inactivos</option><option value="todos">Todos</option></select>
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
function campos(tipo, x){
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
      <p class="note full">Llene solo el precio que aplique: pieza (tornillería, carretillas), metro (felpas, empaques) o m² (tela). Sin IVA.</p>`;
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
    ${al ? `<p class="cat-aviso">${al==="pend"?"Este precio está <b>por confirmar</b>"+(x.nota?": "+esc(x.nota):"")+".":al==="sin"?"Este artículo <b>no tiene precio</b>.":"Este precio no se ha revisado en más de "+C.DIAS_VIGENCIA+" días (último cambio: "+fechaTxt(x.f)+")."}</p>` : ""}
    <fieldset class="kv" ${lectura?"disabled":""}>${campos(tipo, x)}
      <label class="full check"><input type="checkbox" id="ce-conf" ${!x||x.est!=="pend"?"checked":""}> Precio confirmado (se marca con la fecha de hoy)</label></fieldset>
    ${otros.length ? `<div class="cat-sub"><b>Otros acabados de esta clave</b><div class="fila-btns">${otros.map(y=>`<button class="btn mini" type="button" data-otro="${esc(y.id)}">${esc(y.acabado)} · ${mxn(y.precio)}</button>`).join("")}</div></div>` : ""}
    ${x ? `<div class="cat-sub"><b>Se usa en</b> ${us.length ? `${us.length} receta(s): <span class="note">${esc(us.slice(0,12).join(", "))}${us.length>12?"…":""}</span>` : tipo==="vidrios" ? "<span class='note'>se elige en cada partida</span>" : "<span class='note'>ninguna receta</span>"}</div>` : ""}
    ${x && (x.hist||[]).length ? `<div class="cat-sub"><b>Historial de precios</b><ul class="hist">${x.hist.slice().reverse().map(h=>`<li>${fechaTxt(h.f)} · ${esc(precioTxt(tipo,h))}${h.por?` <span class="note">(${esc(h.por)})</span>`:""}</li>`).join("")}</ul></div>` : ""}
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
  if(q("ce-confirmar")) q("ce-confirmar").onclick = ()=>cambiar(tipo, x, it=>{ it.est="ok"; it.f=C.hoyISO(); }, "Precio confirmado");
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
    if(!it.d){ UI.toast("Escriba la descripción", true); return; }
    if(it.clave && CAT.herrajes.some(y=>y!==x && y.clave && y.clave===it.clave)){ UI.toast(`Ya existe un herraje con la clave ${it.clave}`, true); return; }
  } else {
    Object.assign(it, {d:s("ce-d"), tipo:s("ce-tipo"), prov:s("ce-prov").toUpperCase(), ancho:num(s("ce-ancho")), alto:num(s("ce-alto")), lamina:Math.round(num(s("ce-lamina"))*100)/100});
    it.m2 = it.ancho&&it.alto ? it.lamina/(it.ancho*it.alto) : it.lamina;
    if(!it.d){ UI.toast("Escriba la descripción", true); return; }
  }
  const conf = q("ce-conf").checked;
  const antes = x ? precioDe(tipo, x) : null, ahora = precioDe(tipo, it);
  const cambioPrecio = !x || JSON.stringify(antes)!==JSON.stringify(ahora);
  if(x && cambioPrecio){ it.hist = (it.hist||[]).concat([{...antes, f:x.f, por:x.por||""}]).slice(-20); }
  if(cambioPrecio || (conf && x && x.est==="pend")){ it.f = C.hoyISO(); it.por = N.email; }
  it.est = conf ? "ok" : "pend";
  if(conf) delete it.nota;
  let lista;
  if(x){ lista = CAT[tipo].map(y=>y===x?it:y); }
  else {
    const ids = CAT[tipo].map(y=>parseInt(String(y.id).replace(/\D/g,""))||0).filter(n=>n<1e9); // ignora ids viejos tipo fecha
    const n = (ids.length?Math.max(...ids):0)+1; it.id = tipo==="perfiles" ? "p"+n : n;
    lista = CAT[tipo].concat([it]);
  }
  await guardarLista(tipo, lista, x ? "Cambios guardados" : "Dado de alta en el catálogo", it);
}

pintarBadge();
window.CATALOGOS = {vista, pintar};
})();
