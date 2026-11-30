(function(){
/* =====================================================================
   Imágenes de perfiles y herrajes Cuprum (recortadas de sus catálogos, con autorización de Cuprum).
   · img/cuprum/indice.json: {CLAVE: {tipo, nombre, fuente, pag, w, h}} y img/cuprum/CLAVE.webp
   · IMG.marca(clave, texto): ícono de cámara (solo si hay imagen) que abre la tarjeta:
     con ratón al pasar encima; en celular / tablet al tocar.
   · El admin puede marcar una imagen como incorrecta (deja de mostrarse): catalogo/imagenes_revision.
   ===================================================================== */
const esc = s => String(s==null?"":s).replace(/[&<>"]/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
let IDX = null, REV = {}, cargando = null;
const norm = c => String(c||"").toUpperCase().replace(/[^A-Z0-9-]/g,"");
const CODIGO = /\b[A-Z]{1,5}-?[A-Z]?\d{2,6}[A-Z0-9]{0,5}\b|\b\d{4,6}\b/g;
function buscar(clave, texto){
  if(!IDX) return null;
  const cand = [norm(clave), norm(clave).replace(/^0+/,"")].concat((String(clave||"")+" "+String(texto||"")).toUpperCase().match(CODIGO)||[]).filter(Boolean);
  for(const c of cand){ const k = norm(c); if(IDX[k] && REV[k]!=="mal") return k; }
  return null;
}
const CAMARA = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-2.5h6L17 8h3v11H4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="13.2" r="3.4" fill="none" stroke="currentColor" stroke-width="2"/></svg>`;
function marca(clave, texto, enBoton){
  const k = buscar(clave, texto); if(!k) return "";
  if(enBoton) return `<span role="button" tabindex="0" class="img-cam" data-img="${esc(k)}" data-n="${esc(String(texto||"").split(" → ").pop().slice(0,70))}" aria-label="Ver imagen de ${esc(k)} del catálogo Cuprum" title="Ver imagen">${CAMARA}</span>`;
  return `<button type="button" class="img-cam" data-img="${esc(k)}" data-n="${esc(String(texto||"").split(" → ").pop().slice(0,70))}" aria-label="Ver imagen de ${esc(k)} del catálogo Cuprum" title="Ver imagen">${CAMARA}</button>`;
}
async function cargar(){
  if(cargando) return cargando;
  cargando = (async ()=>{
    try{ IDX = await fetch("img/cuprum/indice.json", {cache:"no-cache"}).then(r=>r.ok?r.json():{}); }catch(e){ IDX = {}; }
    try{ if(window.NUBE && window.NUBE.leerDoc){ const d = await window.NUBE.leerDoc("imagenes_revision"); REV = d && d.json ? JSON.parse(d.json) : {}; } }catch(e){}
    // vuelve a pintar lo que ya estaba en pantalla para que aparezcan las cámaras
    try{ window.COT && window.COT.render && window.COT.render(); }catch(e){}
    try{ window.CATALOGOS && !document.getElementById("v-cat").hidden && window.CATALOGOS.pintar(); }catch(e){}
    try{ window.RECETAS && !document.getElementById("v-rec").hidden && window.RECETAS.pintar(); }catch(e){}
  })();
  return cargando;
}

/* ---------- Tarjeta flotante ---------- */
const pop = document.createElement("div"); pop.className = "img-pop"; pop.hidden = true; pop.setAttribute("role","dialog"); document.body.appendChild(pop);
let abierta = null, fijada = false, tCerrar = null;
function mostrar(btn, fijar){
  const k = btn.dataset.img, x = IDX && IDX[k]; if(!x) return;
  clearTimeout(tCerrar); abierta = btn; fijada = !!fijar;
  const admin = window.NUBE && window.NUBE.admin;
  pop.innerHTML = `<div class="img-pop-h"><b>${esc(k)}</b><span>${esc(x.nombre||btn.dataset.n||"")}</span>${fijada?`<button type="button" class="img-x" aria-label="Cerrar">×</button>`:""}</div>
    <div class="img-pop-i"><img src="img/cuprum/${encodeURIComponent(k)}.webp" alt="${esc(k)} ${esc(x.nombre||"")}" width="${x.w||300}" height="${x.h||200}"></div>
    <div class="img-pop-f">Imagen: ${esc(x.fuente||"catálogo Cuprum")}${x.pag?`, pág. ${x.pag}`:""}${admin?` · <button type="button" class="linkbtn" data-img-mal="${esc(k)}">${REV[k]==="ok"?"✓ revisada · ":""}Marcar incorrecta</button>`:""}</div>`;
  pop.hidden = false;
  // posición: junto al ícono, sin salirse de la pantalla
  const r = btn.getBoundingClientRect(), pw = Math.min(360, innerWidth-16), ph = pop.offsetHeight;
  pop.style.width = pw+"px";
  let left = r.right + 10, top = r.top - 20;
  if(left + pw > innerWidth - 8) left = Math.max(8, r.left - pw - 10);
  if(innerWidth < 600){ left = (innerWidth - pw)/2; }
  top = Math.max(8, Math.min(top, innerHeight - pop.offsetHeight - 8));
  pop.style.left = left+"px"; pop.style.top = top+"px";
}
function cerrar(){ pop.hidden = true; abierta = null; fijada = false; }
document.addEventListener("pointerover", e=>{
  const b = e.target.closest && e.target.closest("[data-img]");
  if(e.pointerType==="mouse" && b && !fijada) mostrar(b, false);
});
document.addEventListener("pointerout", e=>{
  const b = e.target.closest && e.target.closest("[data-img]");
  if(e.pointerType==="mouse" && b && !fijada){ clearTimeout(tCerrar); tCerrar = setTimeout(()=>{ if(!fijada) cerrar(); }, 120); }
});
document.addEventListener("click", e=>{
  const b = e.target.closest("[data-img]");
  if(b){ e.preventDefault(); e.stopPropagation(); if(abierta===b && fijada) cerrar(); else mostrar(b, true); return; }
  if(e.target.closest(".img-x")){ cerrar(); return; }
  const m = e.target.closest("[data-img-mal]");
  if(m){ e.stopPropagation(); marcarRev(m.dataset.imgMal, "mal"); return; }
  if(!pop.hidden && !pop.contains(e.target)) cerrar();
}, true);
document.addEventListener("keydown", e=>{ if(e.key==="Escape" && !pop.hidden) cerrar(); });
addEventListener("scroll", ()=>{ if(!pop.hidden && !fijada) cerrar(); }, true);

/* ---------- Revisión (admin) ---------- */
async function marcarRev(k, estado){
  const N = window.NUBE; if(!N || !N.admin) return;
  const nuevo = {...REV}; if(estado) nuevo[k] = estado; else delete nuevo[k];
  try{ await N.escribirDoc("imagenes_revision", {json:JSON.stringify(nuevo)}); REV = nuevo; cerrar();
    window.UI && window.UI.toast(estado==="mal" ? `Imagen de ${k} marcada como incorrecta: ya no se muestra` : estado==="ok" ? `Imagen de ${k} revisada` : `Imagen de ${k} sin revisar`);
    try{ window.COT.render(); }catch(e){} try{ window.CATALOGOS.pintar(); }catch(e){} try{ window.RECETAS && window.RECETAS.pintar(); }catch(e){}
    if(window.IMG.alCambiar) window.IMG.alCambiar();
  }catch(err){ window.UI && window.UI.toast("No se guardó: "+err.message, true); }
}

/* ---------- Galería de revisión (admin, desde Catálogos) ---------- */
function usadas(){
  const D = window.__DATOS, set = new Set();
  if(!D || !IDX) return set;
  D.cat.perfiles.forEach(p=>{ const k = buscar(p.clave, ""); if(k) set.add(k); });
  D.cat.herrajes.forEach(h=>{ const k = buscar(h.clave, h.d); if(k) set.add(k); });
  Object.values((D.fuentes.recetas_cuprum||{}).lineas||{}).flat().forEach(p=>{ (p.perfiles||[]).concat(p.herrajes||[]).forEach(r=>{ const k = buscar(r.clave, r.desc); if(k) set.add(k); }); });
  return set;
}
function galeria(){
  const UI = window.UI; let filtro = "pend", ambito = "usadas";
  const b = UI.modal(`<div class="mb-head"><h2>Imágenes del catálogo Cuprum</h2><button class="btn" type="button" id="ga-cerrar">Cerrar</button></div>
    <p class="note">Revise que cada imagen corresponda a su clave. «Incorrecta» la oculta en todo el cotizador; «Correcta» solo la marca como revisada.</p>
    <div class="cat-resumen" id="ga-f"></div><div class="ga-grid" id="ga-grid"></div>`, true);
  const pintarG = ()=>{
    const us = usadas(), todas = Object.keys(IDX||{}).sort();
    const base = ambito==="usadas" ? todas.filter(k=>us.has(k)) : todas;
    const est = k => REV[k]==="ok" ? "ok" : REV[k]==="mal" ? "mal" : "pend";
    const c = {pend:0, ok:0, mal:0}; base.forEach(k=>c[est(k)]++);
    const lista = base.filter(k=>filtro==="todas" || est(k)===filtro);
    b.querySelector("#ga-f").innerHTML = `<button type="button" class="res${ambito==="usadas"?" on":""}" data-amb="usadas"><b>${todas.filter(k=>us.has(k)).length}</b> usadas en el cotizador</button><button type="button" class="res${ambito==="todas"?" on":""}" data-amb="todas"><b>${todas.length}</b> todas</button>
      <span style="width:12px"></span><button type="button" class="res est${filtro==="pend"?" on":""}" data-fil="pend"><b>${c.pend}</b> sin revisar</button><button type="button" class="res ok${filtro==="ok"?" on":""}" data-fil="ok"><b>${c.ok}</b> correctas</button><button type="button" class="res bad${filtro==="mal"?" on":""}" data-fil="mal"><b>${c.mal}</b> incorrectas</button><button type="button" class="res${filtro==="todas"?" on":""}" data-fil="todas">ver todas</button>`;
    b.querySelector("#ga-grid").innerHTML = lista.map(k=>{ const x = IDX[k]; return `<figure class="ga-it ga-${est(k)}"><div class="ga-img"><img loading="lazy" src="img/cuprum/${encodeURIComponent(k)}.webp" alt="${esc(k)}"></div>
      <figcaption><b>${esc(k)}</b> ${esc(x.nombre||"")}<br><span class="note">${esc(x.fuente||"")}${x.pag?", pág. "+x.pag:""}</span></figcaption>
      <div class="fila-btns"><button type="button" class="btn mini${est(k)==="ok"?" pri":""}" data-rev="${esc(k)}" data-e="ok">✓ Correcta</button><button type="button" class="btn mini${est(k)==="mal"?" danger":""}" data-rev="${esc(k)}" data-e="mal">✗ Incorrecta</button></div></figure>`; }).join("") || `<p class="empty">No hay imágenes en este filtro.</p>`;
  };
  window.IMG.alCambiar = ()=>{ if(document.body.contains(b)) pintarG(); };
  b.addEventListener("click", async e=>{
    const a = e.target.closest("[data-amb]"); if(a){ ambito = a.dataset.amb; pintarG(); return; }
    const f = e.target.closest("[data-fil]"); if(f){ filtro = f.dataset.fil; pintarG(); return; }
    const r = e.target.closest("[data-rev]"); if(r){ const k = r.dataset.rev, nuevo = REV[k]===r.dataset.e ? null : r.dataset.e; await marcarRev(k, nuevo); pintarG(); }
  });
  b.querySelector("#ga-cerrar").onclick = UI.cerrarModal;
  pintarG();
}

window.IMG = {marca, buscar, cargar, marcarRev, galeria, get indice(){ return IDX||{}; }, get revision(){ return REV; }, alCambiar:null};
cargar();
})();
