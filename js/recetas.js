(function(){
/* =====================================================================
   Pantalla Recetas: consulta por línea → producto → configuración y ajustes chicos
   (cantidades, fórmulas de corte, cambiar perfil o herraje, descuentos de vidrio).
   Las recetas viven en la nube (catalogo/recetas_*): cada ajuste se guarda primero en
   una copia, se sube y solo entonces se aplica al cotizador. Queda en el historial.
   Las recetas y configuraciones nuevas se dan de alta desde el chat con Claude.
   ===================================================================== */
const C = window.COT, UI = window.UI, N = window.NUBE, $ = id => document.getElementById(id), esc = C.esc, mxn = C.mxn;
const D = window.__DATOS, ADMIN = !!(N && N.admin);
const editable = () => ADMIN && D.recetasOrigen==="nube";
const st = {linea:"Panorama", prod:null, cfg:null, ancho:null, alto:null, acab:"Negro"};
const condTxt = c => String(c).toLowerCase().replace(/_/g," ").replace(/\bcon\b/,"con").replace(/\bsin\b/,"sin");
const ROL = {marco:"Marco", hojaH:"Hoja · horizontal", hojaV:"Hoja · vertical", cerco:"Cerco", traslape:"Traslape", mosqH:"Mosquitero · horizontal", mosqV:"Mosquitero · vertical"};
const UBIC = {lat:"laterales", sup:"superior", inf:"inferior", supinf:"sup. e inf.", jun:"junquillo", hh:"hoja", hv:"hoja"};
const BASE = {fija:"por cancel", hoja:"por hoja", movil:"por hoja móvil", junta:"por traslape"};
const num = v => { const n=parseFloat(String(v).replace(",",".")); return isFinite(n) ? n : 0; };
const ahora = () => new Date().toISOString();

/* ---------- Estado de precio de lo que usa la receta ---------- */
const ALERTA = {pend:["por confirmar","bad"], sin:["sin precio","bad"], viejo:["+"+C.DIAS_VIGENCIA+" días","est"]};
function chipPerfil(clave){
  const filas = C.PERF_L.filter(x=>String(x.clave)===String(clave) && !x.inactivo);
  if(!filas.length) return `<span class="tg bad" title="No está en el catálogo de perfiles">sin precio</span>`;
  const al = filas.map(x=>C.alertaPrecio(x.item||x,"perfiles"));
  const peor = al.includes("sin")?"sin":al.includes("pend")?"pend":al.includes("viejo")?"viejo":null;
  const acabs = filas.map(x=>x.acabado).join(", ");
  return peor ? `<span class="tg ${ALERTA[peor][1]}" title="Acabados: ${esc(acabs)}">${ALERTA[peor][0]}</span>` : `<span class="tg calc" title="Acabados: ${esc(acabs)}">${filas.length} acabado${filas.length>1?"s":""}</span>`;
}
function chipHerraje(h){
  if(!h) return `<span class="tg bad">sin precio</span>`;
  const a = C.alertaPrecio(h,"herrajes");
  return a ? `<span class="tg ${ALERTA[a][1]}">${ALERTA[a][0]}</span>` : `<span class="tg calc">confirmado</span>`;
}
const nombrePerfil = clave => { const x=C.PERF_L.find(y=>String(y.clave)===String(clave)); return x ? x.nombre : ""; };
const herrajeCuprum = clave => { const e=(C.DB.equivHerrajes||{})[clave]; return e ? {h:C.HERR.get(String(e.id)), e} : C.HERR_CLAVE.has(clave) ? {h:C.HERR_CLAVE.get(clave), e:null, propio:true} : {h:null}; };

/* ---------- Pantalla ---------- */
function pintar(){
  const ps = C.prods(st.linea);
  if(!ps.some(p=>p.id===st.prod)){ st.prod = ps[0] ? ps[0].id : null; st.cfg = null; st.ancho = null; }
  const p = st.prod && C.prodById(st.prod);
  if(p && !p.configs.some(c=>c.c===st.cfg)) st.cfg = p.configs[0].c;
  if(p && st.ancho==null){ const w=$("in-w").value, h=$("in-h").value; C.medidasTipicas(p.id); st.ancho=+$("in-w").value; st.alto=+$("in-h").value; $("in-w").value=w; $("in-h").value=h; }
  const aviso = D.recetasOrigen!=="nube" ? `<div class="cat-aviso">${ADMIN ? `Las recetas todavía se leen de los archivos del repositorio. Súbalas a la nube para poder ajustarlas desde aquí. <button class="btn mini pri" type="button" data-r="subir">Subir recetas a la nube</button>` : "Recetas de solo lectura."}</div>` : "";
  $("v-rec").innerHTML = `<div class="rec-grid">
    <aside class="rec-side">
      <div class="step-h">Línea</div>
      <div class="lines">${C.LINEAS.map(l=>`<button class="chip${C.prods(l).length?"":" off"}" type="button" data-rl="${esc(l)}" aria-pressed="${l===st.linea}">${esc(l)}</button>`).join("")}</div>
      <div class="step-h" style="margin-top:10px">Producto</div>
      <div class="rec-prods">${ps.length ? ps.map(x=>`<button class="prod" type="button" data-rp="${esc(x.id)}" aria-pressed="${x.id===st.prod}"><span>${esc(x.nombre)}</span><small>${x.tipo==="scavi"?"SCAVi":"Cuprum"}</small></button>`).join("") : `<p class="empty">Esta línea todavía no tiene recetas.</p>`}</div>
    </aside>
    <div class="rec-main">${aviso}${p ? detalle(p) : `<div class="cat-empty"><h2>Sin recetas</h2><p>Esta línea aún no tiene recetas. Las nuevas se dan de alta desde el chat.</p></div>`}</div>
  </div>`;
}
function detalle(p){
  const S = p.tipo==="scavi";
  const fuente = S ? `Receta SCAVi · ${esc(p.src.linea)}` : p.fuente==="propia" ? "Receta con las reglas del taller" : `Manual ${p.fuente==="classic"?"Eurovent Classic":"Eurovent Premium"} · pág. PDF ${esc(p.pdf)}`;
  const conf = p.configs.find(c=>c.c===st.cfg);
  return `<div class="rec-head"><div><h2>${esc(p.nombre)}</h2><p class="note">${fuente} · ${esc(C.ESTADO[C.estadoConf(conf)]||"")}</p></div>
      <button class="btn" type="button" data-r="cotizar">Abrir en Cotizar</button></div>
    <div class="cfgs rec-cfgs">${p.configs.map((c,i)=>`<button class="cfg" type="button" data-rc="${esc(c.c)}" aria-pressed="${c.c===st.cfg}" title="${esc(C.ESTADO[C.estadoConf(c)]||"")}"><i class="dot-${C.estadoConf(c)}"></i><svg viewBox="0 0 66 40" aria-hidden="true">${miniatura(p,c.c)}</svg><span>${esc(c.c)}</span></button>`).join("")}</div>
    ${S ? "" : validacionCfg(p, conf)}
    ${ejemplo(p)}
    ${S ? defSCAVi(p) : defCuprum(p)}
    ${descVidrio(p)}
    ${kitMosq(p)}
    ${historial(p)}`;
}
/* Validación de una configuración derivada o solución típica con un cancel real (cortes, hojas, vidrio y herrajes) */
function validacionCfg(p, conf){
  if(!conf || !["derivada","solucion"].includes(conf.estado)) return "";
  const fv = conf.validadoF ? new Date(conf.validadoF).toLocaleDateString("es-MX",{day:"numeric",month:"short",year:"numeric"}) : "";
  return `<section class="rec-sec"><div class="rec-sh"><h3>Validación de ${esc(conf.c)}</h3>${editable()?`<button class="btn mini${conf.validadoF?"":" pri"}" type="button" data-cfgval="1">${conf.validadoF?"Quitar validación":"Marcar configuración como validada"}</button>`:""}</div>
    <p class="note">${conf.validadoF
      ? `<b>Validada con un cancel real</b> el ${esc(fv)} (${esc(conf.validadoPor||"")}). Sus vidrios salen sin «verificar» en el pedido de vidrio.`
      : `${conf.estado==="derivada"?"Configuración derivada":"Solución típica"}: cortes, ancho de hojas, vidrio y cantidades de herrajes calculados, <b>por validar</b> con un cancel real. Revíselos con el cálculo de ejemplo de abajo (ponga las medidas de un cancel que haya fabricado) y márquela como validada cuando coincidan.`}</p>
    ${conf.nota?`<p class="note">${esc(conf.nota)}</p>`:""}</section>`;
}
function miniatura(p, code){ try{ const d=C.dib(p,code); const cc=d.code||code, n=cc.length||1, fr=C.fracHojas(cc), ps=C.posHojas(cc); return Array.from({length:n},(_,i)=>{ const w=60*fr[i], x0=3+60*ps[i]; return `<rect x="${x0}" y="4" width="${w-1}" height="32" rx="1" fill="var(--glass)" stroke="var(--metal)"/>${(d.code||code)[i]==="X"?`<path d="M${x0+w*.3} 20h${w*.4}" stroke="var(--ink)" stroke-width="1.2"/>`:""}`; }).join(""); }catch(e){ return ""; } }

/* Cálculo de ejemplo con las medidas elegidas */
function ejemplo(p){
  const vid = C.VIDRIOS.find(v=>v.d==="Cristal Claro 6 mm") || C.VIDRIOS[0];
  let R=null; try{ R = C.buildPartida({linea:st.linea, prodId:p.id, cfg:st.cfg, ancho:st.ancho||1.8, alto:st.alto||1.2, cantidad:1, acabado:st.acab, vidrioId:vid&&vid.id, conds:{}, lados:{}, subs:{}, extras:[]}, null); }catch(e){ console.error(e); }
  if(!R) return `<p class="cat-aviso">No se pudo calcular esta configuración.</p>`;
  const malP = R.perfiles.filter(x=>["pend","sin","ejemplo"].includes(x.precioFuente)).length;
  const malH = R.herrajes.filter(x=>x.tags.some(t=>/por confirmar|sin precio|precio ejemplo|por validar/.test(t))).length;
  return `<div class="rec-ej">
    <label class="field">Ancho (m)<input type="number" step="0.01" min="0.3" data-ej="ancho" value="${(+st.ancho).toFixed(2)}"></label>
    <label class="field">Alto (m)<input type="number" step="0.01" min="0.3" data-ej="alto" value="${(+st.alto).toFixed(2)}"></label>
    <label class="field">Acabado<select data-ej="acab">${C.ACABADOS.map(a=>`<option${a===st.acab?" selected":""}>${a}</option>`).join("")}</select></label>
    <div class="rec-tot"><span>Perfiles <b>${mxn(R.sP)}</b></span><span>Herrajes <b>${mxn(R.sH)}</b></span><span>Vidrio <b>${mxn(R.sV)}</b></span><span class="t">Costo ejemplo <b>${mxn(R.unit)}</b></span></div>
    ${malP+malH ? `<p class="note full"><span class="tg bad">${malP+malH} renglón(es) con precio por confirmar, sin precio o equivalencia por validar</span> en esta configuración (vidrio claro 6 mm, sin mosquitero).</p>` : `<p class="note full">Todos los precios de esta configuración están en el catálogo.</p>`}
  </div>`;
}
const btnEd = (k, i) => editable() ? `<button class="btn mini" type="button" data-ed="${k}" data-i="${i}" aria-label="Editar">Editar</button>` : "";
const btnAdd = (k, t) => editable() ? `<button class="btn mini" type="button" data-ed="${k}" data-i="-1">+ ${t}</button>` : "";

/* ---------- Definición SCAVi (por configuración) ---------- */
const cfgS = p => p.src.configs.find(c=>c.tipo===st.cfg) || p.src.configs[0];
const cortesTxt = g => `${g.auto?"auto":g.n}×${g.t==="vertical"?"alto":g.t==="fijo"?(g.l||0)+" m":"ancho"}${g.d>1?"/"+g.d:""}${(g.c||[]).length?` <span class="note">si ${esc(g.c.map(condTxt).join(" o "))}</span>`:""}`;
function cantH(ch){
  const h=C.HERR.get(String(ch.id)), a=[];
  if(ch.q) a.push(ch.q+" pza"+(ch.cq?` <span class="note">si ${esc(condTxt(ch.cq))}</span>`:""));
  if(ch.mv) a.push(ch.mv+"×alto"+(ch.cv?` <span class="note">si ${esc(condTxt(ch.cv))}</span>`:""));
  if(ch.mh) a.push(ch.mh+"×ancho"+(ch.ch?` <span class="note">si ${esc(condTxt(ch.ch))}</span>`:""));
  if(h && h.m2>0) a.push(`m² (ancho${(ch.da||1)>1?"/"+ch.da:""} × alto${(ch.dh||1)>1?"/"+ch.dh:""})`);
  if(ch.pcp) a.push(`${ch.pcp} por corte de ${esc(ch.pcc)}`);
  return a.join(" + ") || "—";
}
function defSCAVi(p){
  const c = cfgS(p);
  return `<section class="rec-sec"><div class="rec-sh"><h3>Perfiles · ${esc(c.tipo)}</h3>${btnAdd("sp","perfil")}</div>
    <div class="cat-tabla"><table><thead><tr><th>Clave</th><th>Perfil</th><th>Cortes</th><th>Vidrio</th><th>Precio</th><th></th></tr></thead><tbody>
    ${c.perfiles.map((cp,i)=>`<tr><td class="cl">${esc(cp.clave)}${window.IMG?window.IMG.marca(cp.clave, cp.n):""}</td><td>${esc(nombrePerfil(cp.clave)||cp.n)}${(cp.g||[]).some(g=>(g.op||[]).length)?` <span class="tg ext" title="${esc([...new Set(cp.g.flatMap(g=>(g.op||[]).map(o=>o[0]+" "+o[1])))].join(" · "))}">con opciones</span>`:""}</td><td>${cp.g.map(cortesTxt).join(" + ")}</td><td>${esc((cp.tv||"ambos").toLowerCase())}</td><td>${chipPerfil(cp.clave)}</td><td class="r">${btnEd("sp",i)}</td></tr>`).join("")}
    </tbody></table></div></section>
  <section class="rec-sec"><div class="rec-sh"><h3>Herrajes y accesorios</h3>${btnAdd("sh","herraje")}</div>
    <div class="cat-tabla"><table><thead><tr><th>Herraje</th><th>Cantidad</th><th>Condición</th><th>Precio</th><th></th></tr></thead><tbody>
    ${c.herrajes.map((ch,i)=>{ const h=C.HERR.get(String(ch.id)); return `<tr><td>${esc(h?h.d:ch.n)}${h&&h.clave?` <span class="cl">${esc(h.clave)}</span>`:""}</td><td>${cantH(ch)}</td><td>${[ch.c?condTxt(ch.c):"", ch.tv?"vidrio "+ch.tv.toLowerCase():""].filter(Boolean).map(esc).join(" · ")||"siempre"}</td><td>${chipHerraje(h)}</td><td class="r">${btnEd("sh",i)}</td></tr>`; }).join("")}
    </tbody></table></div>
    <p class="note">Separador Duovent ${esc(p.src.sep||"—")}: ${mxn(p.src.sepPrecio||0)}/ml · ${c.sepV||0}×alto + ${c.sepH||0}×ancho ${editable()?`<button class="btn mini" type="button" data-ed="sg" data-i="0">Editar</button>`:""}</p></section>`;
}

/* ---------- Puerta con opciones: resumen de solo consulta (cambios por chat) ---------- */
function defPuertaOpc(p){
  const M=p.modelo, hn=id=>{ const h=C.HERR.get(String(id)); return h?h.d:"#"+id; }, pf=x=>`${esc(x.clave)} ${esc(x.desc)} (cara ${x.cara} mm)`;
  return `<section class="rec-sec"><div class="rec-sh"><h3>Puerta con opciones</h3></div>
    <p class="note">Los perfiles, cortes, vidrios y herrajes se calculan según las opciones que se eligen en la partida. Las cotas salen del catálogo Cuprum (por validar). Cambios a esta receta: por el chat.</p>
    <ul class="hist"><li><b>Marco:</b> ${esc(M.marco.clave)} ${esc(M.marco.desc)} · L − ${M.marco.dSup} arriba, H a los lados · se quita con bisagra de piso</li>
      <li><b>Hoja:</b> L − ${M.hoja.dW} (doble: (L − ${M.hoja.dW} − ${M.hoja.centro}) ÷ 2) × H − ${M.hoja.dH}</li>
      <li><b>Cercos:</b> ${M.cercos.map(pf).join(" · ")}</li><li><b>Zoclos:</b> ${M.zoclos.map(pf).join(" · ")}</li>
      <li><b>Cabezal:</b> ${pf(M.cabezal)} · <b>Intermedio:</b> ${pf(M.intermedio)}</li>
      <li><b>Junquillo:</b> sencillo ${esc(M.junquillo.SENCILLO.clave)} · Duovent ${esc(M.junquillo.DUOVENT.clave)} · 4 horizontales y 4 verticales por vidrio</li>
      <li><b>Vidrio:</b> espacio libre − ${M.vidrio.dW} × espacio libre − ${M.vidrio.dH} mm · <b>Sello:</b> ${esc(M.sello.clave)} hoja − ${M.sello.dW}</li>
      <li><b>Bisagra:</b> ${esc(hn(M.opciones.bisagra.libro))} (2/3/4 por hoja según m²) ${(M.opciones.bisagra.pivote||[]).length?" · pivote: "+M.opciones.bisagra.pivote.map(hn).map(esc).join(", "):""} · de piso: ${M.opciones.bisagra.piso.map(hn).map(esc).join(", ")}</li>
      <li><b>Cerradura:</b> ${M.opciones.chapa.map(hn).map(esc).join(", ")}</li><li><b>Cierrapuertas:</b> ${M.opciones.cierra.map(hn).map(esc).join(", ")}</li>
      <li><b>Jaladera:</b> ${M.opciones.jaladera.map(hn).map(esc).join(", ")}</li></ul></section>`;
}
/* ---------- Definición Cuprum (por producto; las cantidades por hoja se escalan solas) ---------- */
function defEspejo(p){
  const M = p.modelo, nom = id => { const h = C.HERR.get(String(id)); return h ? h.d : "#"+id; };
  return `<section class="rec-sec"><div class="rec-sh"><h3>Receta</h3></div><ul class="hist">
    <li><b>Espejo</b> a la medida L × H (vidrio que se elija; solo espejos).</li>
    <li><b>Bastidor</b> ${esc(M.tubo.clave)} ${esc(M.tubo.desc)} · ${esc(M.tubo.acabado)} siempre · a ${M.margen/10} cm de cada orilla: 2 × (L − ${2*M.margen/10} cm) y 2 × (H − ${2*M.margen/10} cm − 2 × 1"). ${chipPerfil(M.tubo.clave)}</li>
    <li><b>Travesaño</b> al centro cuando un lado pasa de ${(M.travesano.umbral/1000).toFixed(2)} m (se puede forzar o quitar).</li>
    <li><b>${esc(nom(M.pegamento.id))}</b> bajo todo el bastidor · rinde ${M.pegamento.rinde} m por cartucho.</li>
    <li><b>Canto</b> por metro de perímetro: ${esc(nom(M.canto.filos))} (por defecto) o ${esc(nom(M.canto.cpb))}.</li>
    <li><b>Fijación</b> por ranura: ${esc(nom(M.fijacion.taquete))} + ${esc(nom(M.fijacion.pija))} (4 ranuras por defecto).</li>
    <li><b>Opción cenefa</b>: ${esc(nom(M.cenefa.id))} a ${M.cenefa.margen/10} cm de la orilla, ${M.cenefa.ancho/10} cm de ancho.</li>
    <li><b>Opción luz LED</b>: ${esc(nom(M.led.tira))} en el perímetro del bastidor + ${esc(nom(M.led.eliminador))} + ${esc(nom(M.led.touch))} (opcional).</li>
  </ul><p class="note">Esta receta se ajusta desde el chat.</p></section>`;
}
function defCuprum(p){
  if(p.tipo==="puertaOpc") return defPuertaOpc(p);
  if(p.tipo==="espejoOpc") return defEspejo(p);
  const cor = p.tipo==="corrediza";
  return `<section class="rec-sec"><div class="rec-sh"><h3>Perfiles</h3>${btnAdd("cp","perfil")}</div>
    ${cor?`<p class="note">Fórmulas de la tabla XX del manual. Para ${esc(st.cfg)} las piezas de hoja, traslape y mosquitero se calculan según el número de hojas (traslape t = ${p.corrediza.t} mm ${editable()?`<button class="btn mini" type="button" data-ed="ct" data-i="0">Editar t</button>`:""}).</p>`:""}
    <div class="cat-tabla"><table><thead><tr><th>Clave</th><th>Descripción</th><th class="r">Piezas</th><th>Corte (mm)</th><th>Ubicación</th><th>Precio</th><th></th></tr></thead><tbody>
    ${p.perfiles.map((r,i)=>`<tr><td class="cl">${esc(r.clave)}${window.IMG?window.IMG.marca(r.clave, r.desc):""}</td><td>${esc(r.desc)}${r.opcional?` <span class="tg ext">solo con ${esc(r.opcional)}</span>`:""}${(r.alt||[]).length?` <span class="tg ext" title="${esc(r.alt.map(a=>a.clave+" "+a.desc).join(" · "))}">con opciones</span>`:""}</td><td class="r">${r.rol&&r.rol!=="marco"?"según hojas":r.pzs}</td><td class="mono">${esc(r.corte)}</td><td>${esc(ROL[r.rol]||UBIC[r.m]||r.m||"")}</td><td>${chipPerfil(r.clave)}</td><td class="r">${btnEd("cp",i)}</td></tr>`).join("")}
    </tbody></table></div></section>
  <section class="rec-sec"><div class="rec-sh"><h3>Herrajes y accesorios</h3>${btnAdd("ch","herraje")}</div>
    <div class="cat-tabla"><table><thead><tr><th>Clave</th><th>Descripción</th><th>Cantidad</th>${cor?"<th>Se multiplica</th>":""}<th>Se cotiza con</th><th>Precio</th><th></th></tr></thead><tbody>
    ${p.herrajes.map((h,i)=>{ const q=h.hid ? {h:C.HERR.get(String(h.hid)), e:null} : herrajeCuprum(h.clave); return `<tr><td class="cl">${esc(h.clave)}${window.IMG?window.IMG.marca(h.clave, h.desc):""}</td><td>${esc(h.desc)}${h.estimado?' <span class="tg est">estimado</span>':""}${h.opcional?` <span class="tg ext">solo con ${esc(h.opcional)}</span>`:""}${h.si?` <span class="tg ext">solo si ${esc(h.si.replace("H","alto ").replace("L","ancho "))} mm</span>`:""}</td><td class="mono">${esc(h.cant)} ${esc(h.u==="m2"?"m²":h.u)}</td>${cor?`<td>${esc(BASE[h.base||"fija"])}</td>`:""}<td>${q.h?esc(q.propio?"catálogo (misma clave)":q.h.d+(q.e&&q.e.factor===0?" (incluido)":"")):'<span class="note">—</span>'}${q.e&&q.e.conf==="media"?' <span class="tg est">equivalencia por validar</span>':""}</td><td>${q.e&&q.e.factor===0?'<span class="tg ext">incluido</span>':chipHerraje(q.h)}</td><td class="r">${btnEd("ch",i)}</td></tr>`; }).join("")}
    </tbody></table></div>
    ${p.notaHerrajes?`<p class="note">${esc(p.notaHerrajes)}</p>`:""}
    ${((C.DB.mosquiteros||{}).kits||{})[p.id]?`<p class="note">Con mosquitero se agregan además los perfiles y herrajes del kit: vea la sección <a href="#rec-mosq">Mosquitero</a> al final de la receta.</p>`:""}</section>
  <section class="rec-sec"><div class="rec-sh"><h3>Vidrio</h3>${editable()?`<button class="btn mini" type="button" data-ed="cv" data-i="0">Editar</button>`:""}</div>
    <p class="note">${cor?"1 pieza por hoja":esc(p.vidrio.pzs)+" pieza(s)"} · ancho <span class="mono">${esc(p.vidrio.L)}</span> · alto <span class="mono">${esc(p.vidrio.H)}</span>${p.vidrio.esp?" · "+esc(p.vidrio.esp):""}${cor?" (fórmula de la tabla XX; en otras configuraciones se ajusta al ancho de hoja)":""}</p></section>
  ${p.duovent ? `<section class="rec-sec"><div class="rec-sh"><h3>Duovent</h3></div><p class="note">Con vidrio Duovent: ${esc(resumenDV(p.duovent))}</p></section>` : ""}`;
}
function resumenDV(dv){
  const a=[]; if(dv.sep) a.push(`separador ${dv.sep.tipo} ${mxn(dv.sep.pu||0)}/ml`);
  (dv.herrajes||[]).forEach(h=>a.push(`${h.desc||h.clave} ${h.cant||h.porVidrio?((h.porVidrio?h.porVidrio+" por vidrio":h.cant)+" "+(h.u||"")):""}`));
  Object.entries(dv.perfiles||{}).forEach(([de,r])=>a.push(`${de} → ${r.clave} ${r.desc||""}`));
  return a.join(" · ") || "Datos Duovent de la receta SCAVi equivalente.";
}

/* ---------- Descuentos de vidrio y mosquitero ---------- */
function hojas(o, pre){ const out=[]; for(const k in o){ const v=o[k], path=pre?pre+"."+k:k; if(typeof v==="number") out.push([path,v]); else if(v&&typeof v==="object") out.push(...hojas(v,path)); } return out; }
function descVidrio(p){
  const d=(C.DB.descVidrio||{})[p.id]; if(!d) return "";
  const tipos=Object.keys(d).filter(k=>d[k]&&typeof d[k]==="object");
  const fv = d.validadoF ? new Date(d.validadoF).toLocaleDateString("es-MX",{day:"numeric",month:"short",year:"numeric"}) : "";
  return `<section class="rec-sec"><div class="rec-sh"><h3>Descuentos de vidrio (mm)</h3>${editable()?`<button class="btn mini" type="button" data-ed="dv" data-i="0">Editar</button><button class="btn mini${d.validadoF?"":" pri"}" type="button" data-dvval="1">${d.validadoF?"Quitar validación":"Marcar como validados"}</button>`:""}</div>
    <p class="note">${esc(d.fuente||"")} · ${d.validadoF?`<b>validados con un cancel real</b> el ${esc(fv)} (${esc(d.validadoPor||"")}). Las medidas salen sin «verificar» en el pedido de vidrio.`:"calculados, <b>por validar</b> con un cancel real: en el pedido de vidrio sus piezas salen con «verificar»."}</p>
    <div class="rec-dv">${tipos.map(t=>`<div><b>${esc(t.toLowerCase())}</b><ul>${hojas(d[t]).map(([k,v])=>`<li>${esc(k.replace(/\./g," · "))}: <span class="mono">${v}</span></li>`).join("")}</ul></div>`).join("")}</div></section>`;
}
function kitMosq(p){
  const k=((C.DB.mosquiteros||{}).kits||{})[p.id]; if(!k) return "";
  const cant = x => [x.v?x.v+" × alto":"", x.h?x.h+" × ancho":"", x.q?x.q+" pza":"", x.mV?x.mV+" × alto":"", x.mW?x.mW+" × ancho de hoja":"", x.mH?x.mH+" × ancho":"", x.tela?"m² de tela":""].filter(Boolean).join(" + ");
  const cuprum = x => { const m = String(x.cu||"").match(/^([A-Z]{1,4}-?[0-9][0-9A-Z-]*)/); return m ? m[1] : ""; };
  const precioH = h => !h ? "" : [h.pu?C.mxn(h.pu)+"/pza":"", h.ml?C.mxn(h.ml)+"/m":"", h.m2?C.mxn(h.m2)+"/m²":""].filter(Boolean).join(" · ");
  const filaH = (x, donde) => { const h = C.HERR.get(String(x.id)), cc = cuprum(x);
    return `<tr><td class="cl">${esc(h&&h.clave||cc||"—")}${window.IMG&&cc?window.IMG.marca(cc, h?h.d:""):""}</td><td>${esc(h?h.d:"Herraje "+x.id+" (no está en el catálogo)")}${x.cu?`<span class="pos" style="display:block">${cc?"Cuprum":"Nota"}: ${esc(x.cu)}</span>`:""}${x.estimado?' <span class="tg est">estimado</span>':""}</td><td class="mono">${esc(cant(x))}</td><td>${donde}</td><td class="mono">${esc(precioH(h))} ${chipHerraje(h)}</td></tr>`; };
  const filaP = (x, donde) => `<tr><td class="cl">${esc(x.clave)}${window.IMG?window.IMG.marca(x.clave, x.desc):""}</td><td>${esc(x.desc||nombrePerfil(x.clave))}${x.estimado?' <span class="tg est">estimado</span>':""}</td><td class="mono">${esc(cant(x))}</td><td>${donde}</td><td>${chipPerfil(x.clave)}</td></tr>`;
  return `<section class="rec-sec" id="rec-mosq"><div class="rec-sh"><h3>Mosquitero</h3></div>${Object.entries(k).map(([tipo,t])=>`
    <p class="note">Mosquitero <b>${esc(tipo)}</b>: se agrega a la partida solo cuando se elige mosquitero.${(t.cambios||[]).map(x=>` Cambia ${esc(x.de)} por <b>${esc(x.a)}</b> ${esc(x.desc||"")}.`).join("")}</p>
    <div class="cat-tabla"><table><thead><tr><th>Clave</th><th>Descripción</th><th>Cantidad</th><th>Va</th><th>Precio</th></tr></thead><tbody>
    ${(t.perfilesHoja||[]).map(x=>filaP(x,"por hoja mosquitera")).join("")}${(t.perfilesCancel||[]).map(x=>filaP(x,"por cancel")).join("")}
    ${(t.herrajesHoja||[]).map(x=>filaH(x,"por hoja mosquitera")).join("")}${(t.herrajesCancel||[]).map(x=>filaH(x,"por cancel")).join("")}
    </tbody></table></div>`).join("")}
    <p class="note">Los kits de mosquitero se ajustan desde el chat.</p></section>`;
}
function historial(p){
  const h=(D.historial||[]).filter(x=>x.prod===p.id).slice(-30).reverse();
  if(!h.length) return "";
  return `<section class="rec-sec"><div class="rec-sh"><h3>Historial de cambios</h3></div><ul class="hist">${h.map(x=>`<li>${new Date(x.f).toLocaleString("es-MX",{dateStyle:"medium",timeStyle:"short"})} · ${x.cfg?esc(x.cfg)+" · ":""}${esc(x.txt)} <span class="note">(${esc(x.por||"")})</span></li>`).join("")}</ul></section>`;
}

/* ---------- Guardado ---------- */
const docDe = k => ({sp:"recetas_scavi", sh:"recetas_scavi", sg:"recetas_scavi", cp:"recetas_cuprum", ch:"recetas_cuprum", cv:"recetas_cuprum", ct:"recetas_cuprum", dv:"descuentos_vidrio"})[k];
/* fn(objeto) aplica el cambio; se prueba en una copia, se sube y luego se aplica al cotizador */
async function guardar(k, p, fn, txt){
  const docN = docDe(k);
  let copia, objCopia, vivos;
  if(docN==="recetas_scavi"){ copia=JSON.parse(JSON.stringify(C.SC.recetas)); objCopia=copia.find(r=>r.id===p.src.id); vivos=[p.src]; }
  else if(docN==="recetas_cuprum"){ copia=JSON.parse(JSON.stringify(D.fuentes.recetas_cuprum)); objCopia=Object.values(copia.lineas).flat().find(x=>x.id===p.id);
    vivos=[p, Object.values(D.fuentes.recetas_cuprum.lineas).flat().find(x=>x.id===p.id)]; }
  else { copia=JSON.parse(JSON.stringify(D.fuentes.descuentos_vidrio)); objCopia=copia.recetas[p.id]; vivos=[C.DB.descVidrio[p.id]]; }
  try{ fn(objCopia); }catch(e){ UI.toast(e.message, true); return false; }
  const btns=[...$("modal-box").querySelectorAll("button")]; btns.forEach(b=>b.disabled=true);
  try{ await N.guardarCat(docN, copia); }
  catch(e){ UI.toast("No se guardó: "+e.message, true); btns.forEach(b=>b.disabled=false); return false; }
  vivos.filter(Boolean).forEach(o=>fn(o));
  const h = (D.historial||[]).concat([{f:ahora(), por:N.email, prod:p.id, nombre:p.nombre, cfg:p.tipo==="scavi"?st.cfg:"", txt}]).slice(-1000);
  try{ await N.guardarCat("recetas_historial", h); D.historial=h; }catch(e){ UI.toast("Guardado, pero no se pudo anotar en el historial: "+e.message, true); }
  UI.cerrarModal(); UI.toast("Receta actualizada"); pintar(); return true;
}

/* ---------- Ventanas de edición ---------- */
function buscadorHerraje(b, actual){
  const items=[...C.HERR.values()].filter(h=>!h.inactivo || String(h.id)===String(actual));
  let sel = actual!=null ? String(actual) : null;
  const pint = q=>{ q=(q||"").toLowerCase().trim(); b.querySelector("#re-hl").innerHTML = items.filter(h=>!q||(h.d+" "+(h.clave||"")+" "+h.id).toLowerCase().includes(q)).slice(0,60)
    .map(h=>`<button type="button" data-hid="${h.id}" class="${String(h.id)===sel?"on":""}"><span>${esc(h.d)}</span><small>${esc([h.clave, h.pu?mxn(h.pu)+"/pza":"", h.ml?mxn(h.ml)+"/ml":"", h.m2?mxn(h.m2)+"/m²":""].filter(Boolean).join(" · "))}</small></button>`).join("") || `<p class="empty" style="padding:8px">Sin resultados.</p>`; };
  pint("");
  b.querySelector("#re-hq").addEventListener("input", e=>pint(e.target.value));
  b.querySelector("#re-hl").addEventListener("click", e=>{ const t=e.target.closest("[data-hid]"); if(!t) return; sel=t.dataset.hid; b.querySelectorAll("#re-hl button").forEach(x=>x.classList.toggle("on",x===t)); b.querySelector("#re-hsel").textContent=C.HERR.get(sel).d; });
  return ()=>sel;
}
const pieModal = (nuevo, borrar) => `<div class="fila-btns"><button class="btn pri" type="button" id="re-ok">${nuevo?"Agregar":"Guardar"}</button>${borrar?`<button class="btn danger" type="button" id="re-del">Quitar de la receta</button>`:""}<button class="btn" type="button" id="re-x">Cancelar</button></div>`;
const formulaOK = f => isFinite(C.evalF(f,1800,1200));

function editar(k, i){
  const p = C.prodById(st.prod), nuevo = i<0;
  let b, ok, del;
  if(k==="sp"){ // perfil SCAVi
    const cp = nuevo ? {clave:"", n:"", g:[{t:"vertical", n:2, d:1}]} : cfgS(p).perfiles[i];
    b = UI.modal(`<h2>${nuevo?"Agregar perfil":"Perfil "+esc(cp.clave)} · ${esc(st.cfg)}</h2>
      <div class="kv"><label>Clave<input id="re-clave" value="${esc(cp.clave)}"></label><label>Vidrio<select id="re-tv">${["AMBOS","SENCILLO","DUOVENT"].map(o=>`<option${(cp.tv||"AMBOS")===o?" selected":""}>${o}</option>`).join("")}</select></label>
      <p class="note full" id="re-nom">${esc(nombrePerfil(cp.clave)||cp.n||"")}</p></div>
      <div class="cat-sub"><b>Cortes</b><div id="re-gs" class="re-gs">${cp.g.map((g,j)=>filaG(g,j)).join("")}</div><button class="btn mini" type="button" id="re-g+">+ Corte</button></div>
      ${pieModal(nuevo, !nuevo)}`);
    b.querySelector("#re-clave").addEventListener("input", e=>b.querySelector("#re-nom").textContent=nombrePerfil(e.target.value.trim())||"Clave sin precio en el catálogo");
    b.querySelector("#re-g\\+").onclick=()=>b.querySelector("#re-gs").insertAdjacentHTML("beforeend", filaG({t:"horizontal",n:1,d:1}, b.querySelectorAll(".re-g").length));
    b.querySelector("#re-gs").addEventListener("click", e=>{ const x=e.target.closest("[data-gdel]"); if(x) x.closest(".re-g").remove(); });
    ok = ()=>{ const clave=b.querySelector("#re-clave").value.trim(); if(!clave) throw new Error("Escriba la clave");
      const gs=[...b.querySelectorAll(".re-g")].map(r=>{ const o={...(cp.g[+r.dataset.j]||{}), t:r.querySelector("[name=t]").value, n:Math.max(0,Math.round(num(r.querySelector("[name=n]").value))), d:Math.max(1,num(r.querySelector("[name=d]").value)||1)};
        if(o.t==="fijo") o.l=num(r.querySelector("[name=l]").value); else delete o.l; delete o.auto; return o; }).filter(g=>g.n>0);
      if(!gs.length) throw new Error("Agregue al menos un corte");
      const tv=b.querySelector("#re-tv").value, nom=nombrePerfil(clave)||cp.n||clave;
      return [r=>{ const c=r.configs.find(x=>x.tipo===st.cfg); const o={...(nuevo?{}:c.perfiles[i]), clave, n:nom, g:gs}; if(tv==="AMBOS") delete o.tv; else o.tv=tv; if(nuevo) c.perfiles.push(o); else c.perfiles[i]=o; },
        `${nuevo?"Agregó":"Cambió"} perfil ${clave}: ${gs.map(g=>`${g.n}×${g.t==="vertical"?"alto":g.t==="fijo"?g.l+"m":"ancho"}${g.d>1?"/"+g.d:""}`).join(" + ")}`]; };
    del = ()=>[r=>{ r.configs.find(x=>x.tipo===st.cfg).perfiles.splice(i,1); }, `Quitó perfil ${cp.clave}`];
  }
  else if(k==="sh"){ // herraje SCAVi
    const ch = nuevo ? {id:null, q:0, mv:0, mh:0} : cfgS(p).herrajes[i];
    b = UI.modal(`<h2>${nuevo?"Agregar herraje":"Herraje"} · ${esc(st.cfg)}</h2>
      <p>Seleccionado: <b id="re-hsel">${esc(ch.id!=null?((C.HERR.get(String(ch.id))||{}).d||ch.n):"ninguno")}</b></p>
      <input id="re-hq" type="search" placeholder="Buscar herraje por nombre o clave" class="re-busca"><div class="lista-busq" id="re-hl"></div>
      <div class="kv"><label>Piezas<input id="re-q" type="number" min="0" step="1" value="${ch.q||0}"></label><label>Metros por alto (veces)<input id="re-mv" type="number" min="0" step="0.01" value="${ch.mv||0}"></label>
      <label>Metros por ancho (veces)<input id="re-mh" type="number" min="0" step="0.01" value="${ch.mh||0}"></label>
      ${ch.c||ch.cq||ch.cv||ch.ch?`<p class="note full">Condición: ${esc([ch.c,ch.cq,ch.cv,ch.ch].filter(Boolean).map(condTxt).join(" · "))} (se conserva)</p>`:""}</div>
      ${pieModal(nuevo, !nuevo)}`);
    const sel = buscadorHerraje(b, ch.id);
    ok = ()=>{ const id=sel(); if(!id) throw new Error("Elija un herraje"); const h=C.HERR.get(String(id));
      const q=num(b.querySelector("#re-q").value), mv=num(b.querySelector("#re-mv").value), mh=num(b.querySelector("#re-mh").value);
      if(!(q||mv||mh||h.m2>0)) throw new Error("Indique piezas o metros");
      return [r=>{ const c=r.configs.find(x=>x.tipo===st.cfg); const o={...(nuevo?{da:1,dh:1}:c.herrajes[i]), id:+id||id, n:h.d};
        ["q","mv","mh"].forEach((kk,j)=>{ const v=[q,mv,mh][j]; if(v) o[kk]=v; else delete o[kk]; }); if(nuevo) c.herrajes.push(o); else c.herrajes[i]=o; },
        `${nuevo?"Agregó":"Cambió"} herraje ${h.d}: ${[q?q+" pza":"", mv?mv+"×alto":"", mh?mh+"×ancho":""].filter(Boolean).join(" + ")||"por m²"}`]; };
    del = ()=>[r=>{ r.configs.find(x=>x.tipo===st.cfg).herrajes.splice(i,1); }, `Quitó herraje ${(C.HERR.get(String(ch.id))||{}).d||ch.n}`];
  }
  else if(k==="sg"){ // separador SCAVi
    const c=cfgS(p);
    b = UI.modal(`<h2>Separador Duovent · ${esc(p.nombre)}</h2><div class="kv"><label>Precio por metro<input id="re-sp" type="number" min="0" step="0.01" value="${p.src.sepPrecio||0}"></label>
      <label>Separador<input id="re-sn" value="${esc(p.src.sep||"")}"></label><label>Veces el alto (${esc(st.cfg)})<input id="re-sv" type="number" min="0" step="1" value="${c.sepV||0}"></label><label>Veces el ancho (${esc(st.cfg)})<input id="re-sh" type="number" min="0" step="1" value="${c.sepH||0}"></label></div>${pieModal(false,false)}`);
    ok = ()=>{ const sp=num(b.querySelector("#re-sp").value), sn=b.querySelector("#re-sn").value.trim(), sv=num(b.querySelector("#re-sv").value), sh=num(b.querySelector("#re-sh").value);
      return [r=>{ r.sepPrecio=sp; r.sep=sn; const c=r.configs.find(x=>x.tipo===st.cfg); c.sepV=sv; c.sepH=sh; }, `Separador ${sn} ${mxn(sp)}/ml · ${sv}×alto + ${sh}×ancho`]; };
  }
  else if(k==="cp"){ // perfil Cuprum
    const r0 = nuevo ? {clave:"", desc:"", pzs:2, corte:"H", m:"lat"} : p.perfiles[i];
    const auto = r0.rol && r0.rol!=="marco";
    b = UI.modal(`<h2>${nuevo?"Agregar perfil":"Perfil "+esc(r0.clave)} · ${esc(p.nombre)}</h2>
      <div class="kv"><label>Clave<input id="re-clave" value="${esc(r0.clave)}"></label><label>Descripción<input id="re-desc" value="${esc(r0.desc)}"></label>
      <label>Piezas${auto?" (se calculan según hojas)":""}<input id="re-pzs" type="number" min="0" step="1" value="${r0.pzs}" ${auto?"disabled":""}></label>
      <label>Corte (mm; L = ancho, H = alto)<input id="re-corte" class="mono" value="${esc(r0.corte)}"></label>
      ${nuevo?`<label>Ubicación<select id="re-m">${Object.entries(UBIC).map(([kk,v])=>`<option value="${kk}">${v}</option>`).join("")}</select></label>`:""}
      <p class="note full" id="re-nom">${esc(nombrePerfil(r0.clave)||"")}</p><p class="note full" id="re-prev"></p></div>${pieModal(nuevo, !nuevo && !r0.rol)}`);
    const prev=()=>{ const f=b.querySelector("#re-corte").value; const v=C.evalF(f,1800,1200); b.querySelector("#re-prev").textContent = isFinite(v) ? `Ejemplo 1800 × 1200 mm → ${Math.round(v)} mm` : "Fórmula no válida"; };
    prev(); b.querySelector("#re-corte").addEventListener("input", prev);
    b.querySelector("#re-clave").addEventListener("input", e=>b.querySelector("#re-nom").textContent=nombrePerfil(e.target.value.trim())||"Clave sin precio en el catálogo");
    ok = ()=>{ const clave=b.querySelector("#re-clave").value.trim(), desc=b.querySelector("#re-desc").value.trim(), corte=b.querySelector("#re-corte").value.trim(), pzs=Math.round(num(b.querySelector("#re-pzs").value));
      if(!clave) throw new Error("Escriba la clave"); if(!formulaOK(corte)) throw new Error("La fórmula de corte no es válida");
      const m = nuevo ? b.querySelector("#re-m").value : r0.m;
      return [x=>{ const o={...(nuevo?{}:x.perfiles[i]), clave, desc:desc||clave, corte, m}; if(!auto) o.pzs=pzs; if(nuevo) x.perfiles.push(o); else x.perfiles[i]=o; },
        `${nuevo?"Agregó":"Cambió"} perfil ${clave} ${desc}: ${auto?"":pzs+" pza × "}${corte}`]; };
    del = ()=>[x=>{ x.perfiles.splice(i,1); }, `Quitó perfil ${r0.clave} ${r0.desc}`];
  }
  else if(k==="ch"){ // herraje Cuprum
    const h0 = nuevo ? {clave:"", desc:"", cant:"2", u:"pza"} : p.herrajes[i], cor=p.tipo==="corrediza";
    b = UI.modal(`<h2>${nuevo?"Agregar herraje":"Herraje "+esc(h0.clave)} · ${esc(p.nombre)}</h2>
      <div class="kv"><label>Clave Cuprum<input id="re-clave" value="${esc(h0.clave)}"></label><label>Descripción<input id="re-desc" value="${esc(h0.desc)}"></label>
      <label>Cantidad (número o fórmula en mm: 2L+2H)<input id="re-cant" class="mono" value="${esc(h0.cant)}"></label>
      <label>Unidad<select id="re-u">${["pza","m","m2","cartucho"].map(o=>`<option value="${o}"${h0.u===o?" selected":""}>${o==="m2"?"m²":o}</option>`).join("")}</select></label>
      ${cor?`<label>Se multiplica<select id="re-base">${Object.entries(BASE).map(([kk,v])=>`<option value="${kk}"${(h0.base||"fija")===kk?" selected":""}>${v}</option>`).join("")}</select></label>`:""}
      <p class="note full" id="re-eq"></p></div>${pieModal(nuevo, !nuevo)}`);
    const eqTxt=()=>{ const cv=b.querySelector("#re-clave").value.trim(), q=(!cv && h0.hid) ? {h:C.HERR.get(String(h0.hid))} : herrajeCuprum(cv); b.querySelector("#re-eq").textContent = q.h ? "Se cotiza con: "+q.h.d : "Esta clave no tiene precio: dé de alta el herraje en Catálogos con la misma clave."; };
    eqTxt(); b.querySelector("#re-clave").addEventListener("input", eqTxt);
    ok = ()=>{ const clave=b.querySelector("#re-clave").value.trim(), desc=b.querySelector("#re-desc").value.trim(), cant=b.querySelector("#re-cant").value.trim(), u=b.querySelector("#re-u").value;
      if(!clave && !h0.hid) throw new Error("Escriba la clave"); if(!formulaOK(cant)) throw new Error("La cantidad no es válida");
      const base = cor ? b.querySelector("#re-base").value : null;
      return [x=>{ const o={...(nuevo?{}:x.herrajes[i]), clave, desc:desc||clave, cant, u}; delete o.estimado; if(clave && o.hid && clave!==h0.clave) delete o.hid; if(cor){ if(base==="fija") delete o.base; else o.base=base; } if(nuevo) x.herrajes.push(o); else x.herrajes[i]=o; },
        `${nuevo?"Agregó":"Cambió"} herraje ${clave} ${desc}: ${cant} ${u}${base&&base!=="fija"?" "+BASE[base]:""}`]; };
    del = ()=>[x=>{ x.herrajes.splice(i,1); }, `Quitó herraje ${h0.clave} ${h0.desc}`];
  }
  else if(k==="cv"){ // vidrio Cuprum
    const v=p.vidrio;
    b = UI.modal(`<h2>Vidrio · ${esc(p.nombre)}</h2><div class="kv"><label>Piezas<input id="re-pzs" type="number" min="1" step="1" value="${v.pzs}" ${p.tipo==="corrediza"?"disabled":""}></label><label>Espesor<input id="re-esp" value="${esc(v.esp||"")}"></label>
      <label>Ancho (mm)<input id="re-L" class="mono" value="${esc(v.L)}"></label><label>Alto (mm)<input id="re-H" class="mono" value="${esc(v.H)}"></label></div>${pieModal(false,false)}`);
    ok = ()=>{ const L=b.querySelector("#re-L").value.trim(), H=b.querySelector("#re-H").value.trim(), pzs=Math.max(1,Math.round(num(b.querySelector("#re-pzs").value))), esp=b.querySelector("#re-esp").value.trim();
      if(!formulaOK(L)||!formulaOK(H)) throw new Error("Fórmula de vidrio no válida");
      return [x=>{ x.vidrio={...x.vidrio, L, H, esp}; if(x.tipo!=="corrediza") x.vidrio.pzs=pzs; }, `Vidrio: ${pzs} pza · ${L} × ${H}`]; };
  }
  else if(k==="ct"){ // traslape corrediza
    b = UI.modal(`<h2>Traslape · ${esc(p.nombre)}</h2><p class="note">Encime entre hojas para calcular el ancho de hoja en configuraciones de más de 2 hojas.</p><div class="kv"><label>t (mm)<input id="re-t" type="number" min="0" step="0.5" value="${p.corrediza.t}"></label></div>${pieModal(false,false)}`);
    ok = ()=>{ const t=num(b.querySelector("#re-t").value); return [x=>{ x.corrediza.t=t; }, `Traslape t = ${t} mm`]; };
  }
  else if(k==="dv"){ // descuentos de vidrio
    const d=C.DB.descVidrio[p.id], campos=Object.keys(d).filter(t=>d[t]&&typeof d[t]==="object").flatMap(t=>hojas(d[t]).map(([kk,v])=>[t+"."+kk,v]));
    b = UI.modal(`<h2>Descuentos de vidrio · ${esc(p.nombre)}</h2><p class="note">Milímetros del borde exterior del cancel al borde del vidrio.</p>
      <div class="kv">${campos.map(([kk,v],j)=>`<label>${esc(kk.toLowerCase().replace(/\./g," · "))}<input type="number" step="0.1" data-dk="${esc(kk)}" value="${v}"></label>`).join("")}</div>${pieModal(false,false)}`);
    ok = ()=>{ const cambios=[...b.querySelectorAll("[data-dk]")].map(x=>[x.dataset.dk, num(x.value)]);
      const dif=cambios.filter(([kk,v])=>kk.split(".").reduce((o,s)=>o[s],d)!==v);
      if(!dif.length) throw new Error("No hay cambios");
      return [x=>{ cambios.forEach(([kk,v])=>{ const ps=kk.split("."), last=ps.pop(); ps.reduce((o,s)=>o[s],x)[last]=v; }); }, "Descuentos de vidrio: "+dif.map(([kk,v])=>kk.toLowerCase()+" = "+v).join(", ")]; };
  }
  b.querySelector("#re-x").onclick = UI.cerrarModal;
  b.querySelector("#re-ok").onclick = ()=>{ let r; try{ r=ok(); }catch(e){ UI.toast(e.message, true); return; } guardar(k, p, r[0], r[1]); };
  const bd=b.querySelector("#re-del"); if(bd && del) bd.onclick = async ()=>{ const [fn,txt]=del(); if(!(await UI.confirmar(txt.replace(/^Quitó/,"¿Quitar")+" de esta receta?","Sí, quitar"))){ editar(k,i); return; } guardar(k, p, fn, txt); };
}
function filaG(g, j){
  return `<div class="re-g" data-j="${j}"><select name="t">${["vertical","horizontal","fijo"].map(o=>`<option${g.t===o?" selected":""}>${o}</option>`).join("")}</select>
    <label>pzas<input name="n" type="number" min="0" step="1" value="${g.n||0}"></label><label>÷<input name="d" type="number" min="1" step="1" value="${g.d||1}"></label>
    <label>largo m<input name="l" type="number" min="0" step="0.01" value="${g.l||0}"></label>${(g.c||[]).length?`<span class="note">si ${esc(g.c.map(condTxt).join(" o "))}</span>`:""}<button class="btn mini danger" type="button" data-gdel aria-label="Quitar corte">×</button></div>`;
}

/* ---------- Eventos ---------- */
$("v-rec").addEventListener("click", async e=>{
  const l=e.target.closest("[data-rl]"); if(l){ st.linea=l.dataset.rl; st.prod=null; pintar(); return; }
  const p=e.target.closest("[data-rp]"); if(p){ st.prod=p.dataset.rp; st.cfg=null; st.ancho=null; pintar(); return; }
  const c=e.target.closest("[data-rc]"); if(c){ st.cfg=c.dataset.rc; pintar(); return; }
  const ed=e.target.closest("[data-ed]"); if(ed){ editar(ed.dataset.ed, +ed.dataset.i); return; }
  if(e.target.closest("[data-cfgval]")){ const p=C.prodById(st.prod), cfg=st.cfg, conf=p.configs.find(c=>c.c===cfg), ya=!!(conf&&conf.validadoF);
    if(!conf) return;
    if(!(await UI.confirmar(ya ? `¿Quitar la validación de ${p.nombre} ${cfg}? Volverá a salir como «por validar» y sus vidrios con «verificar».` : `¿Confirma que revisó ${p.nombre} ${cfg} contra un cancel real (cortes, ancho de hojas, vidrio y herrajes) y todo coincide?`, ya?"Sí, quitar":"Sí, está validada"))) return;
    const f=new Date().toISOString();
    guardar("cp", p, x=>{ const c=(x.configs||[]).find(c=>c.c===cfg); if(!c) throw new Error("No se encontró la configuración "+cfg+" en la receta");
      if(ya){ delete c.validadoF; delete c.validadoPor; } else { c.validadoF=f; c.validadoPor=N.email; } }, ya?`${cfg}: se quitó la validación`:`${cfg}: configuración validada con un cancel real`);
    return; }
  if(e.target.closest("[data-dvval]")){ const p=C.prodById(st.prod), d=C.DB.descVidrio[p.id], ya=!!d.validadoF;
    if(!(await UI.confirmar(ya ? `¿Quitar la validación de los descuentos de vidrio de ${p.nombre}? Sus piezas volverán a salir con «verificar» en el pedido de vidrio.` : `¿Confirma que midió un cancel real de ${p.nombre} y los descuentos de vidrio son correctos? Sus piezas saldrán sin «verificar» en el pedido de vidrio.`, ya?"Sí, quitar":"Sí, están validados"))) return;
    const f=new Date().toISOString();
    guardar("dv", p, x=>{ if(ya){ delete x.validadoF; delete x.validadoPor; } else { x.validadoF=f; x.validadoPor=N.email; } }, ya?"Descuentos de vidrio: se quitó la validación":"Descuentos de vidrio validados con un cancel real");
    return; }
  const r=e.target.closest("[data-r]"); if(!r) return;
  if(r.dataset.r==="cotizar"){ C.st.linea=st.linea; C.elegirProducto(st.prod); C.st.cfg=st.cfg; $("in-w").value=(+st.ancho).toFixed(2); $("in-h").value=(+st.alto).toFixed(2); if(C.ACABADOS.includes(st.acab)) $("in-acab").value=st.acab; window.CATALOGOS.vista("cotizar"); return; }
  if(r.dataset.r==="subir"){ r.disabled=true; r.textContent="Subiendo…";
    try{
      await N.guardarCat("recetas_cuprum", D.fuentes.recetas_cuprum); await N.guardarCat("recetas_scavi", C.SC.recetas);
      await N.guardarCat("descuentos_vidrio", D.fuentes.descuentos_vidrio); await N.guardarCat("mosquiteros", D.fuentes.mosquiteros); await N.guardarCat("equivalencias", D.fuentes.equivalencias);
      D.recetasOrigen="nube"; UI.toast("Recetas subidas a la nube");
    }catch(err){ UI.toast("No se pudieron subir: "+err.message, true); }
    pintar(); }
});
$("v-rec").addEventListener("change", e=>{ const k=e.target.dataset.ej; if(!k) return; if(k==="acab") st.acab=e.target.value; else st[k]=num(e.target.value)>20?num(e.target.value)/1000:num(e.target.value); pintar(); });

window.RECETAS = {pintar, st};
})();
