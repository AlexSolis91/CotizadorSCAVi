(function(){
/* =====================================================================
   Cotizador por líneas — motor y pantalla
   Dos fuentes de recetas:
   · Cuprum (data/recetas_cuprum.json): tablas de descuentos de los manuales Eurovent.
   · SCAVi (data/scavi_cotizador.json, privado): recetas y precios exportados de SCAVi; se calculan
     con la misma lógica que cotizarPartida() de SCAVi.
   ===================================================================== */
const DB = window.__DATOS.rec;
const SC = window.__DATOS.sc;
const ESPEJO = {XO:"OX", XXO:"OXX"}; // misma composición, solo cambia la orientación
Object.values(DB.lineas).flat().forEach(p=>{ if(p.configs) p.configs = p.configs.filter(c=>!ESPEJO[c.c]); });
/* ---------- Mosquitero (regla del usuario): sin, corredizo o fijo, nunca ambos ----------
   Hojas mosquiteras por configuración; OXX, XXX, XXXX no llevan. Puertas corredizas y XX: solo corredizo. */
const MQ = DB.mosquiteros || {hojasPorConfig:{}, kits:{}};
const mosqHojas = code => (MQ.hojasPorConfig||{})[code] || 0;
const MOSQ_TXT = {sin:"Sin mosquitero", corredizo:"Mosquitero corredizo", fijo:"Mosquitero fijo"};
const LINEAS = ["Panorama","Eurovent Classic","Eurovent Premium","Canceles de Baño","Fachadas","Domos","Barandales","Canceles Templados","Espejos"];
const ESTADO = {oficial:"Tabla oficial Cuprum", solucion:"Solución típica Cuprum · cortes calculados", derivada:"Configuración derivada · por validar", validada:"Configuración validada con un cancel real", scavi:"Receta SCAVi"};
/* Estado de una configuración: la solución típica o derivada que el admin validó con un cancel real cuenta como «validada» */
const estadoConf = c => !c ? "" : (c.validadoF && c.estado!=="oficial" && c.estado!=="scavi") ? "validada" : c.estado;
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const mxn = v => "$" + (v||0).toLocaleString("es-MX",{minimumFractionDigits:2,maximumFractionDigits:2});
const m3 = m => (+m).toFixed(3);
const toMM = v => { const n = parseFloat(String(v).replace(",", ".")); if(!isFinite(n)||n<=0) return 0; return Math.round(n < 20 ? n*1000 : n); };
const norm = s => String(s||"").replace(/\s+/g,"").toLowerCase();

/* ---------- Catálogo editable (perfiles, herrajes, vidrios) ----------
   window.__DATOS.cat: listas que se editan en la pantalla Catálogos. Los mapas de abajo se
   reconstruyen en el mismo objeto con cargarCatalogo() cada vez que se guarda un cambio.
   Perfil: precio = por tramo sin IVA → pml = precio / tramo. Vidrio: m2 = lámina / (ancho×alto). */
const PERF = new Map(); const PERF_L = [];
const perfilCat = (clave, acabado) => PERF.get("sinacabado|"+clave) || PERF.get(norm(acabado)+"|"+clave) || null;
const HERR = new Map(); const HERR_CLAVE = new Map();
const VIDRIOS = [];
const ACABADOS = ["Negro","Blanco","Gris Europa","Chocolate","Hueso","Natural Mate"];
const DIAS_VIGENCIA = 365; // la alerta de precio viejo sale al pasar 1 año
const hoyISO = () => { const d=new Date(); return new Date(d.getTime()-d.getTimezoneOffset()*6e4).toISOString().slice(0,10); };
/* Alerta de precio: "pend" por confirmar · "sin" sin precio · "viejo" más de 1 año (según la fecha del precio: la del documento o la de captura) · null confirmado */
function alertaPrecio(x, tipo){
  if(!x) return "sin";
  const tiene = tipo==="perfiles" ? x.precio>0 : tipo==="vidrios" ? (x.m2>0||x.lamina>0) : (x.pu>0||x.ml>0||x.m2>0);
  if(!tiene) return "sin";
  if(x.est==="pend") return "pend";
  const f = Date.parse(x.f||""); if(!isFinite(f) || (Date.now()-f)/864e5 > DIAS_VIGENCIA) return "viejo";
  return null;
}
function cargarCatalogo(){
  const cat = window.__DATOS.cat;
  PERF.clear(); PERF_L.length=0;
  cat.perfiles.forEach(it=>{ const o={...it, tramo:+it.tramo||6.1, item:it}; o.pml=(+it.precio||0)/o.tramo; o._k=norm(it.acabado)+"|"+it.clave;
    if(!PERF.has(o._k) || PERF.get(o._k).inactivo) PERF.set(o._k,o); PERF_L.push(o); });
  HERR.clear(); HERR_CLAVE.clear();
  cat.herrajes.forEach(it=>{ HERR.set(String(it.id), it); if(it.clave && !HERR_CLAVE.has(it.clave)) HERR_CLAVE.set(it.clave, it); });
  cat.vidrios.forEach(v=>{ if(v.lamina>0 && v.ancho>0 && v.alto>0) v.m2 = v.lamina/(v.ancho*v.alto); });
  VIDRIOS.length=0; VIDRIOS.push(...cat.vidrios.slice().sort((a,b)=>a.d.localeCompare(b.d,"es")));
}
cargarCatalogo();

/* ---------- Precios guardados por proyecto ----------
   snap = {p:{"acabado|clave": $/ml}, h:{id:{pu,ml,m2}}, v:{id:$/m²}, f:fecha}. Mientras se calcula una
   partida, los objetos del catálogo toman esos precios y al terminar recuperan los vigentes. */
let SNAP = null;
function conPrecios(snap, fn){
  if(!snap) return fn();
  const back=[]; const pon=(o,k,v)=>{ if(v==null) return; back.push([o,k,o[k]]); o[k]=v; };
  for(const k in snap.p||{}){ const o=PERF.get(k); if(o) pon(o,"pml",snap.p[k]); }
  for(const id in snap.h||{}){ const o=HERR.get(id), s=snap.h[id]; if(o&&s){ pon(o,"pu",s.pu); pon(o,"ml",s.ml); pon(o,"m2",s.m2); } }
  for(const id in snap.v||{}){ const o=VIDRIOS.find(v=>String(v.id)===id); if(o) pon(o,"m2",snap.v[id]); }
  try{ return fn(); } finally { for(let i=back.length-1;i>=0;i--){ const [o,k,v]=back[i]; o[k]=v; } }
}
/* Agrega al snap los precios vigentes de lo que usa la partida y que aún no estaba guardado */
function capturarPrecios(snap, R){
  if(!R || !R.usados) return snap;
  R.usados.p.forEach(k=>{ if(!(k in snap.p)){ const o=PERF.get(k); if(o) snap.p[k]=o.pml; } });
  R.usados.h.forEach(id=>{ if(!(id in snap.h)){ const o=HERR.get(id); if(o) snap.h[id]={pu:o.pu||0, ml:o.ml||0, m2:o.m2||0}; } });
  R.usados.v.forEach(id=>{ if(!(id in snap.v)){ const o=VIDRIOS.find(v=>String(v.id)===id); if(o) snap.v[id]=o.m2||0; } });
  return snap;
}
/* Cuántos precios guardados ya no coinciden con el catálogo vigente */
function preciosCambiados(snap){
  if(!snap) return 0; let n=0; const dif=(a,b)=>Math.abs((+a||0)-(+b||0))>0.005;
  for(const k in snap.p||{}){ const o=PERF.get(k); if(o && dif(o.pml,snap.p[k])) n++; }
  for(const id in snap.h||{}){ const o=HERR.get(id), s=snap.h[id]; if(o && (dif(o.pu,s.pu)||dif(o.ml,s.ml)||dif(o.m2,s.m2))) n++; }
  for(const id in snap.v||{}){ const o=VIDRIOS.find(v=>String(v.id)===id); if(o && dif(o.m2,snap.v[id])) n++; }
  return n;
}

/* ---------- Productos ---------- */
const SCP = SC.recetas.map(r=>({id:r.id, nombre:r.nombre, tipo:"scavi", fuente:"scavi", src:r, configs:r.configs.map(c=>({c:c.tipo, estado:"scavi"}))}));
const REEMPLAZADOS = new Set(["cl-f35","cl-f70","cl-f140"]); // ahora vienen de SCAVi (módulos, Duovent, zoclos)
const prods = l => SCP.filter(p=>p.src.linea===l).concat((DB.lineas[l]||[]).filter(p=>!REEMPLAZADOS.has(p.id) && !p.oculto));
const prodById = id => Object.values(DB.lineas).flat().concat(SCP).find(p=>p.id===id);
const st = {linea:"Panorama", prod:null, cfg:null, sel:null, selRow:null, subs:{}, conds:{}, lados:{}, extras:[], opc:{}};

/* ---------- Dibujo de una configuración ---------- */
function dib(p, cfg){
  if(p.tipo!=="scavi") return {code:cfg, tipo:p.tipo};
  const s = String(cfg).toUpperCase().replace(/\s+/g,"");
  if(/^[OXF]+$/.test(s)) return {code:s.replace(/F/g,"O"), tipo:s.includes("X")?"corrediza":"fijo"};
  const m = String(cfg).match(/(\d+)\s*MODULO/i); if(m) return {code:"O".repeat(Math.min(+m[1],20)), tipo:"fijo"};
  if(/DOBLE/i.test(cfg)) return {code:"AA", tipo:"puerta"};
  if(/PUERTA|INDIVIDUAL/i.test(cfg)) return {code:"A", tipo:"puerta"};
  return {code:"O", tipo:"fijo"};
}

/* ---------- Condiciones (misma semántica que SCAVi) ---------- */
const COND_CON_SIN=["CON_ZOCLO_INF","CON_ZOCLO_SUP","CON_ESCALONADO_VERT","CON_ESCALONADO_SUP","CON_COMERCIAL","CON_RESIDENCIAL","CON_RESIDENCIAL_Z6","CON_RESIDENCIAL_Z10","CON_DUELA_50","CON_DUELA_50_2C","CON_DUELA_1C","CON_DUELA_2C","CON_LOUVER","CON_LOUVER_50","CON_INTERMEDIO_1H","CON_INTERMEDIO_2H","CON_INTERMEDIO_4_1H","CON_INTERMEDIO_4_2H"];
const COND_TXT={CON_ZOCLO_INF:"Zoclo inferior",CON_ZOCLO_SUP:"Zoclo superior",CON_ESCALONADO_VERT:"Escalonado vertical",CON_ESCALONADO_SUP:"Escalonado superior",
  CON_MOSQUITERO_CORREDIZO:"Mosquitero corredizo",CON_MOSQUITERO_FIJO:"Mosquitero fijo",CON_MOSQUITERO:"Mosquitero",CON_DUELA_HORIZONTAL:"Duela horizontal",
  CON_DUELA_VERTICAL:"Duela vertical",CON_COMERCIAL:"Comercial",CON_RESIDENCIAL:"Residencial",CON_RESIDENCIAL_Z6:"Residencial zoclo 6\"",CON_RESIDENCIAL_Z10:"Residencial zoclo 10\"",
  CON_LOUVER:"Louver",CON_INTERMEDIO_1H:"Intermedio",CON_DUELA_1C:"Duela 1 cara"};
function activas(c){
  const set=new Set(["SIEMPRE"]);
  Object.keys(c).forEach(k=>{ if(c[k]) set.add(k); });
  if(c.CON_MOSQUITERO||c.CON_MOSQUITERO_FIJO||c.CON_MOSQUITERO_CORREDIZO) set.add("CON_MOSQUITERO"); else set.add("SIN_MOSQUITERO");
  COND_CON_SIN.forEach(id=>{ if(!c[id]) set.add(id.replace("CON_","SIN_")); });
  return set;
}
function condsSCAVi(c){
  const s=new Set();
  c.perfiles.forEach(cp=>cp.g.forEach(g=>(g.c||[]).forEach(x=>s.add(x))));
  c.herrajes.forEach(h=>["c","cq","cv","ch","cm"].forEach(k=>h[k]&&s.add(h[k])));
  return new Set([...s].map(x=>x.toUpperCase().replace(/^SIN_/,"CON_")));
}
const esPuerta = p => /puerta/i.test(p.tipo==="scavi" ? p.src.nombre : p.nombre);
function mosqTipos(p, cfg){
  if(p.tipo==="puertaOpc" || p.tipo==="espejoOpc") return [];
  const d = dib(p, cfg), corr = p.tipo==="scavi" ? d.tipo==="corrediza" : p.tipo==="corrediza";
  let t = [];
  if(p.tipo==="scavi"){
    const c = p.src.configs.find(x=>x.tipo===cfg); if(!c) return [];
    const s = condsSCAVi(c);
    if(s.has("CON_MOSQUITERO_CORREDIZO")) t.push("corredizo");
    if(s.has("CON_MOSQUITERO_FIJO")) t.push("fijo");
    if(!t.length && s.has("CON_MOSQUITERO")) t.push(corr ? "corredizo" : "fijo");
  } else {
    const cf = (p.configs||[]).find(c=>c.c===cfg), k = (MQ.kits||{})[p.id] || {};
    // OXX/XXX en riel triple no tienen carril para el mosquitero: solo si la serie tiene el armado con adaptador de riel (S-150)
    if(cf && cf.sinMosquitero) return cf.mosqAdaptador && corr && k.corredizoAdaptador ? ["corredizo"] : [];
    const opc = p.perfiles.concat(p.herrajes||[]).some(r=>r.opcional==="mosquitero");
    if(!corr) return opc ? ["fijo"] : [];
    if(k.corredizo || opc) t.push("corredizo");
    if(k.fijo) t.push("fijo");
  }
  if(!corr) return t;
  if(!mosqHojas(d.code)) return [];
  if(esPuerta(p) || d.code==="XX") t = t.filter(x=>x!=="fijo");
  return t;
}
/* Cierres embutidos (usuario, 2026-12-01), por grupo de hojas corredizas juntas:
   1 hoja → 1 (XOX, XOOX) · junto a un fijo por un solo lado → 1: la hoja que cierra arrastra a las traslapadas (OXX, XXO, OXXX)
   de muro a muro → 2, la primera y la última (XX, XXX, XXXX) · entre dos fijos → 2, abren en direcciones distintas (OXXO, OOXXXXOO).
   La contra y gancho va 1 por cierre. */
/* Brazo de fricción según la medida (usuario, 2026-12-01): hay de 10" a 48". Proyección: por el alto de la ventana;
   batiente: por el ancho de la hoja. Se usa el más chico que mida al menos 55% de esa medida (regla de fabricantes:
   un brazo de 410 mm sirve hasta ~750 mm). Receta: {brazo:"H"|"W", cant}. */
function elegirBrazo(h, L, H, hojas){
  const med = h.brazo==="W" ? L/(hojas||1) : H, need = 0.55*med;
  const bs = [...HERR.values()].filter(x=>!x.inactivo).map(x=>({x, n:parseInt((String(x.d).match(/^BRAZO DE FRICCI[OÓ]N\s+(\d+)\s*"/i)||[])[1])})).filter(b=>b.n>0).sort((a,b)=>a.n-b.n);
  if(!bs.length) return h;
  const b = bs.find(b=>b.n*25.4 >= need) || bs[bs.length-1];
  return {...h, hid:String(b.x.id), clave:b.x.clave||"", desc:`Brazo de fricción ${b.n}" (${h.brazo==="W"?"ancho de hoja":"alto"} ${Math.round(med)} mm)`};
}
/* Ancho de cada hoja (usuario, 2026-12-02): en XOX las dos corredizas se ocultan detrás del fijo central,
   así que cada corrediza mide 1/4 y el fijo 1/2. En las demás configuraciones todas las hojas miden lo mismo. */
const fracHojas = code => code==="XOX" ? [1/4, 1/2, 1/4] : [...code].map(()=>1/code.length);
const posHojas = code => fracHojas(code).reduce((a,f)=>a.concat(a[a.length-1]+f), [0]);
const anchoMosq = (code, suma) => suma*fracHojas(code)[Math.max(0, code.indexOf("X"))];   // hoja mosquitera = hoja corrediza
function nCierres(code){
  const c = String(code||"").toUpperCase().replace(/[^XO]/g,""); let tot = 0;
  c.replace(/X+/g, (run, i)=>{ const fi = i>0, fd = i+run.length < c.length; tot += run.length===1 ? 1 : (fi!==fd ? 1 : 2); return run; });
  return tot || 1;
}
function tipoMosq(conds, mt){
  const t = conds.CON_MOSQUITERO_FIJO ? "fijo" : conds.CON_MOSQUITERO_CORREDIZO ? "corredizo" : conds.CON_MOSQUITERO ? (mt.includes("corredizo") ? "corredizo" : mt[0]) : "sin";
  return mt.includes(t) ? t : "sin";
}
function condsMosq(conds, tm){
  const c = {...conds}; delete c.CON_MOSQUITERO; delete c.CON_MOSQUITERO_FIJO; delete c.CON_MOSQUITERO_CORREDIZO;
  if(tm==="corredizo") c.CON_MOSQUITERO_CORREDIZO = true; else if(tm==="fijo") c.CON_MOSQUITERO_FIJO = true;
  return c;
}
function condsDeConfig(p, cfg){
  if(p.tipo!=="scavi") return [];
  const c = p.src.configs.find(x=>x.tipo===cfg); if(!c) return [];
  const base=condsSCAVi(c);
  [...base].forEach(x=>{ if(/MOSQUITERO/.test(x)) base.delete(x); }); // el mosquitero va en su propio selector
  const vid = VIDRIOS.find(v=>String(v.id)===$("in-vid").value);
  if(fijoFamilia(p, cfg, vid ? vid.tipo : "SENCILLO")) ["CON_ZOCLO_INF","CON_ZOCLO_SUP","CON_ESCALONADO_VERT","CON_ESCALONADO_SUP"].forEach(c=>base.delete(c));
  return [...base].sort();
}

/* ---------- Modelo de fijo por lados (reglas del usuario) ----------
   Estándar: bolsa superior, bolsa en los dos laterales (los que pegan al muro), escalonado + junquillo inferior.
   Cada lado puede ser Bolsa, Escalonado + junquillo (mismo corte) o, arriba/abajo, Zoclo + 2 junquillos.
   Los perfiles cambian con el vidrio (sencillo / Duovent) según la receta SCAVi. Intermedios y tapas se respetan. */
const LADOS = ["sup","izq","der","inf"];
const LADO_TXT = {sup:"Superior", inf:"Inferior", izq:"Lateral izquierdo", der:"Lateral derecho"};
// "ninguno": el lado no lleva perfil propio porque lo da otro elemento (p. ej. el barco de bolsa que rodea fijo + hojas)
const TIPO_TXT = {bolsa:"Bolsa", escalonado:"Escalonado + junquillo", zoclo:"Zoclo + 2 junquillos", ninguno:"Sin perfil (lo da el marco)", marco:"Marco perimetral del combinado"};
const LADOS_STD = {sup:"bolsa", izq:"bolsa", der:"bolsa", inf:"escalonado"};
const up = s => String(s||"").toUpperCase().trim();
const gc = g => (g.c||[]).map(up);
function fijoFamilia(p, cfgName, tv){
  if(!p || p.tipo!=="scavi") return null;
  const cfg = p.src.configs.find(c=>c.tipo===cfgName);
  if(!cfg || dib(p,cfgName).tipo!=="fijo") return null;
  const ps = cfg.perfiles.filter(cp=>!cp.tv || cp.tv===tv);
  const esZ = cp => cp.g.length && cp.g.every(g=>gc(g).some(c=>c.startsWith("CON_ZOCLO")));
  const bolsa = ps.find(cp=>/^BOLSA/.test(up(cp.n)));
  const esc = ps.find(cp=>/^ESCALONADO/.test(up(cp.n)));
  const junqs = ps.filter(cp=>/^JUNQUILLO/.test(up(cp.n)));
  const jun = junqs.find(cp=>!esZ(cp)), jz = junqs.find(esZ);
  const zoc = ps.find(cp=>/^ZOCLO/.test(up(cp.n)));
  if(!bolsa || !esc || !jun) return null;
  const spec = (cp, re) => { const g = cp && (cp.g.find(g=>g.t==="horizontal" && gc(g).some(c=>re.test(c))) || cp.g.find(g=>g.t==="horizontal" && !gc(g).length)); return g ? {n:g.n||1, d:g.d||1} : {n:1, d:1}; };
  return {cfg, bolsa, esc, jun, zoc: zoc&&jz ? zoc : null, jz: zoc&&jz ? jz : null,
          hEsc: spec(esc,/SIN_ZOCLO_INF/), hZoc: spec(zoc,/CON_ZOCLO/), hJz: spec(jz,/CON_ZOCLO/)};
}
function ladosValidos(F, lados){
  const l = {...LADOS_STD, ...(lados||{})};
  LADOS.forEach(k=>{ if(l[k]==="zoclo" && (!F.zoc || (k!=="sup" && k!=="inf"))) l[k] = LADOS_STD[k]; });
  return l;
}
function condsFijo(act, l){
  const s = new Set([...act].filter(c=>!/_(ZOCLO_INF|ZOCLO_SUP|ESCALONADO_VERT|ESCALONADO_SUP)$/.test(c)));
  const pon = (id, on) => s.add((on?"CON_":"SIN_")+id);
  pon("ZOCLO_INF", l.inf==="zoclo"); pon("ZOCLO_SUP", l.sup==="zoclo");
  pon("ESCALONADO_VERT", l.izq==="escalonado" || l.der==="escalonado"); pon("ESCALONADO_SUP", l.sup==="escalonado");
  return s;
}
function filasFijo(F, l, W, H, p){
  const rows = [];
  const fila = (cp, lado, cortes, acomp) => ({key:`${p.id}:lado:${lado}:${acomp?"j":"p"}`, clave:cp.clave, desc:cp.n, sufijo:LADO_TXT[lado], cortes,
    m:"f-"+lado, lado, acomp, claveReceta:cp.clave, alt:[], formula:cortes.map(c=>`${c.n}×${lado==="izq"||lado==="der"?"alto":"ancho"}${c.d>1?"/"+c.d:""}`).join(" + ")});
  LADOS.forEach(lado=>{
    const horiz = lado==="sup" || lado==="inf", largo = horiz ? W : H, tipo = l[lado];
    if(tipo==="bolsa") rows.push(fila(F.bolsa, lado, [{n:1, len:largo, d:1}]));
    else if(tipo==="escalonado"){
      const s = horiz ? F.hEsc : {n:1, d:1}, c = [{n:s.n, len:largo/s.d, d:s.d}];
      rows.push(fila(F.esc, lado, c)); rows.push(fila(F.jun, lado, c.map(x=>({...x})), "escalonado"));
    } else if(tipo==="zoclo"){
      rows.push(fila(F.zoc, lado, [{n:F.hZoc.n, len:W/F.hZoc.d, d:F.hZoc.d}]));
      rows.push(fila(F.jz, lado, [{n:F.hJz.n, len:W/F.hJz.d, d:F.hJz.d}], "zoclo"));
    }
  });
  return rows;
}
// Grupos de bolsa que NO son laterales ni superior (intermedios, travesaños)
function restoBolsa(b){
  const gs = b.g.map(g=>({...g}));
  const iL = gs.findIndex(g=>g.t==="vertical" && gc(g).includes("SIN_ESCALONADO_VERT"));
  if(iL>=0) gs.splice(iL,1); else { const u = gs.find(g=>g.t==="vertical" && !gc(g).length && g.n>=2); if(u) u.n -= 2; }
  const iS = gs.findIndex(g=>g.t==="horizontal" && gc(g).some(c=>c==="SIN_ESCALONADO_SUP" || c==="SIN_ZOCLO_SUP"));
  if(iS>=0) gs.splice(iS,1); else { const u = gs.find(g=>g.t==="horizontal" && !gc(g).length && g.n>=1); if(u) u.n -= 1; }
  return gs.filter(g=>!gc(g).some(c=>/ZOCLO|ESCALONADO/.test(c)));
}

/* ---------- Fórmulas de los manuales Cuprum: L, H en mm ---------- */
function evalF(expr, L, H){
  let s = String(expr).replace(/\s+/g,"").replace(/H1/g,"H");
  if(!/^[0-9LH+\-*/().]+$/.test(s)) return NaN;
  s = s.replace(/(\d)([LH(])/g,"$1*$2").replace(/\)([\dLH(])/g,")*$1");
  try { return Function("L","H","return ("+s+")")(L,H); } catch(e){ return NaN; }
}
/* Condición por medida de una fila de receta: "H<500", "H>=500", "L>1200"… (mm). Sin condición = siempre. */
function cumpleSi(si, L, H){
  if(!si) return true;
  const m = String(si).replace(/\s+/g,"").match(/^([LH])(<=|>=|<|>|=)(\d+(?:\.\d+)?)$/); if(!m) return true;
  const v = m[1]==="L" ? L : H, n = +m[3];
  return m[2]==="<" ? v<n : m[2]==="<=" ? v<=n : m[2]===">" ? v>n : m[2]===">=" ? v>=n : v===n;
}
function lineal(expr){ const c = evalF(expr,0,0); return {c, a:evalF(expr,1,0)-c, b:evalF(expr,0,1)-c}; }

/* ---------- Receta Cuprum ---------- */
/* Variante Duovent de una receta Cuprum (datos de las recetas SCAVi):
   perfiles de doble vidrio, herrajes DV y separador por perímetro de cada vidrio */
/* Consumibles generales de toda receta Cuprum (regla del usuario, igual que en SCAVi):
   recetas_cuprum.consumibles = [{id (herraje del catálogo), desc, mV (×alto), mH (×ancho)}] → metros lineales
   porAcabado: {Negro:id, Blanco:id, Hueso:id} elige el herraje según el acabado del aluminio; si el acabado no está, usa id */
function recetaCuprum(p, code, L, H, tm, lados, tv, acab, opc){
  return consumibles(recetaCuprum0(p, code, L, H, tm, lados, tv, opc), L, H, acab);
}
function consumibles(out, L, H, acab){
  (DB.consumibles||[]).forEach(c0=>{
    const pa = c0.porAcabado && Object.entries(c0.porAcabado).find(([a])=>norm(a)===norm(acab||""));
    const c = pa ? {...c0, id:pa[1], desc:`${c0.desc} ${pa[0].toLowerCase()}`} : c0.porAcabado ? {...c0, desc:`Silicón transparente (interior · no hay sellador ${String(acab||"").toLowerCase()})`} : c0;
    const sh = HERR.get(String(c.id)), ml = ((c.mV||0)*H + (c.mH||0)*L)/1000;
    if(!(ml>0)) return;
    const pu = sh ? (+sh.ml||0) : 0, u = sh && sh.compra ? (sh.compra.u||"pza") : "", nC = sh && sh.compra && sh.compra.rinde>0 ? ml/sh.compra.rinde : 0,
      compra = nC ? ` (≈ ${nC.toFixed(2)} ${u}${nC>1?(/[aeiou]$/i.test(u)?"s":"es"):""})` : "";
    out.herrajes.push({clave:(sh&&sh.clave)||"", desc:(c.desc||"Consumible")+(sh?" → "+sh.d:""), hid:sh?String(sh.id):"cons:"+c.id, qty:{ml},
      cantTxt:ml.toFixed(2)+" m"+compra, formula:[c.mV?`${c.mV}×H`:"", c.mH?`${c.mH}×L`:""].filter(Boolean).join(" + "), puTxt:mxn(pu)+"/m", imp:ml*pu,
      tags:["consumible"].concat(sh?[]:["sin precio"])});
  });
  return out;
}
function recetaCuprum0(p, code, L, H, tm, lados, tv, opc){
  const out = recetaCuprumBase(p, code, L, H, tm && tm!=="sin", lados, opc);
  if(p.tipo==="corrediza" && tm && tm!=="sin") kitMosquitero(out, p, code, L, H, tm);
  if(tv!=="DUOVENT") return out;
  const dv = p.duovent;
  if(!dv){ out.notas.unshift("Esta serie no tiene perfiles Duovent en los datos: se cotiza con perfiles de vidrio sencillo y sin separador."); out.sinDV = true; return out; }
  out.perfiles.forEach(r=>{ const m = dv.perfiles[r.clave]; if(m){ r.clave = m.clave; r.desc = m.desc; r.dv = true; } });
  const v = out.vidrio, n = code.length;
  dv.herrajes.forEach(h=>{
    const sh = HERR.get(String(h.scaviId)); let cant;
    if(h.porVidrio) cant = h.porVidrio * v.pzs;
    else { const q = lineal(h.cant), fH = (h.base==="hoja" && p.tipo==="corrediza") ? n/2 : 1; cant = (q.a*L + q.b*H*fH + q.c)/1000; }
    const pu = sh ? (h.u==="m" ? sh.ml : sh.pu) : 0;
    out.herrajes.push({clave:(sh&&sh.clave)||h.clave, desc:h.desc+(sh?" → "+sh.d:""), hid:sh?String(sh.id):"dv:"+h.clave, qty:h.u==="m"?{ml:cant}:{pz:cant},
      cantTxt:(h.u==="m"?cant.toFixed(2):cant)+" "+h.u, formula:h.porVidrio?`${h.porVidrio} por vidrio`:h.cant, puTxt:mxn(pu)+"/"+h.u, imp:cant*pu, tags:["duovent"].concat(sh?[]:["sin precio"])});
  });
  const ml = (v.piezas || [{n:v.pzs, w:v.w, h:v.h}]).reduce((a,x)=>a + x.n*2*(x.w + x.h), 0);
  out.herrajes.push({clave:"SEP "+dv.sep.tipo, desc:`Separador Duovent ${dv.sep.tipo}`, hid:"sep:"+dv.sep.tipo, qty:{ml}, cantTxt:ml.toFixed(2)+" m",
    formula:`${v.pzs} vidrio(s) × 2 × (ancho + alto)`, puTxt:mxn(dv.sep.pu)+"/m", imp:ml*dv.sep.pu, tags:["duovent"]});
  return out;
}
/* Kit de mosquitero (data/mosquiteros.json): lo de la hoja se multiplica por las hojas mosquiteras; lo del cancel va una vez */
/* Mosquitero corredizo con adaptador de riel (usuario, 2026-12-17; S-150 OXX/XXX en riel triple): 2 perímetros de adaptador
   (4 horizontales al ancho + 4 verticales al alto, corte a 45°, sin descuento) dan un carril a cada hoja mosquitera;
   cada hoja mide 1/n del ancho del cancel (n = hojas del cancel) y va al alto total. */
function kitMosquitero(out, p, code, L, H, tm){
  const conf = (p.configs||[]).find(c=>c.c===code) || {}, ks = (MQ.kits||{})[p.id] || {}, kAd = conf.mosqAdaptador && tm==="corredizo" ? ks.corredizoAdaptador : null;
  const k = kAd || ks[tm]; if(!k) return;
  const n = code.length, hojas = kAd ? (+conf.mosqAdaptador.hojas || 2) : mosqHojas(code), t = (p.corrediza && p.corrediza.t) || 0, wH = kAd ? L/n : anchoMosq(code, L + (n-2)*t);
  (k.cambios||[]).forEach(c=>out.perfiles.forEach(r=>{ if(r.clave===c.de){ r.clave=c.a; r.desc=c.desc+" (lleva mosquitero)"; } }));
  const perfil = (x, i, donde) => {
    const cortes=[], f=[];
    if(donde==="hoja"){ if(x.h){ cortes.push({n:x.h*hojas, len:wH/1000}); f.push(`${x.h}×ancho de hoja`); } if(x.v){ cortes.push({n:x.v*hojas, len:H/1000}); f.push(`${x.v}×H`); } }
    else { if(x.h){ cortes.push({n:x.h, len:L/1000}); f.push(`${x.h}×L`); } if(x.v){ cortes.push({n:x.v, len:H/1000}); f.push(`${x.v}×H`); } }
    out.perfiles.push({clave:x.clave, desc:x.desc, m:"mosq", key:`${p.id}:mosq:${donde}:${i}`, cortes, calc:true, estimado:!!x.estimado, base:x,
      formula:(donde==="hoja" ? `${hojas} hoja(s) mosquitera(s) × (${f.join(" + ")})` : f.join(" + "))});
  };
  (k.perfilesCancel||[]).forEach((x,i)=>perfil(x,i,"cancel"));
  (k.perfilesHoja||[]).forEach((x,i)=>perfil(x,i,"hoja"));
  const herraje = (x, mult) => {
    const sh = HERR.get(String(x.id));
    if(!sh){ out.herrajes.push({clave:"", desc:"Herraje de mosquitero no encontrado ("+x.id+")", cantTxt:"—", puTxt:"—", imp:0, tags:["mosquitero","sin precio"]}); return; }
    const qty={}, cant=[], pu=[], f=[]; let imp=0;
    if(x.q){ const q=x.q*mult; qty.pz=q; cant.push(q+" pza"); pu.push(mxn(sh.pu)+"/pza"); imp+=q*sh.pu; f.push(`${x.q} pza`); }
    if(x.mV||x.mH||x.mW){ const ml=((x.mV||0)*H + (x.mH||0)*L + (x.mW||0)*wH)/1000*mult; qty.ml=ml; cant.push(ml.toFixed(2)+" ml"); pu.push(mxn(sh.ml)+"/ml"); imp+=ml*sh.ml; f.push([x.mV?`${x.mV}×H`:"", x.mW?`${x.mW}×ancho de hoja`:"", x.mH?`${x.mH}×L`:""].filter(Boolean).join(" + ")); }
    if(x.perim){ const q = x.perim*Math.ceil(2*(L+H)/400 - 1e-9); qty.pz=(qty.pz||0)+q; cant.push(q+" pza"); pu.push(mxn(sh.pu)+"/pza"); imp+=q*sh.pu; f.push(`${x.perim} perímetro(s) × 1 cada 40 cm de 2×(L+H)`); }
    if(x.tela){ const m2=(wH/1000)*(H/1000)*mult; qty.m2=m2; cant.push(m2.toFixed(2)+" m²"); pu.push(mxn(sh.m2)+"/m²"); imp+=m2*sh.m2; f.push("ancho de hoja × H"); }
    out.herrajes.push({clave:sh.clave, desc:sh.d+(x.cu?" · Cuprum "+x.cu:""), hid:String(sh.id), qty, cantTxt:cant.join(" + "), puTxt:pu.join(" + "), imp, tags:["mosquitero"].concat(x.estimado?["estimado"]:[]),
      formula:(mult>1 ? `${mult} hojas × ` : "") + f.join(" + ")});
  };
  (k.herrajesHoja||[]).forEach(x=>herraje(x, hojas));
  (k.herrajesCancel||[]).forEach(x=>herraje(x, 1));
  out.notas.push(kAd ? `Mosquitero corredizo con adaptador de riel: ${hojas} hojas mosquiteras de L/${n} × H, cada una en su propio carril (2 perímetros de adaptador).`
    : `Mosquitero ${tm}: ${hojas} hoja(s) mosquitera(s); cantidades de las tablas de accesorios Cuprum; cortes de la hoja mosquitera calculados (por validar).`);
}
/* Herrajes con opciones (usuario, 2026-12-17): la fila de la receta trae «opciones» y se elige en el detalle de la partida
   (p. ej. varilla del multipunto de 2 o de 4 puntos; estiradera F-702 sí o no). La elección queda en opc.hop[clave de la receta].
   Una opción puede traer «con»: otros herrajes de la receta que cambian junto con ella ({clave de la receta: {hid, clave, desc}}). */
function conOpcion(h, opc){
  const hop = (opc && opc.hop) || {};
  // herraje relacionado con la opción elegida en otra fila
  let r = h;
  (window.__RC_OPC||[]).forEach(o=>{ const i = hop[o.clave] ?? o.def ?? 0, c = o.opciones[i] && o.opciones[i].con && o.opciones[i].con[h.clave]; if(c) r = {...r, ...c, relTxt:true}; });
  if(!h.opciones || !h.opciones.length) return r;
  const i = Math.min(h.opciones.length-1, Math.max(0, +(hop[h.clave] ?? h.def ?? 0))), o = h.opciones[i];
  return {...h, hid:o.hid, clave:o.clave||"", desc:o.desc, cant:o.cant||h.cant, ninguno:!!o.ninguno, hopKey:h.clave, hopIdx:i, hopOps:h.opciones};
}
function filaOpcion(row, h){
  if(!h.hopKey) return row;
  Object.assign(row, {hopKey:h.hopKey, hopIdx:h.hopIdx, hopOps:h.hopOps});
  if(h.ninguno) Object.assign(row, {hid:"", clave:"", qty:{pz:0}, cantTxt:"—", puTxt:"—", imp:0, formula:"", tags:["no incluido"]});
  return row;
}
function recetaCuprumBase(p, code, L, H, mosq, lados, opc){
  window.__RC_OPC = (p.herrajes||[]).filter(h=>h.opciones && h.opciones.some(o=>o.con));
  const hOp = h => conOpcion(h, opc), hRow = (h, row) => filaOpcion(row, h);
  const out = {perfiles:[], herrajes:[], notas:[]};
  const conf = p.configs.find(c=>c.c===code) || p.configs[0];
  out.estado = estadoConf(conf);
  // Jaladero según el alto total del cancel (usuario, 2026-12-17): más de 2.80 m estiradera F-702, si no manilla; nunca ambos
  const J = p.jaladeroAlto, jalOk = r => !J || (r.clave===J.alto ? H>J.limite : r.clave===J.bajo ? H<=J.limite : true);
  const usar = r => (!r.opcional || (r.opcional==="mosquitero" && mosq)) && cumpleSi(r.si, L, H) && jalOk(r);
  const fila = (r,i,pzs,mm,f,calc)=>({...r, key:p.id+":"+i, cortes:[{n:pzs,len:mm/1000}], formula:f, calc, base:r});
  if(p.tipo!=="corrediza"){
    // Fijo Cuprum con bolsa/escalonado/junquillo: mismo modelo por lados que los fijos SCAVi
    const fb=p.tipo==="fijo" && p.perfiles.find(r=>/^bolsa/i.test(r.desc)&&r.m==="lat"), fs=p.tipo==="fijo" && p.perfiles.find(r=>/^bolsa/i.test(r.desc)&&r.m==="sup"),
          fe=p.perfiles.find(r=>/^escalonado/i.test(r.desc)), fj=p.perfiles.find(r=>/^junquillo/i.test(r.desc));
    if(fb && fs && fe && fj){
      const l = {...LADOS_STD, ...(lados||{})}; LADOS.forEach(k=>{ if(l[k]==="zoclo") l[k]=LADOS_STD[k]; });
      out.fijo = {lados:l, zoclo:false};
      LADOS.forEach(lado=>{
        const horiz = lado==="sup"||lado==="inf", fx = horiz ? fs.corte : fb.corte, mm = evalF(fx,L,H);
        const fila2 = (r, acomp) => ({clave:r.clave, desc:r.desc, sufijo:LADO_TXT[lado], key:`${p.id}:lado:${lado}:${acomp?"j":"p"}`, cortes:[{n:1,len:mm/1000}], formula:fx, m:"f-"+lado, lado, acomp, alt:[], base:r});
        if(l[lado]==="bolsa") out.perfiles.push(fila2(fb));
        else { out.perfiles.push(fila2(fe)); out.perfiles.push(fila2(fj,"escalonado")); }
      });
      const v=p.vidrio; out.vidrio={pzs:v.pzs, w:evalF(v.L,L,H)/1000, h:evalF(v.H,L,H)/1000, fL:v.L, fH:v.H};
      p.herrajes.filter(usar).map(hOp).forEach(h=>out.herrajes.push(hRow(h, herrajeCuprum(h,L,H,1,1,false))));
      return out;
    }
    p.perfiles.forEach((r,i)=>{ if(usar(r)) out.perfiles.push(fila(r,i,r.pzs,evalF(r.corte,L,H),r.corte,false)); });
    const v=p.vidrio; out.vidrio={pzs:v.pzs, w:evalF(v.L,L,H)/1000, h:evalF(v.H,L,H)/1000, fL:v.L, fH:v.H};
    // Regla de bisagras (usuario): por hoja, 2 hasta 2.64 m², 3 si supera 2.64 m², 4 si supera 3 m²
    const hojas=code.length, areaHoja=(L/1000/hojas)*(H/1000), nBis = areaHoja>3?4 : areaHoja>2.64?3 : 2;
    p.herrajes.filter(usar).map(hOp).forEach(h0=>{
      const h = h0.brazo ? elegirBrazo(h0, L, H, hojas) : h0;
      const bis = p.tipo==="puerta" && /bisagra/i.test(h.desc);
      out.herrajes.push(hRow(h0, herrajeCuprum(bis ? {...h, cant:String(nBis*hojas), estimado:false, desc:`${h.desc} · ${nBis} por hoja (${areaHoja.toFixed(2)} m²)`} : h, L,H,1,1,false)));
    });
    return out;
  }
  const n=code.length, nX=[...code].filter(c=>c==="X").length;
  // Adaptador OXXO (usuario): solo donde dos hojas corredizas cierran al centro (OXXO, OOXXOO, XXXX, XXX-XXX, OXXXXO…)
  const meet = (n>2 && n%2===0 && code===[...code].reverse().join("") && code[n/2-1]==="X" && code[n/2]==="X") ? 1 : 0;
  const juntas=n-1-meet, t=p.corrediza.t;
  const rowH = p.perfiles.find(r=>r.rol==="hojaH"), aOff = evalF(rowH.corte,0,0), esXX = n===2;
  // hoja = (L − 2 jambas + (n−1) traslapes) ÷ n; de la tabla XX: 2 jambas = t − 2·aOff  →  (L + (n−2)·t + 2·aOff) ÷ n
  const suma = L + (n-2)*t + 2*aOff, esXOX = code==="XOX", fr = fracHojas(code);
  const W = suma/n, wX = suma*fr[0], wF = suma*(fr[1]||0);   // en XOX: wX corrediza, wF fijo central
  const fSuma = `(L+${n-2}·t${aOff? (aOff>0?"+":"")+2*aOff : ""})`;
  const fW = esXX ? rowH.corte : `(L+${n-2}·t${aOff? (aOff>0?"+":"")+2*aOff : ""})/${n}`;
  const nMosq = mosqHojas(code);
  p.perfiles.forEach((r,i)=>{
    if(!usar(r)) return;
    let pzs=r.pzs, mm=evalF(r.corte,L,H), f=r.corte, calc=false;
    if(r.rol==="hojaH"){ pzs=2*n; mm=W; f=fW; calc=!esXX; }
    else if(r.rol==="hojaV"){ pzs=2*n; calc=!esXX; }
    else if(r.rol==="cerco"){ pzs=2+2*meet; calc=!!meet; }
    else if(r.rol==="traslape"){ pzs=2*juntas; calc=!esXX; }
    else if(r.rol==="mosqH"){ pzs=2*nMosq; mm=anchoMosq(code,suma)-aOff+evalF(r.corte,0,0); calc=!esXX; f=esXX?r.corte:"hoja + ("+(evalF(r.corte,0,0)-aOff)+")"; }
    else if(r.rol==="mosqV"){ pzs=2*nMosq; calc=!esXX; }
    const row = fila(r,i,pzs,mm,f,calc);
    if(esXOX && r.rol==="hojaH"){ row.cortes = [{n:4, len:wX/1000}, {n:2, len:wF/1000}]; row.formula = "corredizas "+fSuma+"/4 · fijo "+fSuma+"/2"; }
    out.perfiles.push(row);
  });
  if(meet && p.corrediza.adaptadorO){
    const ad=p.corrediza.adaptadorO, vert=p.perfiles.find(r=>r.rol==="cerco"||r.rol==="hojaV");
    out.perfiles.push({clave:ad.clave, desc:ad.desc+" (cierre al centro)", m:"adap", key:p.id+":adap", cortes:[{n:2*meet,len:evalF(vert.corte,L,H)/1000}], formula:vert.corte+" · 2 verticales por encuentro al centro (medida del cerco)", calc:true, base:ad});
  }
  const v=p.vidrio, gOff=evalF(v.L,0,0);
  out.vidrio={pzs:n, w:(W-aOff+gOff)/1000, h:evalF(v.H,L,H)/1000, fL:esXX?v.L:"hoja + ("+(gOff-aOff)+")", fH:v.H};
  if(esXOX){ const g = x=>(x-aOff+gOff)/1000; out.vidrio.w = g(wX); out.vidrio.piezas = [{n:2, w:g(wX), h:out.vidrio.h}, {n:1, w:g(wF), h:out.vidrio.h}]; out.vidrio.orden = [0,1,0]; }
  // Cambios de perfil propios de la configuración (p. ej. OXX: riel doble → riel triple)
  (conf.cambios||[]).forEach(c=>out.perfiles.forEach(r=>{ if(String(r.clave)===String(c.de)){ r.clave=c.a; r.desc=(c.desc||r.desc)+" · "+(r.desc||""); r.calc=true; } }));
  const cierres = nCierres(code);
  const fac = {hoja:n/2, movil:nX/2, junta:juntas, fija:1, cierre:cierres};
  const reem = conf.herrajes || {};  // cantidades propias de la configuración (p. ej. felpa de SCAVi)
  p.herrajes.filter(usar).forEach(h1=>{ const h0 = hOp(h1), h = reem[h1.clave] ? {...h0, ...reem[h1.clave]} : h0;
    out.herrajes.push(hRow(h, herrajeCuprum(h,L,H,fac[h.base||"fija"]??1, h.base==="hoja"?n/2:1, !esXX && h.base && !["fija","cierre"].includes(h.base)))); });
  const pv = out.estado==="validada" ? " (validado con un cancel real)" : " (por validar)";
  if(esXOX) out.notas.push(`Cada corrediza = ${fSuma.replace("·t","×t")} ÷ 4 y fijo central ÷ 2, con t = ${t} mm: las dos corredizas caben detrás del fijo${pv}.`);
  else if(!esXX) out.notas.push(`Ancho de hoja = (L + ${n-2}×t${aOff?(aOff>0?" + ":" − ")+Math.abs(2*aOff):""}) ÷ ${n}, con t = ${t} mm${pv}.`);
  if(conf.nota) out.notas.push(conf.nota);
  if(J) out.notas.push(H>J.limite ? `Alto ${(H/1000).toFixed(2)} m (más de ${(J.limite/1000).toFixed(2)} m): lleva estiradera ${J.alto} en lugar de manilla.` : `Alto ${(H/1000).toFixed(2)} m (hasta ${(J.limite/1000).toFixed(2)} m): lleva manilla ${J.bajo}; con más de ${(J.limite/1000).toFixed(2)} m llevaría estiradera ${J.alto}.`);
  return out;
}
/* Hojas que cierran y hacia qué lado (mismo criterio que nCierres): una corrediza junto al muro cierra contra el muro;
   dos corredizas que se juntan sin muro (OXXO) cierran al centro una contra otra. */
function hojasCierre(code){
  const c = String(code||"").toUpperCase().replace(/[^XO]/g,""), n = c.length, out = [];
  c.replace(/X+/g, (run, a)=>{ const b = a+run.length-1, mi = a===0, md = b===n-1;
    if(run.length===1) out.push({i:a, lado: md && !mi ? "der" : "izq"});
    else if(mi || md){ if(mi) out.push({i:a, lado:"izq"}); if(md) out.push({i:b, lado:"der"}); }
    else { const m = a+Math.floor(run.length/2); out.push({i:m-1, lado:"der"}, {i:m, lado:"izq"}); }
    return run; });
  return out;
}
/* Manilla Roto o estiradera F-702 dibujadas en el cerco de cierre de la hoja, centradas a ~1.05 m del piso */
function jaladeroSVG(tipo, x, yc, sc, lado){
  const d = lado==="izq" ? 1 : -1;   // hacia el vidrio
  if(tipo==="f702"){ const h = Math.max(16, 200*sc), sep = Math.max(4, 45*sc), t = Math.max(2, 22*sc), y1 = yc-h/2;
    return `<path class="hwl" style="stroke-width:${t*.75}" stroke-linejoin="round" d="M${x} ${y1} h${d*sep} v${h} h${-d*sep}"/><rect class="hwk" x="${x-t/2}" y="${y1-t/2}" width="${t}" height="${t}"/><rect class="hwk" x="${x-t/2}" y="${y1+h-t/2}" width="${t}" height="${t}"/>`; }
  const ph = Math.max(18, 240*sc), pw = Math.max(3, 30*sc), py = yc-ph*.42, ly = py+ph*.3, ll = Math.max(9, 130*sc), lt = Math.max(1.6, 18*sc);
  return `<rect class="hw" x="${x-pw/2}" y="${py}" width="${pw}" height="${ph}" rx="${pw/2}"/><circle class="hwk" cx="${x}" cy="${ly}" r="${pw*.45}"/>`+
    `<line class="hwl" style="stroke-width:${lt}" stroke-linecap="round" x1="${x}" y1="${ly}" x2="${x+d*ll}" y2="${ly+lt*.4}"/><rect class="hwk" x="${x-pw*.18}" y="${py+ph*.72}" width="${pw*.36}" height="${pw*.9}" rx="${pw*.18}"/>`;
}
function herrajeCuprum(h, L, H, f, fH, calc){
  let cant;
  if(h.u==="m"){ const q=lineal(h.cant); cant=(q.a*L + q.b*H*fH + q.c*fH)/1000; }
  else if(h.u==="m2"){ cant=evalF(h.cant,L,H)/1e6; }
  else if(h.u==="cartucho"){ cant=Math.max(1,Math.ceil(evalF(h.cant,L,H))); }
  else { cant=Math.round(evalF(h.cant,L,H)*f); }
  let eq = h.hid ? {id:String(h.hid), factor:1} : (DB.equivHerrajes||{})[h.clave], sh = eq && HERR.get(String(eq.id));
  if(!sh && HERR_CLAVE.has(h.clave)){ sh = HERR_CLAVE.get(h.clave); eq = {id:sh.id, factor:1}; } // herraje Cuprum dado de alta en el catálogo
  let pu, precioTag, desc=h.desc;
  if(sh){
    pu = (h.u==="m" ? sh.ml : h.u==="m2" ? sh.m2 : sh.pu) * (eq.factor ?? 1);
    precioTag = eq.conf==="media" ? "equivalencia por validar" : null;
    desc = (sh.clave===h.clave ? h.desc : h.desc + " → " + sh.d + (eq.factor===0 ? " (incluido)" : "")) + (h.si ? ` · ${h.si.replace(/([LH])/, m=>m==="H"?"alto ":"ancho ")} mm` : "");
  } else { pu = precioHerrajeEj(h); precioTag = "precio ejemplo"; }
  return {clave:h.clave || (sh&&sh.clave) || "", desc, hid: sh ? String(eq.id) : "cu:"+h.clave, qty: h.u==="m"?{ml:cant}:h.u==="m2"?{m2:cant}:h.u==="cartucho"?{cart:cant}:{pz:cant},
          cantTxt:(h.u==="m"||h.u==="m2"?cant.toFixed(2):cant)+" "+(h.u==="m2"?"m²":h.u), formula:h.cant, puTxt:mxn(pu)+"/"+(h.u==="m2"?"m²":h.u), imp:cant*pu,
          tags:[h.estimado?"estimado":calc?"calculado":null, precioTag].filter(Boolean)};
}
function hash(s){ let x=0; for(const c of String(s)) x=(x*31+c.charCodeAt(0))>>>0; return x; }
function precioHerrajeEj(h){
  const d=h.desc.toLowerCase();
  const tabla=[["multipunto",1450],["cerradura",650],["chapa",620],["manilla",520],["operador",380],["carretilla 2",210],["carretilla",95],["brazo",160],["cierre",165],["broche",150],["bisagra",120],["tensor",140],["gancho",85],["contra",45],["flecha",40],["enganche",48],["candado",38],["jaladera",110],["uñero",35],["cortavient",18],["tapa",9],["escuadra",6],["calza",3],["pasador",95],["soporte",55],["tapón",2.5],["taquete",1.5],["pija",1.2],["silicón",98],["felpa",7],["empaque",9],["vinil",8],["epdm",11],["cola de rata",6]];
  const hit=tabla.find(([k])=>d.includes(k)); return hit?hit[1]:25;
}

/* ---------- Receta SCAVi (port de cotizarPartida) — W, H en metros ---------- */
/* Piezas de vidrio con descuentos calculados (data/descuentos_vidrio.json). W, H en m; resultado en m. */
function piezasVidrio(p, cfgName, W, H, tv, lados){
  const D = (DB.descVidrio||{})[p.id]; if(!D) return null;
  const T = D[tv] || D.SENCILLO; const aviso = !D[tv] ? "sin datos Duovent: se usaron los de vidrio sencillo" : (T.zocloEstimado && lados && (lados.sup==="zoclo"||lados.inf==="zoclo") ? "zoclo Duovent estimado" : "");
  const L = W*1000, A = H*1000, d = dib(p, cfgName), n = d.code.length, r = v=>Math.round(v)/1000;
  if(D.tipo==="fijo"){
    const l = {...LADOS_STD, ...(lados||{})};
    const ded = k => l[k]==="zoclo" ? T.zoclo : l[k]==="escalonado" ? T.escalonado : T.bolsa[k==="izq"||k==="der" ? "lat" : k];
    const w = (L - ded("izq") - ded("der") - (n-1)*T.intermedio)/n, h = A - ded("sup") - ded("inf");
    return {piezas:[{n, w:r(w), h:r(h)}], orden:Array(n).fill(0), validado:!!D.validadoF, aviso,
      formula:`(L − ${ded("izq")} − ${ded("der")}${n>1?` − ${n-1}×${T.intermedio}`:""})${n>1?` ÷ ${n}`:""} × (H − ${ded("sup")} − ${ded("inf")}) mm`};
  }
  // Corrediza: ancho de hoja con jambas y encimes; alto según el riel (fijos al exterior, corredizas alternando)
  const c = d.code, jL = c[0]==="O" ? T.jambaFijo : T.jamba, jR = c[n-1]==="O" ? T.jambaFijo : T.jamba;
  const sumaW = L - jL - jR + (n-1)*T.encime, fr = fracHojas(c), mapa = new Map(), orden = []; let prev = null;
  for(let i=0;i<n;i++){
    const izq = i===0 ? (c[i]==="O" ? T.fijo : T.cerco) : T.traslape, der = i===n-1 ? (c[i]==="O" ? T.fijo : T.cerco) : T.traslape;
    const w = sumaW*fr[i], riel = c[i]==="O" ? "ext" : (prev && prev.l==="X" && prev.t==="int" ? "ext" : "int");
    prev = {l:c[i], t:riel};
    const k = r(w-izq-der)+"x"+r(A-T.alto[riel]);
    const x = mapa.get(k) || {n:0, w:r(w-izq-der), h:r(A-T.alto[riel])}; x.n++; mapa.set(k, x);
    orden.push([...mapa.keys()].indexOf(k));
  }
  return {piezas:[...mapa.values()], orden, validado:!!D.validadoF, aviso:[aviso, /XX/.test(c)&&n>2 ? "encuentro central calculado como traslape" : ""].filter(Boolean).join(" · "),
    formula:`hoja = (L − ${jL} − ${jR} + ${n-1}×${T.encime}) ÷ ${c==="XOX"?"4 corredizas y ÷ 2 fijo":n}; vidrio = hoja − cerco/traslape (${T.cerco}/${T.traslape}) × (H − ${T.alto.int} riel interior / ${T.alto.ext} exterior) mm`};
}
function evalGrupos(gs, W, H, act){
  const cortes=[], ori=new Set();
  gs.forEach(g=>{
    if(g.c && !g.c.some(c=>act.has(String(c).toUpperCase()))) return;
    const n = g.auto ? (g.t==="horizontal"?H:W)>0 ? Math.ceil((g.t==="horizontal"?H:W)/g.auto-1e-6) : 0 : (g.n||0);
    // g.mm (opcional): mm que se suman (+) o descuentan (−) a cada corte, p. ej. zoclo entre cercos = ancho de hoja − 2 × 101.6
    const len = (g.t==="fijo" ? (g.l||0) : g.t==="vertical" ? H/(g.d||1) : W/(g.d||1)) + (+g.mm||0)/1000;
    if(!n || !len) return;
    cortes.push({n,len}); ori.add(g.t==="vertical"?"v":"h");
  });
  return {cortes, ori};
}
function recetaSCAVi(p, cfgName, W, H, act, vid, lados, acab){
  const out = {perfiles:[], herrajes:[], notas:[], estado:"scavi"};
  const cfg = p.src.configs.find(c=>c.tipo===cfgName) || p.src.configs[0];
  const tvSel = vid ? vid.tipo : "SENCILLO";
  const F = fijoFamilia(p, cfgName, tvSel);
  if(F){
    lados = ladosValidos(F, lados);
    act = condsFijo(act, lados);
    out.fijo = {lados, zoclo:!!F.zoc};
    out.perfiles.push(...filasFijo(F, lados, W, H, p));
    // Resto de la receta: intermedios de bolsa (sin laterales ni superior), tapas, travesaños…
    const gB = restoBolsa(F.bolsa);
    const rb = evalGrupos(gB, W, H, act);
    if(rb.cortes.length) out.perfiles.push({key:p.id+":mul", clave:F.bolsa.clave, desc:F.bolsa.n, sufijo:"Intermedios", cortes:rb.cortes, m:"f-mul", claveReceta:F.bolsa.clave, alt:[], formula:"según receta SCAVi"});
  }
  const enFamilia = cp => F && [F.bolsa,F.esc,F.jun,F.zoc,F.jz].includes(cp);
  // Regla de bisagras (usuario) también para puertas SCAVi: 2 / 3 (>2.64 m²) / 4 (>3 m²) por hoja.
  // No aplica a pivotes, bisagras de piso ni bisagras de vidrio templado (van las de la receta); "PAR BISAGRA" se cuenta por par.
  const dd = dib(p, cfgName), esPuerta = dd.tipo==="puerta", hojas = dd.code.length;
  const areaHoja = (W/hojas)*H, nBis = areaHoja>3?4 : areaHoja>2.64?3 : 2;
  cfg.perfiles.forEach((cp,pi)=>{
    if(cp.tv && cp.tv!==tvSel) return;
    if(enFamilia(cp)) return;
    const {cortes, ori} = evalGrupos(cp.g, W, H, act);
    if(!cortes.length) return;
    out.perfiles.push({key:p.id+":"+pi, clave:cp.clave, desc:cp.n, cortes, m:F?"f-mul":([...ori].join("")||"h"), claveReceta:cp.clave,
      alt:(cp.g.flatMap(g=>g.op||[])).map(([clave,desc])=>({clave,desc})), formula:cp.g.map(g=>`${g.n}×(${g.t==="vertical"?"alto":g.t==="fijo"?g.l+"m":"ancho"}${g.d>1?"/"+g.d:""}${+g.mm?(g.mm>0?" + ":" − ")+Math.abs(g.mm)+" mm":""})`).join(" + ")});
  });
  // Regla del usuario: el silicón transparente de SCAVi (2 perímetros) se reparte en silicón por fuera
  // y sellador acrílico por dentro según el acabado (consumible con porAcabado); sin sellador del acabado, silicón.
  const sellC = (DB.consumibles||[]).find(c=>c.porAcabado), paS = sellC && Object.entries(sellC.porAcabado).find(([a])=>norm(a)===norm(acab||""));
  const listaH = cfg.herrajes.flatMap(ch=> (sellC && String(ch.id)==="1") ? [{...ch, mv:(ch.mv||0)/2, mh:(ch.mh||0)/2, ext:true}, {...ch, mv:(ch.mv||0)/2, mh:(ch.mh||0)/2, sell:true}] : [ch]);
  listaH.forEach(ch=>{
    if(ch.c && !act.has(ch.c.toUpperCase())) return;
    if(ch.tv && ch.tv!==tvSel) return;
    const h = HERR.get(String(ch.sell && paS ? paS[1] : ch.id));
    const pre = ch.ext ? "Silicón transparente (exterior) → " : ch.sell ? (paS ? `Sellador acrílico (interior) ${paS[0].toLowerCase()} → ` : `Silicón transparente (interior · no hay sellador ${String(acab||"").toLowerCase()}) → `) : "";
    if(!h){ out.herrajes.push({clave:"", desc:ch.n+" (no encontrado en catálogo)", cantTxt:"—", puTxt:"—", imp:0, tags:["sin precio"]}); return; }
    let costo=0; const cant=[], pu=[], qty={};
    const vA = (ch.mv||0)>0 && act.has((ch.cv||"SIEMPRE").toUpperCase()), hA = (ch.mh||0)>0 && act.has((ch.ch||"SIEMPRE").toUpperCase());
    const ml = (vA?ch.mv*H:0)+(hA?ch.mh*W:0);
    if(ml>0){ costo+=(h.ml||0)*ml; cant.push(ml.toFixed(2)+" ml"); pu.push(mxn(h.ml)+"/ml"); qty.ml=ml; }
    const esBis = esPuerta && /BISAGRA/i.test(h.d) && !/PISO|HIDRAULICA|TEMPLAD|CRISTAL/i.test(h.d), esPar = /^PAR\b/i.test(h.d.trim());
    if(esBis && (ch.q||0)>0) ch = {...ch, q: esPar ? Math.ceil(nBis*hojas/2) : nBis*hojas};
    const cA = (ch.q||0)>0 && act.has((ch.cq||"SIEMPRE").toUpperCase());
    let nCortes=0; if(ch.pcp>0 && ch.pcc) out.perfiles.forEach(r=>{ if(r.claveReceta===ch.pcc) r.cortes.forEach(c=>nCortes+=c.n); });
    const pz=(cA?ch.q:0)+(nCortes>0?ch.pcp*nCortes:0);
    if(pz>0){ costo+=(h.pu||0)*pz; cant.push(pz+" pza"); pu.push(mxn(h.pu)+"/pza"); qty.pz=pz; }
    if((h.m2||0)>0 && act.has((ch.cm||"SIEMPRE").toUpperCase())){ const m2=(W/(ch.da||1))*(H/(ch.dh||1)); costo+=h.m2*m2; cant.push(m2.toFixed(2)+" m²"); pu.push(mxn(h.m2)+"/m²"); qty.m2=m2; }
    if(costo===0) return;
    out.herrajes.push({hid:String(h.id), qty, clave:h.clave, desc:pre+h.d+(esBis?` · ${nBis} por hoja (${areaHoja.toFixed(2)} m²)${esPar?", por par":""}`:""), cantTxt:cant.join(" + "), puTxt:pu.join(" + "), imp:costo, tags:[]});
  });
  const pv = piezasVidrio(p, cfgName, W, H, tvSel, lados);
  if(pv) out.notas.push("Vidrio con descuentos calculados de las fichas Cuprum (por validar)"+(pv.aviso?" · "+pv.aviso:"")+".");
  out.vidrio = pv ? {pzs:pv.piezas.reduce((a,x)=>a+x.n,0), w:pv.piezas[0].w, h:pv.piezas[0].h, piezas:pv.piezas, orden:pv.orden, validado:pv.validado, fL:pv.formula, fH:"", calcVidrio:true, scavi:true,
    sep: vid && vid.tipo==="DUOVENT" && p.src.sepPrecio>0 ? {ml:pv.piezas.reduce((a,x)=>a+x.n*2*(x.w+x.h),0), pu:p.src.sepPrecio, nom:p.src.sep} : null} :
    {pzs:1, w:W, h:H, fL:"ancho", fH:"alto", scavi:true, sep: vid && vid.tipo==="DUOVENT" && p.src.sepPrecio>0 ? {ml:(cfg.sepV||0)*H+(cfg.sepH||0)*W, pu:p.src.sepPrecio, nom:p.src.sep} : null};
  return out;
}

/* ---------- Cerradura y bisagra a elegir en las demás puertas batientes (S50, S45 y Panorama) ----------
   La lista de chapas es la misma de la Puerta Batiente S50 (cl-pb50); pd.opc.chapaP / pd.opc.bisP guardan lo elegido.
   Sin elegir, queda lo que trae la receta. Panorama no trae chapa en su receta: ahí se agrega una por puerta. */
const CHAPA_REC = ["CHAPA","CERRADURA","184/6R"], LIBRO_REC = "B2177000NE";
function opcHerrPuerta(p){
  const M = (prodById("cl-pb50")||{}).modelo; if(!M || !p) return null;
  const pan = p.id==="sc-27", hs = p.tipo==="puerta" ? (p.herrajes||[]) : [];
  const chapa = pan ? "" : (hs.find(h=>CHAPA_REC.includes(h.clave))||{}).clave, libro = hs.some(h=>h.clave===LIBRO_REC);
  if(chapa===undefined && !libro) return null;
  const baseId = chapa ? String(((DB.equivHerrajes||{})[chapa]||{}).id||"") : "";
  return {pan, chapa, libro, baseId, chapas: chapa===undefined ? [] : M.opciones.chapa.filter(id=>String(id)!==baseId && HERR.has(String(id))),
    pivotes: libro ? (M.opciones.bisagra.pivote||[]).filter(id=>HERR.has(String(id))) : []};
}
function aplicarHerrPuerta(r, p, opc, cfg){
  const O = opcHerrPuerta(p); if(!O || !opc) return;
  const fila = (id, pz, nota) => { const h = HERR.get(String(id)); return {hid:String(h.id), qty:{pz}, clave:h.clave||"", desc:h.d+(nota?" · "+nota:""), cantTxt:pz+" pza", puTxt:mxn(h.pu)+"/pza", imp:(+h.pu||0)*pz, tags:+h.pu?[]:["sin precio"]}; };
  const poner = (clave, f) => { const i = r.herrajes.findIndex(x=>x.clave===clave || x.base===clave); if(i>=0) r.herrajes[i] = f(r.herrajes[i]); };
  if(opc.chapaP && O.chapas.map(String).includes(String(opc.chapaP))){
    if(O.pan) r.herrajes.push(fila(opc.chapaP, 1)); else poner(O.chapa, x=>fila(opc.chapaP, (x.qty&&x.qty.pz)||1)); }
  if(opc.bisP && O.pivotes.map(String).includes(String(opc.bisP))) poner(LIBRO_REC, ()=>fila(opc.bisP, String(cfg||"A").length, "1 por hoja"));
}
function opcHerrPuertaHTML(p){
  const O = opcHerrPuerta(p); if(!O) return "";
  const nom = id => { const h = HERR.get(String(id)); return h ? h.d+(+h.pu?"":" (sin precio)") : "#"+id; };
  const sel = (k, vacio, ids) => `<select data-opc="${k}"><option value="">${esc(vacio)}</option>${ids.map(id=>`<option value="${esc(id)}"${String(id)===String(st.opc[k]||"")?" selected":""}>${esc(nom(id))}</option>`).join("")}</select>`;
  return `<div class="opc-puerta">${O.pivotes.length?`<label class="field full">Bisagra${sel("bisP", "Bisagra de libro (receta)", O.pivotes)}</label>`:""}${O.chapas.length?`<label class="field full">Cerradura${sel("chapaP", O.pan?"Sin chapa":(O.baseId?nom(O.baseId):"La de la receta"), O.chapas)}</label>`:""}</div>`;
}

/* ---------- Puerta con opciones (p. ej. Puerta Batiente S50) ----------
   Receta: p.tipo "puertaOpc" con p.modelo (cotas de perfiles, herrajes y listas de opciones).
   Opciones de la partida (pd.opc): cerco, zoclo inferior, superior (cabezal o un zoclo), intermedios horizontales y
   verticales (cuadrícula), sello, bisagra (libro o de piso), chapa, cierrapuertas y jaladera.
   Medidas en mm. Hoja = L − dW (individual) o (L − dW − centro) ÷ 2 (doble); alto de hoja = H − dH. */
const OPC_DEF = {cerco:0, zInf:0, zSup:"cab", nH:1, nV:0, sello:true, bis:null, chapa:null, cierra:false, cierraId:null, jal:false, jalId:null,
  rel:"vidrio", relOri:"H", relCaras:1, relAlt:1};
// Relleno de la hoja (duela o louver): perfiles Cuprum, igual que en la receta SCAVi de la S-50
const RELLENO_DEF = {duela:{clave:"11670", desc:"Duela lisa ligera 4\"", paso:100}, louver:{clave:"66053", desc:"Celosía fija 3\" louver", paso:50},
  jamba:{clave:"10197", desc:"Jamba lateral lujo"}, pijasPorCelosia:4};
const REL_ALT_TXT = {1:"toda la hoja", 0.5:"1/2 inferior", 0.25:"1/4 inferior"};
function textoRelleno(o){ if(!o || o.rel==="vidrio") return "";
  return o.rel==="duela" ? `Duela ${o.relOri==="V"?"vertical":"horizontal"} ${o.relCaras} cara${o.relCaras>1?"s":""} · ${REL_ALT_TXT[o.relAlt]}` : `Louver · ${REL_ALT_TXT[o.relAlt]}`; }
function opcPuerta(p, opc){ const M = p.modelo, o = {...OPC_DEF, ...(opc||{})};
  o.bis = o.bis || M.opciones.bisagra.libro; o.chapa = o.chapa || M.opciones.chapa[0]; o.cierraId = o.cierraId || M.opciones.cierra[0]; o.jalId = o.jalId || M.opciones.jaladera[0];
  o.nH = Math.max(0, Math.min(4, +o.nH||0)); o.nV = Math.max(0, Math.min(4, +o.nV||0));
  o.rel = ["duela","louver"].includes(o.rel) ? o.rel : "vidrio"; o.relOri = o.relOri==="V" ? "V" : "H"; o.relCaras = +o.relCaras===2 ? 2 : 1;
  o.relAlt = [0.5,0.25].includes(+o.relAlt) ? +o.relAlt : 1;
  if(o.rel!=="vidrio" && o.relAlt===1){ o.nH = 0; o.nV = 0; }   // relleno en toda la hoja: no hay vidrio que dividir
  // Jaladera tipo H (cualquier medida o marca): no cabe en el cerco normal, lleva forzosamente cerco de lujo (el de cara más ancha)
  const jh = o.jal && HERR.get(String(o.jalId)); o.jalH = !!(jh && /TIPO\s*H\b/i.test(jh.d||""));
  if(o.jalH){ const lujo = M.cercos.reduce((b,c,i)=> c.cara > M.cercos[b].cara ? i : b, 0); o.cerco = lujo; o.cercoFijo = true; }
  return o; }
/* ---------- Espejo con bastidor (p.tipo "espejoOpc", línea Espejos) ----------
   Reglas del taller: espejo a la medida L × H; bastidor de tubo cuadrado 1" Natural Mate por detrás, a 5 cm de cada orilla
   (2 horizontales de L − 10 cm y 2 verticales entre ellos); travesaño al centro en espejos grandes; pegamento Gunther bajo
   todo el bastidor (rinde 4 m por cartucho); ranuras con taquete y pija. Opciones: canto (filos muertos / CPB 6 mm) por
   metro de perímetro, cenefa esmerilada a 5 cm de la orilla, luz LED (tira en el perímetro del bastidor + eliminador +
   apagador touch opcional). */
const ESP_DEF = {canto:"filos", cenefa:false, led:false, touch:true, trav:"auto", ranuras:4};
function opcEspejo(p, opc){ const o = {...ESP_DEF, ...(opc||{})};
  o.canto = o.canto==="cpb" ? "cpb" : "filos"; o.trav = ["auto","0","1","2"].includes(String(o.trav)) ? String(o.trav) : "auto";
  o.ranuras = Math.max(2, Math.min(12, parseInt(o.ranuras)||ESP_DEF.ranuras)); return o; }
function recetaEspejo(p, cfg, L, H, opc){
  const M = p.modelo, o = opcEspejo(p, opc), r3 = v => Math.round(v)/1000, mg = M.margen, t = M.tubo.cara;
  const out = {perfiles:[], herrajes:[], notas:[], estado:(p.configs[0]||{}).estado||"scavi", opc:o, espejo:{o, mg, t}};
  const Lb = L - 2*mg, Hb = H - 2*mg;                       // medidas exteriores del bastidor
  const tubo = {clave:M.tubo.clave, desc:M.tubo.desc};
  const row = (key, n, len, f) => out.perfiles.push({key:p.id+":"+key, clave:tubo.clave, desc:tubo.desc+(key==="bh"?" (horizontal)":key==="bv"?" (vertical)":" (travesaño)"),
    cortes:[{n, len:r3(len)}], formula:f, m:key==="tr"?"inter":"bast", calc:true, alt:[], base:tubo, acabadoFijo:M.tubo.acabado});
  row("bh", 2, Lb, `L − ${2*mg/10} cm`);
  row("bv", 2, Hb - 2*t, `H − ${2*mg/10} cm − 2 × 1"`);
  // Travesaño: automático cuando un lado pasa de 1.20 m; va al centro, paralelo al lado corto
  const nT = o.trav==="auto" ? (Math.max(L,H) > M.travesano.umbral ? 1 : 0) : +o.trav, vert = L >= H;
  const lT = vert ? Hb - 2*t : Lb - 2*t;
  if(nT) row("tr", nT, lT, `${vert?"vertical":"horizontal"} al centro · ${vert?"H":"L"} − ${2*mg/10} cm − 2 × 1"`);
  out.espejo.trav = {n:nT, vert};
  const hCat = (id, qty, nota) => { const h = HERR.get(String(id));
    if(!h){ out.herrajes.push({clave:"", desc:(nota||"Herraje")+" (no encontrado en el catálogo)", cantTxt:"—", puTxt:"—", imp:0, tags:["sin precio"]}); return; }
    const ml = qty.ml||0, pz = qty.pz||0, t2 = [], cant = [], pu = []; let imp = 0;
    if(ml>0){ imp += (h.ml||0)*ml; cant.push(ml.toFixed(2)+" m"); pu.push(mxn(h.ml)+"/m"); }
    if(pz>0){ imp += (h.pu||0)*pz; cant.push(pz+" pza"); pu.push(mxn(h.pu)+"/pza"); }
    if(!(+h.pu||+h.ml)) t2.push("sin precio");
    out.herrajes.push({hid:String(h.id), qty:ml>0?{ml}:{pz}, clave:h.clave||"", desc:h.d+(nota?" · "+nota:""), cantTxt:(qty.txt||"")+cant.join(" + ")||"—", puTxt:pu.join(" + ")||"—", imp, tags:t2}); };
  // Pegamento bajo todo el bastidor (perímetro + travesaño), por cartucho
  const mBast = (2*Lb + 2*Hb + nT*lT)/1000, cart = Math.ceil(mBast/M.pegamento.rinde - 1e-9);
  hCat(M.pegamento.id, {pz:cart, txt:`${mBast.toFixed(2)} m → `}, `rinde ${M.pegamento.rinde} m por cartucho`);
  // Canto del espejo: todo el perímetro
  const per = 2*(L+H)/1000;
  hCat(o.canto==="cpb" ? M.canto.cpb : M.canto.filos, {ml:per}, "todo el perímetro del espejo");
  // Fijación: por ranura un taquete y una pija
  hCat(M.fijacion.taquete, {pz:o.ranuras}, `1 por ranura (${o.ranuras} ranuras)`);
  hCat(M.fijacion.pija, {pz:o.ranuras}, "1 por ranura");
  if(o.cenefa){ const mc = M.cenefa.margen; hCat(M.cenefa.id, {ml:2*((L-2*mc)+(H-2*mc))/1000}, `a ${mc/10} cm de la orilla`); }
  if(o.led){ hCat(M.led.tira, {ml:2*(Lb+Hb)/1000}, "perímetro del bastidor"); hCat(M.led.eliminador, {pz:1}); if(o.touch) hCat(M.led.touch, {pz:1}); }
  // Espejo a la medida completa
  const w = L/1000, h = H/1000;
  out.vidrio = {pzs:1, w, h, piezas:[{n:1, w:Math.round(w*1000)/1000, h:Math.round(h*1000)/1000}], fL:"L", fH:"H", calcVidrio:true, validado:true};
  out.notas.push(`Espejo ${L} × ${H} mm · bastidor ${Lb} × ${Hb} mm${nT?` + ${nT} travesaño(s)`:""} · ${o.canto==="cpb"?"canto pulido brillante 6 mm":"filos muertos"}${o.cenefa?" · cenefa esmerilada":""}${o.led?" · luz LED":""}.`);
  return out;
}
function opcionesEspejoHTML(p){
  const o = opcEspejo(p, st.opc), sel = (k, ops, val) => `<select data-opc="${k}">${ops.map(([v,t])=>`<option value="${esc(v)}"${String(v)===String(val)?" selected":""}>${esc(t)}</option>`).join("")}</select>`;
  return `<div class="opc-puerta">
    <span class="mosq-t">Opciones del espejo</span>
    <label class="field full">Canto${sel("canto", [["filos","Filos muertos"],["cpb","Canto pulido brillante (CPB) 6 mm"]], o.canto)}</label>
    <label class="check full"><input type="checkbox" data-opc="cenefa"${o.cenefa?" checked":""}> Cenefa esmerilada</label>
    <label class="check full"><input type="checkbox" data-opc="led"${o.led?" checked":""}> Luz LED (tira + eliminador de corriente)</label>
    ${o.led?`<label class="check full"><input type="checkbox" data-opc="touch"${o.touch?" checked":""}> Apagador touch</label>`:""}
    <label class="field">Travesaño${sel("trav", [["auto","Automático (lado > 1.20 m)"],["0","Sin travesaño"],["1","1 al centro"],["2","2"]], o.trav)}</label>
    <label class="field">Ranuras${sel("ranuras", [2,3,4,5,6,8,10,12].map(n=>[n,n]), o.ranuras)}</label>
    <p class="note full">Bastidor de tubo 1" Natural Mate a 5 cm de la orilla, con pegamento Gunther; cada ranura lleva un taquete y una pija.</p>
  </div>`;
}
// Elevación del espejo: bastidor y travesaño por detrás (punteados), cenefa esmerilada y resplandor del LED
function espejoSVG(R, VW, VH, SEL, OPC){
  const padL=14,padR=34,padT=8,padB=30, aw=VW-padL-padR, ah=VH-padT-padB, ratio=R.H/R.L;
  let fw=aw, fh=fw*ratio; if(fh>ah){ fh=ah; fw=fh/ratio; }
  const x0=padL+(aw-fw)/2, y0=padT+(ah-fh)/2, sc=fw/R.L, E=R.espejo, o=E.o, f=v=>+v.toFixed(1);
  const on = m => SEL===m ? " on" : "";
  let s=`<svg viewBox="0 0 ${VW} ${VH}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Elevación espejo">`;
  if(o.led) s+=`<rect class="led" x="${f(x0-4)}" y="${f(y0-4)}" width="${f(fw+8)}" height="${f(fh+8)}" rx="6"/>`;
  s+=`<rect class="glass" x="${f(x0)}" y="${f(y0)}" width="${f(fw)}" height="${f(fh)}"/>`;
  s+=`<rect class="canto${o.canto==="cpb"?" cpb":""}" x="${f(x0)}" y="${f(y0)}" width="${f(fw)}" height="${f(fh)}"/>`;
  if(o.cenefa){ const m=50*sc, a=Math.max(1.5,30*sc); s+=`<path class="cenefa" fill-rule="evenodd" d="M${f(x0+m)} ${f(y0+m)}h${f(fw-2*m)}v${f(fh-2*m)}h${f(-(fw-2*m))}z M${f(x0+m+a)} ${f(y0+m+a)}v${f(fh-2*m-2*a)}h${f(fw-2*m-2*a)}v${f(-(fh-2*m-2*a))}z"/>`; }
  const mg=E.mg*sc, t=Math.max(1.5,E.t*sc), bx=x0+mg, by=y0+mg, bw=fw-2*mg, bh=fh-2*mg;
  // el bastidor (punteado) solo es referencia para quien cotiza: las impresiones lo ocultan
  if(!(OPC && OPC.sinBastidor)){
  s+=`<rect class="bast mem${on("bast")}" data-m="bast" x="${f(bx)}" y="${f(by)}" width="${f(bw)}" height="${f(t)}"/><rect class="bast mem${on("bast")}" data-m="bast" x="${f(bx)}" y="${f(by+bh-t)}" width="${f(bw)}" height="${f(t)}"/>`;
  s+=`<rect class="bast mem${on("bast")}" data-m="bast" x="${f(bx)}" y="${f(by+t)}" width="${f(t)}" height="${f(bh-2*t)}"/><rect class="bast mem${on("bast")}" data-m="bast" x="${f(bx+bw-t)}" y="${f(by+t)}" width="${f(t)}" height="${f(bh-2*t)}"/>`;
  for(let i=1;i<=E.trav.n;i++){ const k=i/(E.trav.n+1);
    s+= E.trav.vert ? `<rect class="bast mem${on("inter")}" data-m="inter" x="${f(bx+bw*k-t/2)}" y="${f(by+t)}" width="${f(t)}" height="${f(bh-2*t)}"/>`
                    : `<rect class="bast mem${on("inter")}" data-m="inter" x="${f(bx+t)}" y="${f(by+bh*k-t/2)}" width="${f(bw-2*t)}" height="${f(t)}"/>`; }
  }
  const yd=y0+fh+12; s+=`<line class="dimline" x1="${x0}" y1="${yd}" x2="${x0+fw}" y2="${yd}"/><line class="dimline" x1="${x0}" y1="${yd-4}" x2="${x0}" y2="${yd+4}"/><line class="dimline" x1="${x0+fw}" y1="${yd-4}" x2="${x0+fw}" y2="${yd+4}"/><text class="dim" x="${x0+fw/2}" y="${yd+13}" text-anchor="middle">${m3(R.L/1000)} m</text>`;
  const xd=x0+fw+12; s+=`<line class="dimline" x1="${xd}" y1="${y0}" x2="${xd}" y2="${y0+fh}"/><line class="dimline" x1="${xd-4}" y1="${y0}" x2="${xd+4}" y2="${y0}"/><line class="dimline" x1="${xd-4}" y1="${y0+fh}" x2="${xd+4}" y2="${y0+fh}"/><text class="dim" x="${xd+6}" y="${y0+fh/2}" transform="rotate(90 ${xd+6} ${y0+fh/2})" text-anchor="middle">${m3(R.H/1000)} m</text>`;
  return vidriar(s+"</svg>", R.vidrio&&R.vidrio.d, false, OPC&&OPC.etiquetas ? etiquetasVidrio(R, s) : null);
}
function recetaPuertaOpc(p, cfg, L, H, opc, tv){
  const M = p.modelo, o = opcPuerta(p, opc), hojas = cfg==="AA" ? 2 : 1, r3 = v => Math.round(v)/1000;
  const out = {perfiles:[], herrajes:[], notas:[], estado:estadoConf(p.configs.find(c=>c.c===cfg)||p.configs[0]), opc:o};
  const piso = (M.opciones.bisagra.piso||[]).map(String).includes(String(o.bis));
  const cerco = M.cercos[+o.cerco] || M.cercos[0], zInf = M.zoclos[+o.zInf] || M.zoclos[0];
  const zSup = o.zSup==="cab" ? M.cabezal : (M.zoclos[+o.zSup] || M.cabezal);
  const Wh = hojas===1 ? L - M.hoja.dW : (L - M.hoja.dW - M.hoja.centro)/2, Hh = H - M.hoja.dH;
  const Pt = Wh - 2*cerco.cara;                       // ancho libre entre cercos (largo de zoclo, cabezal e intermedio sin verticales)
  const Hv = Hh - zInf.cara - zSup.cara;              // alto libre entre zoclo y superior (largo del intermedio vertical)
  // Relleno: completo (sin vidrio) o en la parte baja hasta un intermedio con su centro a 1/2 o 1/4 del alto de la hoja
  const RL = {...RELLENO_DEF, ...(M.relleno||{})}, ic = M.intermedio.cara, conRel = o.rel!=="vidrio", parcial = conRel && o.relAlt<1;
  const Hr = !conRel ? 0 : parcial ? Math.max(0, o.relAlt*Hh - zInf.cara - ic/2) : Hv;   // alto libre del relleno
  const Hg = !conRel ? Hv : parcial ? Math.max(0, Hv - Hr - ic) : 0;                     // alto libre de la parte de vidrio
  const Pw = (Pt - o.nV*ic)/(o.nV+1), Ph = (Hg - o.nH*ic)/(o.nH+1);
  const row = (key, x, n, len, f, m, extra) => out.perfiles.push({key:p.id+":"+key, clave:x.clave, desc:x.desc, cortes:[{n:n*hojas, len:r3(len)}], formula:f, m, calc:true, alt:[], base:x, ...(extra||{})});
  // Marco batiente: se quita con bisagra de piso (la puerta abre hacia adentro y hacia afuera, sin tope)
  if(!piso){ row("marco-sup", M.marco, 1/hojas, L - M.marco.dSup, `L − ${M.marco.dSup}`, "sup"); row("marco-lat", M.marco, 2/hojas, H, "H", "lat"); }
  const opsZ = M.zoclos.map((z,i)=>({clave:z.clave, desc:z.desc, val:String(i)}));
  row("cerco", cerco, 2, Hh, `H − ${M.hoja.dH}`, "hc", {opcKey:"cerco", opcOps:M.cercos.map((c,i)=>({clave:c.clave, desc:c.desc, val:String(i)})).filter(a=>!o.cercoFijo || a.val===String(o.cerco)), opcVal:String(o.cerco)});
  if(o.cercoFijo) out.notas.push("Jaladera tipo H: lleva cerco de lujo forzosamente (en el cerco normal no se puede colocar).");
  row("zinf", {...zInf, desc:zInf.desc+" (inferior)"}, 1, Pt, `hoja − 2 × ${cerco.cara}`, "hinf", {opcKey:"zInf", opcOps:opsZ, opcVal:String(o.zInf)});
  row("zsup", {...zSup, desc:zSup.desc+(o.zSup==="cab"?"":" (superior)")}, 1, Pt, `hoja − 2 × ${cerco.cara}`, "hh",
      {opcKey:"zSup", opcOps:[{clave:M.cabezal.clave, desc:M.cabezal.desc, val:"cab"}].concat(opsZ), opcVal:String(o.zSup)});
  if(o.nV) row("int-v", {...M.intermedio, desc:M.intermedio.desc+" vertical"}, o.nV, Hg, `entre ${parcial?"intermedio del relleno":"zoclo"} y ${o.zSup==="cab"?"cabezal":"zoclo superior"}`, "inter");
  if(parcial) row("int-rel", {...M.intermedio, desc:M.intermedio.desc+` horizontal (sobre el ${o.rel})`}, 1, Pt, `hoja − 2 × ${cerco.cara} · centro a ${o.relAlt===0.5?"1/2":"1/4"} del alto`, "inter");
  if(o.nH){ // con verticales, el horizontal va en tramos entre cerco e intermedio (+ inserción en cada intermedio vertical)
    const ins = M.intermedio.insercion||0;
    if(!o.nV) row("int-h", {...M.intermedio, desc:M.intermedio.desc+" horizontal"}, o.nH, Pt, `hoja − 2 × ${cerco.cara}`, "inter");
    else { row("int-h-o", {...M.intermedio, desc:M.intermedio.desc+" horizontal (orilla)"}, o.nH*2, Pw + ins, `tramo + ${ins}`, "inter");
           if(o.nV>1) row("int-h-c", {...M.intermedio, desc:M.intermedio.desc+" horizontal (centro)"}, o.nH*(o.nV-1), Pw + 2*ins, `tramo + ${2*ins}`, "inter"); }
  }
  const nVid = Hg>0 ? (o.nH+1)*(o.nV+1) : 0, jq = M.junquillo[tv==="DUOVENT"?"DUOVENT":"SENCILLO"] || M.junquillo.SENCILLO;
  if(nVid){ row("jun-h", {...jq, desc:jq.desc+" horizontal"}, 4*nVid, Pw - M.junq.dW, `ancho de vidrio libre − ${M.junq.dW} · 4 por vidrio`, "jun");
            row("jun-v", {...jq, desc:jq.desc+" vertical"}, 4*nVid, Ph + M.junq.mH, `alto libre + ${M.junq.mH} · 4 por vidrio`, "jun"); }
  // Duela: va como un vidrio (junquillos y vinil); piezas a cada 10 cm, × 2 si es a 2 caras
  const dw = Pt - M.vidrio.dW, dh = Hr - M.vidrio.dH;
  let nRel = 0;
  if(o.rel==="duela" && Hr>0){
    row("jun-h-r", {...jq, desc:jq.desc+" horizontal (duela)"}, 4, Pt - M.junq.dW, `ancho libre − ${M.junq.dW} · 4 por relleno`, "jun");
    row("jun-v-r", {...jq, desc:jq.desc+" vertical (duela)"}, 4, Hr + M.junq.mH, `alto de la duela + ${M.junq.mH} · 4 por relleno`, "jun");
    const ori = o.relOri==="V", n = Math.ceil((ori ? dw : dh)/RL.duela.paso - 1e-6); nRel = n*o.relCaras;
    row("duela", {clave:RL.duela.clave, desc:RL.duela.desc+(ori?" vertical":" horizontal")+(o.relCaras>1?" (2 caras)":"")}, nRel, ori ? dh : dw,
        `${ori?"alto":"ancho"} libre − ${ori?M.vidrio.dH:M.vidrio.dW} · 1 cada ${RL.duela.paso/10} cm${o.relCaras>1?" × 2 caras":""}`, "rel");
  }
  // Louver: celosías al ancho libre, una cada 5 cm del alto libre; 2 jambas laterales por hoja; sin junquillos en esa sección
  if(o.rel==="louver" && Hr>0){
    nRel = Math.floor(Hr/RL.louver.paso + 1e-6);
    row("louver", {clave:RL.louver.clave, desc:RL.louver.desc}, nRel, Pt, `ancho libre · ${nRel} en ${(Hr/1000).toFixed(3)} m (1 cada ${RL.louver.paso/10} cm)`, "rel");
    row("jamba", {clave:RL.jamba.clave, desc:RL.jamba.desc}, 2, Hr, "alto libre del louver", "rel");
  }
  if(o.sello) row("sello", M.sello, 1, Wh - M.sello.dW, `hoja − ${M.sello.dW}`, "hinf");
  // Vidrio
  const vw = nVid ? (Pw - M.vidrio.dW)/1000 : 0, vh = nVid ? (Ph - M.vidrio.dH)/1000 : 0;
  out.vidrio = {pzs:nVid*hojas, w:vw, h:vh, piezas: nVid ? [{n:nVid*hojas, w:Math.round(vw*1000)/1000, h:Math.round(vh*1000)/1000}] : [], fL:`libre − ${M.vidrio.dW}`, fH:`libre − ${M.vidrio.dH}`, sinVidrio:!nVid};
  out.grid = {cols:o.nV+1, rows:o.nH+1};
  // Cotas (mm) para dibujar la elevación a escala: marco, cerco, zoclos y cabezal con su cara real del catálogo
  out.geo = {mTop:H - Hh, mLat:(L - hojas*Wh - (hojas-1)*M.hoja.centro)/2, cerco:cerco.cara, zInf:zInf.cara, zSup:zSup.cara, ic};
  if(conRel) out.relleno = {tipo:o.rel, ori:o.relOri, caras:o.relCaras, alt:o.relAlt, Hr, Hg, Hv, ic, n:nRel, txt:textoRelleno(o)};
  // Herrajes (cantidades de la receta SCAVi; por intermedio = cada pieza de intermedio)
  const nInt = (o.nH + o.nV + (parcial?1:0))*hojas, perim = 2*nVid*hojas*(vw+vh) + (o.rel==="duela" && Hr>0 ? 2*hojas*(dw+dh)/1000 : 0);
  const hCat = (id, qty, nota, tags) => { const h = HERR.get(String(id)), t = [].concat(tags||[]);
    if(!h){ out.herrajes.push({clave:"", desc:(nota||"Herraje")+" (no encontrado en el catálogo)", cantTxt:"—", puTxt:"—", imp:0, tags:["sin precio"]}); return; }
    const ml = qty.ml||0, pz = qty.pz||0, cant=[], pu=[]; let imp=0;
    if(ml>0){ imp += (h.ml||0)*ml; cant.push(ml.toFixed(2)+" m"); pu.push(mxn(h.ml)+"/m"); }
    if(pz>0){ imp += (h.pu||0)*pz; cant.push(pz+" pza"); pu.push(mxn(h.pu)+"/pza"); }
    if(!(+h.pu||+h.ml) && !t.includes("sin precio")) t.push("sin precio");
    out.herrajes.push({hid:String(h.id), qty:ml>0?{ml}:{pz}, clave:h.clave||"", desc:h.d+(nota?" · "+nota:""), cantTxt:cant.join(" + ")||"—", puTxt:pu.join(" + ")||"—", imp, tags:t}); };
  const cfgH = M.herrajes[hojas===2?"AA":"A"];
  cfgH.forEach(x=>{
    if(x.marco && piso) return;
    // Felpa por corte (usuario): x.felpa = {marco:2, cerco:2, sello:2} → piezas de felpa por cada corte de ese perfil
    if(x.felpa){ const g = {marco:["marco-sup","marco-lat"], cerco:["cerco"], sello:["sello"]}, txt = {marco:"batiente", cerco:"cerco", sello:"sello"};
      let ml = 0; const det = [];
      Object.entries(x.felpa).forEach(([k,n])=>{ out.perfiles.filter(r=>(g[k]||[]).some(s=>r.key===p.id+":"+s)).forEach(r=>r.cortes.forEach(c=>{ ml += n*c.n*c.len; }));
        if(out.perfiles.some(r=>(g[k]||[]).some(s=>r.key===p.id+":"+s))) det.push(`${n} por corte de ${txt[k]}`); });
      if(ml>0) hCat(x.id, {ml}, det.join(", ")); return; }
    if(x.porVidrio){ if(perim>0) hCat(x.id, {ml:perim}, x.nota||("2 × perímetro de cada vidrio"+(o.rel==="duela"?" y de la duela":""))); return; }
    if(x.mV || x.mH){ hCat(x.id, {ml:((x.mV||0)*H + (x.mH||0)*L)/1000}, x.nota); return; }
    const q = (x.q||0) + (x.porIntermedio||0)*nInt + (x.porCalza? 0:0); if(q>0) hCat(x.id, {pz:q}, x.nota);
  });
  if(nVid) hCat(M.opciones.calza, {pz:2*nVid*hojas}, "2 por vidrio");
  if(o.rel==="louver" && nRel){ const pija = [...HERR.values()].find(h=>/PIJA CABEZA FIJADORA 10\s*x\s*1\s*$/i.test(h.d||""));
    if(pija) hCat(pija.id, {pz:RL.pijasPorCelosia*nRel*hojas}, `${RL.pijasPorCelosia} por celosía`);
    else out.herrajes.push({clave:"", desc:"Pija cabeza fijadora 10x1 (no encontrada en el catálogo)", cantTxt:"—", puTxt:"—", imp:0, tags:["sin precio"]}); }
  // Bisagra: libro según m² de la hoja (2 / 3 / 4); de piso, una por hoja
  if(piso) hCat(o.bis, {pz:hojas}, "1 por hoja · sin marco batiente");
  else if((M.opciones.bisagra.pivote||[]).map(String).includes(String(o.bis))) hCat(o.bis, {pz:hojas}, "1 por hoja");
  else { const a = (Wh/1000)*(Hh/1000), nB = a>3?4 : a>2.64?3 : 2; hCat(o.bis, {pz:nB*hojas}, `${nB} por hoja (${a.toFixed(2)} m²)`); }
  hCat(o.chapa, {pz:1});
  if(o.cierra) hCat(o.cierraId, {pz:hojas}, "cierrapuertas aéreo");
  if(o.jal) hCat(o.jalId, {pz:hojas}, "jaladera");
  out.notas.push(`Hoja ${Math.round(Wh)} × ${Math.round(Hh)} mm · ${nVid*hojas} vidrio(s)${conRel?" · "+textoRelleno(o):""} · cortes calculados con las cotas del catálogo Cuprum (por validar).`);
  if(tv==="DUOVENT") out.notas.push("Duovent: junquillo doble vidrio 12603; descuentos de vidrio de vidrio sencillo (por validar).");
  return out;
}

/* ---------- Partida completa ----------
   pd (datos de una partida, lo que se guarda en el proyecto):
   {linea, prodId, cfg, ancho, alto (m), cantidad, acabado, vidrioId, ubicacion, conds, lados, subs, extras, opc}
   extras: {tipo:"perfil", clave, v, lv, h, lh} | {tipo:"herraje", herrajeId, cant, v, lv, h, lh}
   (v/h = número de cortes verticales/horizontales; lv/lh = largo en m, 0 = alto/ancho de la partida) */
function leerEditor(){
  const L = toMM($("in-w").value)||1800, H = toMM($("in-h").value)||1200;
  return {linea:st.linea, prodId:st.prod, cfg:st.cfg, ancho:L/1000, alto:H/1000,
    cantidad:Math.max(1, parseInt($("in-q").value)||1), acabado:$("in-acab").value, vidrioId:$("in-vid").value,
    ubicacion:($("in-ubi")&&$("in-ubi").value||"").trim(), noVid:!!($("in-novid")&&$("in-novid").checked),
    conds:{...st.conds}, lados:{...st.lados}, subs:JSON.parse(JSON.stringify(st.subs)), extras:JSON.parse(JSON.stringify(st.extras||[])), opc:{...st.opc}};
}
function cargarEnEditor(pd){
  // la línea se deduce del producto si la partida no la trae (o trae otra): sin ella el editor no muestra la receta
  const lin = pd.prodId && !prods(pd.linea||"").some(x=>x.id===pd.prodId) ? LINEAS.find(l=>prods(l).some(x=>x.id===pd.prodId)) : null;
  st.linea = lin || pd.linea; st.prod = pd.prodId; st.cfg = ESPEJO[pd.cfg] || pd.cfg; st.sel = null; st.selRow = null;
  st.conds = {...(pd.conds||{})}; st.opc = {...(pd.opc||{})}; st.lados = {...LADOS_STD, ...(pd.lados||{})}; st.subs = JSON.parse(JSON.stringify(pd.subs||{})); st.extras = JSON.parse(JSON.stringify(pd.extras||[]));
  $("in-w").value = (+pd.ancho).toFixed(2); $("in-h").value = (+pd.alto).toFixed(2); $("in-q").value = pd.cantidad||1;
  if(ACABADOS.includes(pd.acabado)) $("in-acab").value = pd.acabado;
  if(VIDRIOS.some(v=>String(v.id)===String(pd.vidrioId))){ $("in-vid").value = String(pd.vidrioId); if($("in-vid").value!==String(pd.vidrioId)){ $("in-vid").insertAdjacentHTML("beforeend", `<option value="${esc(pd.vidrioId)}">${esc(VIDRIOS.find(v=>String(v.id)===String(pd.vidrioId)).d)}</option>`); $("in-vid").value=String(pd.vidrioId); } }
  if($("in-ubi")) $("in-ubi").value = pd.ubicacion||"";
  if($("in-novid")) $("in-novid").checked = !!pd.noVid;
  render();
}
/* snap: precios guardados del proyecto (undefined = los del proyecto abierto, null = vigentes) */
/* Policarbonato celular: cada hoja se enmarca con Perfil H (clave PERHC, tramo 7.32 m) en todo su perímetro:
   2 cortes del ancho + 2 cortes del alto por hoja. Va como perfil para que se optimice por tramos con su sobrante. */
const esCelular = v => !!v && /policarbonato\s+celular/i.test(v.d||"");
function perfilHPolicarbonato(r, vid){
  if(!esCelular(vid) || !r.vidrio || !(r.vidrio.pzs>0 || (r.vidrio.piezas||[]).length)) return;
  const ps = (r.vidrio.piezas || [{n:r.vidrio.pzs, w:r.vidrio.w, h:r.vidrio.h}]).filter(x=>x.n>0 && x.w>0 && x.h>0); if(!ps.length) return;
  const cortes = ps.flatMap(x=>[{n:2*x.n, len:+x.w}, {n:2*x.n, len:+x.h}]);
  r.perfiles.push({key:"poli-h", clave:"PERHC", desc:"Perfil H p/policarbonato (perímetro de cada hoja)", cortes, m:"x", alt:[],
    formula: ps.map(x=>`${x.n} hoja(s) × (2 × ${(+x.w).toFixed(3)} + 2 × ${(+x.h).toFixed(3)})`).join(" + ")});
}
/* Perfiles de n mangetes (escalonado + junquillo + tapa bolsa) de la familia de un fijo; L y H en mm. null si la receta no es fijo. */
function perfilesMangete(p, cfgName, tv, L, H, n){
  const W = L/1000;
  if(p.tipo==="scavi"){
    const F = fijoFamilia(p, cfgName, tv||"SENCILLO"); if(!F) return null;
    const ok = cp => !cp.tv || cp.tv===(tv||"SENCILLO"), ps = F.cfg.perfiles.filter(ok);
    const tapa = ps.find(cp=>/^TAPA BOLSA/.test(up(cp.n))) || p.src.configs.flatMap(c=>c.perfiles).find(cp=>/^TAPA BOLSA/.test(up(cp.n)) && ok(cp)), s = F.hEsc;
    return {sinTapa:!tapa, filas:[F.esc, F.jun, tapa].filter(Boolean).map(cp=>({clave:cp.clave, desc:cp.n, claveReceta:cp.clave, cortes:[{n:s.n*n, len:W/s.d}]}))};
  }
  if(p.tipo!=="fijo") return null;
  const q = re => p.perfiles.find(x=>re.test(x.desc||"")), fs = p.perfiles.find(x=>/^bolsa/i.test(x.desc||"") && x.m==="sup");
  if(!q(/^escalonado/i)) return null;
  const len = (fs ? evalF(fs.corte, L, H) : L)/1000;
  return {sinTapa:!q(/^tapa/i), filas:[q(/^escalonado/i), q(/^junquillo/i), q(/^tapa/i)].filter(Boolean).map(x=>({clave:x.clave, desc:x.desc, base:x, cortes:[{n, len}]}))};
}
/* ---------- Mangetes horizontales en fijos (usuario) ----------
   Cada mangete = escalonado + junquillo + tapa bolsa de la familia del fijo (perfiles de vidrio sencillo o Duovent).
   opc.mangH = cantidad; opc.mangAlt = "0.80, 0.85, …" alto de cada sección en m, de abajo hacia arriba (opcional; si no, partes iguales). */
function seccionesMangete(n, A, alt){
  const a = String(alt||"").split(/[;,\s]+/).map(x=>parseFloat(x)).filter(x=>x>0);
  return a.length===n+1 ? a : Array(n+1).fill(A/(n+1));
}
function aplicarMangetes(r, p, cfgName, L, H, vid, opc){
  const n = Math.max(0, Math.min(12, parseInt(opc && opc.mangH)||0));
  if(!n || !r.fijo || !r.vidrio) return;
  const A = H/1000, M = perfilesMangete(p, cfgName, vid ? vid.tipo : "SENCILLO", L, H, n); if(!M) return;
  if(M.sinTapa) r.notas.push("Mangetes: la receta no tiene tapa bolsa para este vidrio; agréguela como extra.");
  M.filas.forEach((f,i)=>r.perfiles.push({alt:[], ...f, key:p.id+":mang:"+i, m:"f-mang", sufijo:"Mangete", calc:true, formula:`${n} mangete(s) × ancho`}));
  const v = r.vidrio, ps = v.piezas || [{n:v.pzs, w:v.w, h:v.h}], D = Math.max(0, A - ps[0].h), secs = seccionesMangete(n, A, opc.mangAlt), m = new Map();
  ps.forEach(pz=>secs.forEach(sh=>{ const h = Math.round((sh-D)*1000)/1000, k = pz.w+"x"+h, x = m.get(k) || {n:0, w:pz.w, h}; x.n += pz.n; m.set(k, x); }));
  v.piezas = [...m.values()]; v.pzs = v.piezas.reduce((a,x)=>a+x.n,0); v.orden = null; v.calcVidrio = true;
  v.fL = `${v.fL||"ancho"} · ${n} mangete(s): cada sección − ${Math.round(D*1000)} mm`;
  r.mang = {n, secs};
  const suma = secs.reduce((a,b)=>a+b,0);
  if(Math.abs(suma-A) > 0.005) r.notas.push(`Mangetes: las alturas suman ${suma.toFixed(3)} m y el fijo mide ${A.toFixed(3)} m.`);
  r.notas.push(`Mangetes horizontales: ${n}; vidrio en ${n+1} secciones (alto de la sección − ${Math.round(D*1000)} mm, por validar).`);
}
/* ---------- Intermedios en las hojas (usuario): verticales y horizontales por hoja ----------
   p.intermedioHoja = {clave, desc, d (mm que ocupa el intermedio entre vidrios)}; opc.intV / opc.intH por hoja. */
function aplicarIntermedios(r, p, opc){
  const mx = p.tipo==="fijo" ? 12 : 4;
  const nv = Math.max(0, Math.min(mx, parseInt(opc && opc.intV)||0)), nh = Math.max(0, Math.min(mx, parseInt(opc && opc.intH)||0));
  if(!(nv||nh) || !p.intermedioHoja || !r.vidrio) return;
  const I = p.intermedioHoja, d = (+I.d||20)/1000, v = r.vidrio, ps = v.piezas || [{n:v.pzs, w:v.w, h:v.h}], cortes = [], m = new Map(), r3 = x=>Math.round(x*1000)/1000;
  ps.forEach(pz=>{ const w2 = r3((pz.w-nv*d)/(nv+1)), h2 = r3((pz.h-nh*d)/(nh+1));
    if(nv) cortes.push({n:pz.n*nv, len:pz.h});
    if(nh) cortes.push({n:pz.n*nh*(nv+1), len:w2});
    const k = w2+"x"+h2, x = m.get(k) || {n:0, w:w2, h:h2}; x.n += pz.n*(nv+1)*(nh+1); m.set(k, x); });
  r.perfiles.push({key:p.id+":inthoja", clave:I.clave, desc:I.desc||"Intermedio", cortes, m:"inter", alt:[], base:I, calc:true,
    formula:`por hoja: ${nv} vertical(es) × alto del vidrio${nh?` + ${nh*(nv+1)} horizontal(es) × ancho de vidrio`:""}`});
  // Fijo modulado (usuario, 2026-12-10): cada intermedio lleva 2 junquillos, uno por cada vidrio que sujeta (sencillo o Duovent, el de la receta)
  const J = I.junquillos && r.perfiles.find(x=>x.m==="jun");
  if(J) r.perfiles.push({key:p.id+":intjun", clave:J.clave, desc:J.desc+" de intermedio (2 por intermedio)", cortes:cortes.map(c=>({...c, n:2*c.n})), m:"inter", alt:[], base:J.base||J, calc:true,
    formula:"2 junquillos por cada pieza de intermedio"});
  v.piezas = [...m.values()]; v.pzs = v.piezas.reduce((a,x)=>a+x.n,0); v.orden = null; v.calcVidrio = true;
  // Separador Duovent: va en el perímetro de cada vidrio, así que crece con la división
  const sep = r.herrajes.find(h=>String(h.hid||"").startsWith("sep:"));
  if(sep && sep.qty && sep.qty.ml>0){ const pu = sep.imp/sep.qty.ml, ml = v.piezas.reduce((a,x)=>a + x.n*2*(x.w + x.h), 0);
    sep.qty = {ml}; sep.imp = ml*pu; sep.cantTxt = ml.toFixed(2)+" m"; sep.formula = `${v.pzs} vidrio(s) × 2 × (ancho + alto)`; }
  r.grid = {cols:nv+1, rows:nh+1};
  r.notas.push(`Intermedios por hoja: ${nv} vertical(es) y ${nh} horizontal(es) ${I.clave}; vidrio dividido en ${(nv+1)*(nh+1)} por hoja (${Math.round(d*1000)} mm por intermedio, por validar).`);
}
/* ---------- Cancel combinado (usuario): varias recetas en una sola partida ----------
   pd.secciones = [pd de cada receta + fila] (fila 1 = abajo; misma fila = lado a lado, de izquierda a derecha)
   pd.uniones = {"1-2": "mangete" | "moldura" | "directa"} entre filas consecutivas.
   mangete = escalonado + junquillo + tapa bolsa de la sección de abajo (sustituye su lado superior y el inferior de la de arriba);
   moldura = moldura de unión a lo largo de la unión (Mulión exterior A.D.S-70); directa = cada sección completa (puerta + antepecho).
   s.incl = {menor (m), lado "izq"|"der"}: la sección se dibuja con el lado superior inclinado (se cotiza rectangular). */
const MOLDURA_UNION = {clave:"22581", desc:"Mulión exterior A.D.S-70 (moldura de unión)"};
function filasDe(pd){
  const m = new Map(); (pd.secciones||[]).forEach((s,i)=>{ const f = +s.fila||1; if(!m.has(f)) m.set(f, []); m.get(f).push({s, i}); });
  return [...m.entries()].sort((a,b)=>a[0]-b[0]).map(([f,ss])=>({f, ss, w:ss.reduce((a,x)=>a+(+x.s.ancho||0),0), h:Math.max(...ss.map(x=>+x.s.alto||0))}));
}
/* Medida total de una partida en m: en el combinado sale de sus secciones (ancho de la fila más ancha × suma de altos) */
function medidasPd(pd){
  if(!pd || !pd.secciones) return {w:+(pd&&pd.ancho)||0, h:+(pd&&pd.alto)||0};
  const m = medidasComb(pd); return {w:m.w, h:m.h};
}
/* Unión con tubo (usuario, 2026-12-11): un perfil entre secciones (p. ej. tubo 4"x2" parado entre fijo y hojas) que SUMA su
   grosor a la medida total: entre filas al alto, lado a lado al ancho de su fila. pd.uniones[key] = "tubo"; pd.tubos[key] = {clave, desc, grosor (m)}. */
const TUBO_DEF = {clave:"TUBO-4X2", desc:'Tubo 4" x 2"', grosor:0.1016};
const tuboDe = (pd, key) => ({...TUBO_DEF, ...(((pd&&pd.tubos)||{})[key]||{})});
function medidasComb(pd){
  const fs = filasDe(pd), U = pd.uniones||{}, gF = {};
  let gH = 0;
  for(let k=0;k<fs.length-1;k++){ const key = fs[k].f+"-"+fs[k+1].f; if(U[key]==="tubo") gH += +tuboDe(pd,key).grosor||0; }
  fs.forEach(f=>{ gF[f.f] = 0; f.ss.slice(0,-1).forEach((x,j)=>{ const key = `${f.f}:${j+1}-${j+2}`; if(U[key]==="tubo") gF[f.f] += +tuboDe(pd,key).grosor||0; }); });
  return {fs, gH, gF, w:fs.length ? Math.max(...fs.map(f=>f.w + gF[f.f])) : 0, h:fs.reduce((a,f)=>a+f.h,0) + gH};
}
/* Marco perimetral del combinado (usuario, 2026-12-11): un perfil que rodea todo el cancel (p. ej. U invertida de bolsa S-140:
   superior + 2 laterales) con cortes del ancho / alto TOTAL. Los fijos pierden sus lados que quedan en ese perímetro (no se cuenta
   doble la bolsa). pd.marco = {clave, sup, izq, der, inf}. */
const MARCO_LADOS = ["sup","izq","der","inf"];
const lineaDe = p => p.src ? p.src.linea : (LINEAS.find(l=>prods(l).some(x=>x.id===p.id))||"");
/* Uniones entre canceles distintos (usuario, 2026-12-10):
   - fijo + ventana/puerta de la MISMA serie → mulión / moldura de unión de esa serie a lo largo de la unión
     (S-50, S-60, S-140 y S-150 no tienen mulión → unión directa);
   - fijo + producto de OTRA serie (perfiles de distinto tamaño) → tapa lisa de la serie del FIJO donde remata el otro;
   - fijo + fijo encimados → mangete (tapa bolsa); dos productos que no son fijos → directa. */
const MULION = {'2"':{clave:"7792", desc:'Moldura de unión 2"'}, '3"':{clave:"10266", desc:'Moldura de unión 3"'}, "S-35":{clave:"12622", desc:"Mulión exterior S-35"},
  "S-45":{clave:"62042", desc:"Moldura de unión S-45"}, "S-70":{clave:"22581", desc:"Mulión exterior A.D. S-70"}, "S-80":{clave:"62012", desc:"Moldura de unión S-80"}};
const TAPA_LISA = {'2"':{clave:"24051", desc:'Tapa lisa 2"'}, '3"':{clave:"27316", desc:'Tapa lisa 3"'}, "S-70":{clave:"32563", desc:"Tapa lisa A.D. S-70"}};
function serieDe(p){
  const n = String(p && p.nombre || ""); let m = n.match(/\bS(?:ERIE)?[\s.-]*(\d{2,3})\b/i); if(m) return "S-"+m[1];
  m = n.match(/\b([23])\s*"/); return m ? m[1]+'"' : "";
}
/* ¿La sección es un fijo? (recetas Cuprum tipo fijo, fijos SCAVi y antepechos) */
const esFijoR = r => !!(r && (r.fijo || r.p.tipo==="fijo" || (/\b(FIJO|ANTEPECHO)\b/i.test(r.p.nombre||"") && !/MOSQUITERO/i.test(r.p.nombre||""))));
/* Unión sugerida entre dos secciones */
function unionPar(a, b){
  if(!a || !b) return "directa";
  const fa = esFijoR(a), fb = esFijoR(b);
  if(fa && fb) return "mangete";
  if(!fa && !fb) return "directa";
  const F = fa ? a : b, O = fa ? b : a, sf = serieDe(F.p), so = serieDe(O.p);
  if(sf && sf===so) return MULION[sf] ? "moldura" : "directa";
  return "tapa";
}
/* Unión sugerida entre dos filas: mangete si todas son fijos; si no, «auto» (cada par según unionPar) */
function unionDefecto(Rlo, Rhi){ return Rlo.every(r=>r && r.fijo) && Rhi.every(r=>r && r.fijo) ? "mangete" : "auto"; }
/* Pares de secciones que se tocan: entre filas (horizontal, por traslape de anchos, alineadas a la izquierda) y lado a lado (vertical) */
function paresUnion(filas){
  const out = [], xs = f => { let x = 0; return f.ss.map(s=>{ const a = x; x += +s.s.ancho||0; return [a, x]; }); };
  for(let k=0;k<filas.length-1;k++){ const lo = filas[k], hi = filas[k+1], A = xs(lo), B = xs(hi);
    lo.ss.forEach((a,i)=>hi.ss.forEach((b,j)=>{ const len = Math.min(A[i][1], B[j][1]) - Math.max(A[i][0], B[j][0]);
      if(len > 0.005) out.push({key:lo.f+"-"+hi.f, a:a.i, b:b.i, len, dir:"h"}); })); }
  filas.forEach(f=>f.ss.slice(0,-1).forEach((a,j)=>{ const b = f.ss[j+1];
    out.push({key:`${f.f}:${j+1}-${j+2}`, a:a.i, b:b.i, len:Math.min(+a.s.alto||0, +b.s.alto||0), dir:"v", fila:f.f}); }));
  return out;
}
function filaPrecio(x, acab){
  const cat = perfilCat(x.clave, x.acabadoFijo || acab); x.cat = cat; x.ml = x.cortes.reduce((a,c)=>a+c.n*c.len,0);
  x.pu = cat ? cat.pml : 0; x.precioFuente = cat ? (cat.est==="pend" ? "pend" : "scavi") : "sin"; x.imp = x.ml*x.pu; return x;
}
function buildCombinado(pd){
  const acab = pd.acabado, filas = filasDe(pd), notas = [], perfiles = [], uniones = [];
  const Rs = pd.secciones.map(s=>buildPartida0({...s, cantidad:1, acabado:s.acabado||acab}));
  if(!Rs.length || Rs.some(x=>!x)) return null;
  const MED = medidasComb(pd), MK = pd.marco && pd.marco.clave ? pd.marco : null, mLados = MK ? MARCO_LADOS.filter(l=>MK[l]) : [];
  // Pijas de instalación de los fijos: solo en el perímetro exterior del cancel (sin los lados que se unen con otra sección
  // ni los que cubre el marco perimetral). Al fijo se le quitan los lados que da el marco.
  filas.forEach((f,k)=>f.ss.forEach((x,j)=>{ const w = +x.s.ancho||0, h = +x.s.alto||0, r = Rs[x.i];
    const borde = {sup:k===filas.length-1, inf:k===0, izq:j===0, der:j===f.ss.length-1};
    const cub = mLados.filter(l=>borde[l]);
    if(r.fijo && cub.length){ r.perfiles = r.perfiles.filter(p=>!cub.includes(p.lado)); r.fijo = {...r.fijo, lados:{...r.fijo.lados}}; cub.forEach(l=>{ r.fijo.lados[l] = "marco"; }); }
    const comp = (k>0 ? w : 0) + (k<filas.length-1 ? w : 0) + (j>0 ? h : 0) + (j<f.ss.length-1 ? h : 0) + cub.reduce((a,l)=>a+(l==="sup"||l==="inf" ? w : h), 0);
    fijacionFijo(r, Math.max(0, 2*(w+h) - comp)); }));
  const U = pd.uniones||{}, conMangete = new Set(), tipos = new Map();
  for(let k=0;k<filas.length-1;k++){
    const lo = filas[k], hi = filas[k+1], key = lo.f+"-"+hi.f, Rlo = lo.ss.map(x=>Rs[x.i]), Rhi = hi.ss.map(x=>Rs[x.i]);
    if((U[key] || unionDefecto(Rlo, Rhi))!=="mangete") continue;
    const ms = lo.ss.map(x=>{ const r = Rs[x.i]; return perfilesMangete(r.p, r.cfg, r.vidrio.tipo, (+x.s.ancho)*1000, (+x.s.alto)*1000, 1); });
    if(ms.some(m=>!m) || !Rlo.every(r=>r.fijo) || !Rhi.every(r=>r.fijo)){ notas.push(`Unión ${key}: el mangete solo aplica entre fijos; se usó la unión sugerida.`); continue; }
    Rlo.forEach(r=>{ r.perfiles = r.perfiles.filter(x=>x.lado!=="sup"); }); Rhi.forEach(r=>{ r.perfiles = r.perfiles.filter(x=>x.lado!=="inf"); });
    ms.forEach((m,j)=>m.filas.forEach((x,q)=>perfiles.push(filaPrecio({alt:[], ...x, key:`comb:${key}:${j}:${q}`, m:"cu:"+key, sufijo:"Mangete de unión", calc:true, formula:"unión: ancho de la sección de abajo"}, acab))));
    if(ms.some(m=>m.sinTapa)) notas.push(`Unión ${key}: la receta no tiene tapa bolsa para este vidrio.`);
    conMangete.add(key); tipos.set(key, new Set(["mangete"]));
  }
  const fakeR = {notas};
  paresUnion(filas).forEach((u,n)=>{
    if(conMangete.has(u.key)) return;
    const a = Rs[u.a], b = Rs[u.b], sug = unionPar(a, b), pedida = U[u.key];
    let t = pedida && pedida!=="auto" && pedida!=="mangete" ? pedida : (sug==="mangete" ? "directa" : sug);
    const F = esFijoR(a) ? a : esFijoR(b) ? b : null, sF = F ? serieDe(F.p) : "", orient = u.dir==="h" ? "horizontal" : "vertical";
    const donde = `${a.p.nombre} con ${b.p.nombre}`;
    if(t==="tubo"){
      const T = tuboDe(pd, u.key), c = perfilCat(T.clave, acab);
      const x = filaPrecio({key:`comb:${u.key}:tubo:${n}`, clave:T.clave, desc:c ? c.nombre : T.desc, sufijo:`Unión ${orient} (suma ${Math.round((+T.grosor||0)*1000)} mm)`, cortes:[{n:1, len:u.len}], m:"cu:"+u.key, alt:[], calc:true,
        formula:`tubo entre secciones: ${u.dir==="h"?"ancho":"alto"} común`}, acab);
      partirLargos(x, x.cat, "", 0, fakeR); if(x.empalme) filaPrecio(x, acab); perfiles.push(x);
    } else if(t==="moldura"){
      const M = MULION[sF] || MULION[serieDe(a.p)] || MULION[serieDe(b.p)] || pd.moldura || MOLDURA_UNION;
      const x = filaPrecio({key:`comb:${u.key}:mol:${n}`, clave:M.clave, desc:M.desc, sufijo:`Unión ${orient}`, cortes:[{n:1, len:u.len}], m:"cu:"+u.key, alt:[], calc:true,
        formula:`unión ${orient}: ${u.dir==="h"?"ancho":"alto"} común`}, acab);
      partirLargos(x, x.cat, "", 0, fakeR); if(x.empalme) filaPrecio(x, acab); perfiles.push(x);
    } else if(t==="tapa"){
      const T = TAPA_LISA[sF];
      if(!T) notas.push(`Unión ${orient} ${donde}: lleva tapa lisa ${sF||"de la serie del fijo"}, que no está en el catálogo; agréguela como extra.`);
      else { const x = filaPrecio({key:`comb:${u.key}:tapa:${n}`, clave:T.clave, desc:T.desc, sufijo:`Remate ${orient}`, cortes:[{n:1, len:u.len}], m:"cu:"+u.key, alt:[], calc:true,
        formula:`tapa lisa del fijo donde remata el otro cancel: ${u.dir==="h"?"ancho":"alto"} común`}, acab);
        partirLargos(x, x.cat, "", 0, fakeR); if(x.empalme) filaPrecio(x, acab); perfiles.push(x); }
    }
    if(!tipos.has(u.key)) tipos.set(u.key, new Set()); tipos.get(u.key).add(t);
  });
  tipos.forEach((s,key)=>uniones.push({key, t:[...s].join("+")}));
  const W = MED.w, Ht = MED.h, herrajes = [], usados = {p:new Set(), h:new Set(), v:new Set()};
  // Marco perimetral: un corte por lado con el ancho / alto total (incluye el grosor de los tubos)
  if(MK){
    const c = perfilCat(MK.clave, acab), nom = c ? c.nombre : (MK.desc || String(MK.clave));
    mLados.forEach(l=>{ const horiz = l==="sup"||l==="inf", len = horiz ? W : Ht;
      const x = filaPrecio({key:"comb:marco:"+l, clave:String(MK.clave), desc:nom, sufijo:"Marco perimetral · "+LADO_TXT[l], cortes:[{n:1, len}], m:"cm-"+l, alt:[], calc:true,
        formula:`marco perimetral: ${horiz?"ancho":"alto"} total`}, acab);
      partirLargos(x, x.cat, "", 0, fakeR); if(x.empalme) filaPrecio(x, acab); perfiles.push(x); });
    // se fija al vano: pija de instalación 10x3 a cada 40 cm del marco + un taquete por pija
    const mlM = mLados.reduce((a,l)=>a+(l==="sup"||l==="inf" ? W : Ht), 0), nP = Math.ceil(mlM/0.40 - 1e-9);
    [[H_PIJA_INST, "marco perimetral, 1 cada 40 cm"], [H_TAQUETE, "uno por pija del marco"]].forEach(([hid, nota])=>{ const h = HERR.get(hid); if(!h || !(nP>0)) return;
      herrajes.push({hid, clave:h.clave||"", desc:h.d+" · "+nota, qty:{pz:nP}, cantTxt:nP+" pza", puTxt:mxn(h.pu)+"/pza", imp:nP*(+h.pu||0), tags:[]}); usados.h.add(hid); });
  }
  // Sustituciones hechas desde la elevación del combinado (marco, tubos y uniones): pd.subs[key] = {clave, desc}
  const SUBS = pd.subs || {};
  perfiles.forEach(x=>{ x.claveOrig = x.clave; const s = SUBS[x.key]; if(!s || !s.clave) return;
    x.clave = String(s.clave); const c = perfilCat(x.clave, acab); x.desc = c ? c.nombre : (s.desc || x.clave); filaPrecio(x, acab); });
  Rs.forEach((r,i)=>{
    r.perfiles.forEach(x=>perfiles.push({...x, key:"s"+i+":"+x.key, seccion:i}));
    r.herrajes.forEach(h=>herrajes.push({...h, seccion:i}));
    r.notas.forEach(n=>notas.push(`${r.p.nombre}: ${n}`));
    ["p","h","v"].forEach(k=>r.usados[k].forEach(x=>usados[k].add(x)));
  });
  perfiles.forEach(x=>{ if(x.cat) usados.p.add(x.cat._k); });
  const vs = Rs.map(r=>r.vidrio), v0 = vs.find(v=>!v.sinVidrio) || vs[0];
  if(new Set(vs.filter(v=>!v.sinVidrio).map(v=>String(v.id))).size > 1) notas.push("Las secciones llevan vidrios distintos; la partida muestra el primero.");
  const sepMl = vs.reduce((a,v)=>a+(v.sep?v.sep.ml:0),0), sepImp = vs.reduce((a,v)=>a+(v.sepImp||0),0);
  const V = {...v0, piezas:vs.flatMap(v=>v.sinVidrio ? [] : (v.piezas||[{n:v.pzs, w:v.w, h:v.h}])), orden:null,
    m2:vs.reduce((a,v)=>a+(v.m2||0),0), imp:vs.reduce((a,v)=>a+(v.imp||0),0), sep: sepMl ? {...(vs.find(v=>v.sep)||{}).sep, ml:sepMl} : null, sepImp,
    calcVidrio:vs.some(v=>v.calcVidrio), sinVidrio:vs.every(v=>v.sinVidrio), medida:vs.every(v=>v.medida==="ok") ? "ok" : "verificar",
    motivo:[...new Set(vs.map(v=>v.motivo).filter(Boolean))].join(" · ")};
  V.pzs = V.piezas.reduce((a,x)=>a+x.n,0);
  const sP = perfiles.reduce((a,x)=>a+x.imp,0), sH = herrajes.reduce((a,x)=>a+x.imp,0), sV = V.imp;
  const tubosTxt = [...new Set(perfiles.filter(x=>/:tubo:/.test(x.key)).map(x=>String(x.desc).toLowerCase()))];
  const UT = {mangete:"mangete", moldura:"mulión", tapa:"tapa lisa", directa:"unión directa", tubo:"unión con "+(tubosTxt.join(", ")||"tubo")};
  const marcoTxt = MK ? `marco perimetral ${String((perfiles.find(x=>x.key.startsWith("comb:marco:"))||{}).desc||MK.clave).toLowerCase()} (${mLados.map(l=>({sup:"superior",izq:"lateral izq.",der:"lateral der.",inf:"inferior"})[l]).join(", ")})` : "";
  const composTxt = filas.map((f,k)=>`${k===0?"abajo":k===filas.length-1?"arriba":"fila "+(k+1)}: ${f.ss.map(x=>`${Rs[x.i].p.nombre} ${pd.secciones[x.i].cfg} ${(+x.s.ancho).toFixed(2)} × ${(+x.s.alto).toFixed(2)} m`).join(" + ")}`).join(" · ")
    + (uniones.length ? " · " + [...new Set(uniones.flatMap(u=>u.t.split("+")))].map(t=>UT[t]||t).join(", ") : "") + (marcoTxt ? " · " + marcoTxt : "");
  return {p:{id:"comb", tipo:"combinado", nombre:pd.nombre||"Cancel combinado", src:{linea:[...new Set(Rs.map(r=>lineaDe(r.p)))].filter(Boolean).join(" + ")}},
    pd, L:W*1000, H:Ht*1000, q:Math.max(1, parseInt(pd.cantidad)||1), acabado:acab, cfg:pd.cfg||"", draw:{code:"", tipo:"combinado"},
    perfiles, herrajes, vidrio:V, notas, estado:"combinado", sP, sH, sV, unit:sP+sH+sV, rellenoTxt:"",
    usados:{p:[...usados.p], h:[...usados.h], v:[...usados.v]}, combinado:{filas, Rs, uniones, med:MED, marco:MK ? mLados : []}, composTxt};
}
function combSVG(R, VW, VH, SEL, OPC){
  const padL=14, padR=48, padT=8, padB=30, aw=VW-padL-padR, ah=VH-padT-padB, ratio=R.H/R.L;
  let fw=aw, fh=fw*ratio; if(fh>ah){ fh=ah; fw=fh/ratio; }
  const x0=padL+(aw-fw)/2, y0=padT+(ah-fh)/2, sc=fw/R.L*1000, {filas, Rs} = R.combinado, pd = R.pd||{}, U = pd.uniones||{};
  // SEL en el combinado: {sec, m} (perfil de una sección) o {m} (marco "cm-…" / unión "cu:…")
  const S = SEL && typeof SEL==="object" ? SEL : null, onC = m => S && S.sec==null && S.m===m;
  const barra = (m, x, y, w, h, tit, cls) => `<rect class="mem ${cls||""}${onC(m)?" on":""}" data-m="${esc(m)}" x="${x}" y="${y}" width="${Math.max(1,w)}" height="${Math.max(1,h)}"><title>${esc(tit)}</title></rect>`;
  const tit = m => { const r = (R.perfiles||[]).find(x=>x.m===m && x.seccion==null); return r ? `${r.clave} · ${r.desc}${r.sufijo?" · "+r.sufijo:""}` : m; };
  let s=`<svg viewBox="0 0 ${VW} ${VH}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Elevación del cancel combinado"><defs>`, cuerpo="", uniones="", acc=0;
  filas.forEach((f,k)=>{ let ax=0; const yB = y0+fh-acc*sc;
    f.ss.forEach(({s:sec,i},j)=>{ const w=(+sec.ancho)*sc, h=(+sec.alto)*sc, x=x0+ax*sc, y=yB-h;
      let sub = elevSVG(Rs[i], w, h, S && S.sec===i ? S.m : null, {sub:true, sinBastidor:!!(OPC && OPC.sinBastidor)}).replace(/^<svg /, `<svg x="${x}" y="${y}" width="${w}" height="${h}" `);
      const I = sec.incl;
      if(I && +I.menor>=0 && +I.menor<+sec.alto){ const dh=((+sec.alto)-(+I.menor))*sc, id="cl"+(++GV);
        const pts = I.lado==="izq" ? `${x},${y+dh} ${x+w},${y} ${x+w},${y+h} ${x},${y+h}` : `${x},${y} ${x+w},${y+dh} ${x+w},${y+h} ${x},${y+h}`;
        s += `<clipPath id="${id}"><polygon points="${pts}"/></clipPath>`;
        sub = `<g clip-path="url(#${id})">${sub}</g><line class="dimline" style="stroke:currentColor;stroke-width:1.4" x1="${x}" y1="${I.lado==="izq"?y+dh:y}" x2="${x+w}" y2="${I.lado==="izq"?y:y+dh}"/>`; }
      cuerpo += `<g data-sec="${i}">${sub}</g>`; ax += +sec.ancho;
      // unión lado a lado: tubo (con su grosor) o marca delgada si hay perfil de unión
      if(j<f.ss.length-1){ const key=`${f.f}:${j+1}-${j+2}`, xj=x0+ax*sc;
        if(U[key]==="tubo"){ const g=(+tuboDe(pd,key).grosor||0)*sc; uniones += barra("cu:"+key, xj, y, g, h, tit("cu:"+key), "tubo"); ax += +tuboDe(pd,key).grosor||0; }
        else if((R.perfiles||[]).some(x=>x.m==="cu:"+key)) uniones += barra("cu:"+key, xj-2.5, y, 5, h, tit("cu:"+key)); }
    });
    const yt = yB - f.h*sc, xd = x0+fw+12;
    cuerpo += `<line class="dimline" x1="${xd}" y1="${yt}" x2="${xd}" y2="${yB}"/><line class="dimline" x1="${xd-4}" y1="${yt}" x2="${xd+4}" y2="${yt}"/><line class="dimline" x1="${xd-4}" y1="${yB}" x2="${xd+4}" y2="${yB}"/><text class="dim" x="${xd+6}" y="${(yt+yB)/2}" transform="rotate(90 ${xd+6} ${(yt+yB)/2})" text-anchor="middle">${m3(f.h)} m</text>`;
    acc += f.h;
    // unión entre esta fila y la de arriba: tubo (suma su grosor al alto) o marca delgada
    if(k<filas.length-1){ const key=f.f+"-"+filas[k+1].f, fwF=Math.max(f.w, filas[k+1].w)*sc;
      if(U[key]==="tubo"){ const g=+tuboDe(pd,key).grosor||0; uniones += barra("cu:"+key, x0, yt-g*sc, fwF, g*sc, tit("cu:"+key), "tubo"); acc += g; }
      else if((R.perfiles||[]).some(x=>x.m==="cu:"+key)) uniones += barra("cu:"+key, x0, yt-2.5, fwF, 5, tit("cu:"+key)); }
  });
  // Marco perimetral encima del borde del cancel
  const mL = R.combinado.marco||[], t = Math.max(4, 0.06*sc);
  mL.forEach(l=>{ const m="cm-"+l;
    uniones += l==="sup" ? barra(m, x0, y0, fw, t, tit(m), "marco") : l==="inf" ? barra(m, x0, y0+fh-t, fw, t, tit(m), "marco")
      : barra(m, l==="izq" ? x0 : x0+fw-t, y0, t, fh, tit(m), "marco"); });
  s += "</defs>" + cuerpo + uniones;
  const yd=y0+fh+12; s+=`<line class="dimline" x1="${x0}" y1="${yd}" x2="${x0+fw}" y2="${yd}"/><line class="dimline" x1="${x0}" y1="${yd-4}" x2="${x0}" y2="${yd+4}"/><line class="dimline" x1="${x0+fw}" y1="${yd-4}" x2="${x0+fw}" y2="${yd+4}"/><text class="dim" x="${x0+fw/2}" y="${yd+13}" text-anchor="middle">${m3(R.L/1000)} m</text>`;
  if(filas.length>1){ const xd=x0+fw+30; s+=`<line class="dimline" x1="${xd}" y1="${y0}" x2="${xd}" y2="${y0+fh}"/><line class="dimline" x1="${xd-4}" y1="${y0}" x2="${xd+4}" y2="${y0}"/><line class="dimline" x1="${xd-4}" y1="${y0+fh}" x2="${xd+4}" y2="${y0+fh}"/><text class="dim" x="${xd+6}" y="${y0+fh/2}" transform="rotate(90 ${xd+6} ${y0+fh/2})" text-anchor="middle">${m3(R.H/1000)} m</text>`; }
  return s+"</svg>";
}
/* Vinil de vidrio (usuario): va en todo el perímetro de cada vidrio. Si mangetes o intermedios dividen el vidrio,
   el vinil de la receta (EP-2609, cuña EP-2610) crece en la misma proporción que la suma de perímetros de los vidrios. */
const VINIL_VIDRIO = /EP-?2609|EP-?2610|vinil cu[ñn]a|empaque cu[ñn]a/i;
function perimVidrio(r){
  const v = r.vidrio; if(!v) return 0;
  return (v.piezas || [{n:v.pzs, w:v.w, h:v.h}]).reduce((a,x)=>a + (+x.n||0)*2*((+x.w||0)+(+x.h||0)), 0);
}
function vinilPorVidrio(r, per0){
  const per1 = perimVidrio(r); if(!(per0>0) || !(per1>per0+1e-6)) return;
  const k = per1/per0;
  r.herrajes.forEach(h=>{
    if(!(h.qty && h.qty.ml>0) || !VINIL_VIDRIO.test(h.desc||"")) return;
    const ml = h.qty.ml*k;
    h.cantTxt = String(h.cantTxt||"").replace(/\d+(?:\.\d+)?\s*ml?\b/, ml.toFixed(2)+" ml");
    h.qty = {...h.qty, ml}; h.imp = (+h.imp||0)*k;
    h.desc += ` · perímetro de cada vidrio (${per1.toFixed(2)} m)`;
  });
}
/* Reglas generales del usuario (2026-12-01)
   · Calzas de neopreno: 2 por cada vidrio sentado sobre perfil de aluminio (cualquier cancel con vidrio).
   · Fijos: pija de instalación 10x3 = 1 cada 40 cm del perímetro del cancel (redondeado hacia arriba);
     taquetes de plástico = suma de pijas de instalación 10x2 + 10x3 + 10x4. */
const H_CALZA = "3", H_PIJA_INST = "4", H_TAQUETE = "5";
const esPijaInst = h => String(h.hid)!==H_TAQUETE && (/^(?:[^·]*→\s*)?PIJA\s+(DE\s+)?INSTALACI[OÓ]N/i.test(h.desc||"") || ["27", H_PIJA_INST].includes(String(h.hid)));
function ponerPz(r, hid, pz, nota){
  const rows = r.herrajes.filter(h=>String(h.hid)===hid), sh = HERR.get(hid);
  if(!rows.length){ if(!sh || !(pz>0)) return;
    r.herrajes.push({hid, clave:sh.clave||"", desc:sh.d+(nota?" · "+nota:""), qty:{pz}, cantTxt:pz+" pza", puTxt:mxn(sh.pu)+"/pza", imp:pz*(+sh.pu||0), tags:[]}); return; }
  const h = rows[0], pu = (h.qty && h.qty.pz>0) ? (+h.imp||0)/h.qty.pz : (+(sh&&sh.pu)||0);
  Object.assign(h, {qty:{pz}, cantTxt:pz+" pza", imp:pz*pu}); if(nota && !h.desc.includes(nota)) h.desc = h.desc.replace(/ · 2 por vidrio$/,"")+" · "+nota;
  r.herrajes = r.herrajes.filter(x=>!(String(x.hid)===hid && x!==h));
}
const SIN_CALZA_LINEAS = new Set(["Canceles Templados","Espejos","Barandales"]);
function vidriosSentados(r, p, cfgName, L){
  const v = r.vidrio; if(!v || v.sinVidrio || /policarbonato/i.test(v.d||"")) return 0;
  const ps = v.piezas || [{n:v.pzs, w:v.w, h:v.h}], m = parseInt((String(cfgName).match(/(\d+)\s*M[OÓ]DULO/i)||[])[1])||1;
  // SCAVi cotiza el vidrio del fijo en bruto (una pieza del ancho total): cada módulo es un vidrio
  return ps.reduce((a,x)=>a + (+x.n||0)*(m>1 && +x.w >= L/1000-0.001 ? m : 1), 0);
}
function calzasPorVidrio(r, p, cfgName, L){
  if(["espejoOpc","puertaOpc"].includes(p.tipo) || SIN_CALZA_LINEAS.has(lineaDe(p))) return;
  const n = vidriosSentados(r, p, cfgName, L); if(n>0) ponerPz(r, H_CALZA, 2*n, "2 por vidrio");
}
function fijacionFijo(r, perimM){
  let sinPijas = false;
  if(r.fijo && r.herrajes.some(h=>String(h.hid)===H_PIJA_INST)){ const n = Math.ceil(perimM/0.40 - 1e-9);
    if(n>0) ponerPz(r, H_PIJA_INST, n, "1 cada 40 cm del perímetro");
    else { r.herrajes = r.herrajes.filter(h=>String(h.hid)!==H_PIJA_INST); sinPijas = true; } }   // en un combinado puede no tocar el vano (lo fija el marco)
  // Recetas con pija "1 cada 40 cm del perímetro" (fórmula …/400, p. ej. ventana corrediza S-70): mismo conteo, sin los lados
  // que se unen con otra sección del combinado
  if(!r.fijo) r.herrajes.filter(h=>esPijaInst(h) && /\/400/.test(h.formula||"")).map(h=>String(h.hid)).forEach(hid=>{
    const n = Math.ceil(perimM/0.40 - 1e-9);
    if(n>0) ponerPz(r, hid, n, ""); else { r.herrajes = r.herrajes.filter(h=>String(h.hid)!==hid); sinPijas = true; } });
  // cualquier cancel: 1 taquete de plástico por cada pija de instalación (de cualquier medida)
  const t = r.herrajes.filter(esPijaInst).reduce((a,h)=>a+(+(h.qty&&h.qty.pz)||0),0);
  const otroTaq = r.herrajes.some(h=>String(h.hid)!==H_TAQUETE && /TAQUETE/i.test(h.desc||""));   // p. ej. taquete de plomo de la receta: ya lleva su taquete
  if(t>0 && !otroTaq) ponerPz(r, H_TAQUETE, t, "uno por pija de instalación");
  else if(sinPijas) r.herrajes = r.herrajes.filter(h=>String(h.hid)!==H_TAQUETE);
}
/* Cortes más largos que el tramo (usuario, 2026-12-01): se parten con empalme. Si el corte es del ancho de un cancel
   con módulos u hojas, se parte en los parteluces más cercanos a partes iguales; si no, en partes iguales. */
function partirLargos(x, cat, cfgName, L, r){
  const tramo = cat && +cat.tramo; if(!(tramo>0) || !x.cortes.some(c=>+c.len > tramo+1e-6)) return;
  const nm = String(cfgName||""), m = parseInt((nm.match(/(\d+)\s*M[OÓ]DULO/i)||[])[1]) || (/^[XO]+$/i.test(nm) ? nm.length : 1), W = L/1000;
  const r3 = v => Math.round(v*1000)/1000, avisos = [];
  x.cortes = x.cortes.flatMap(c=>{
    const len = +c.len; if(len <= tramo+1e-6) return [c];
    const k = Math.ceil(len/tramo - 1e-9); let piezas = null;
    if(m>1 && Math.abs(len-W) < 0.06*W && m>=k){
      const g = Array.from({length:k}, (_,i)=>Math.floor(m*(i+1)/k) - Math.floor(m*i/k));   // módulos por pieza, lo más parejo posible
      piezas = g.map(q=>r3(len*q/m)); if(piezas.some(pz=>pz > tramo+1e-6)) piezas = null;
    }
    const sobreParteluz = !!piezas;
    if(!piezas) piezas = Array(k).fill(r3(len/k));
    avisos.push(`${(x.clave||"")} ${len.toFixed(2)} m → ${piezas.map(v=>v.toFixed(3)).join(" + ")} m${sobreParteluz?" (empalme sobre parteluz)":" (empalme)"}`);
    return piezas.map(len=>({...c, len}));
  });
  x.empalme = true; x.formula = (x.formula ? x.formula+" · " : "") + "partido por ser más largo que el tramo";
  r.notas.push("Cortes más largos que el tramo, partidos con empalme: " + avisos.join("; ") + ".");
}
function buildPartida(pd, snap){ const R = conPrecios(snap===undefined ? SNAP : snap, ()=>buildPartida0(pd)); return sinCostoVidrio(R, pd); }
/* Opción de la partida (pd.noVid): el vidrio se elige igual (define perfiles Duovent, junquillos, piezas) pero su costo no se cobra */
function sinCostoVidrio(R, pd){
  if(!R || !pd || !pd.noVid) return R;
  R.vidrio.impReal = R.vidrio.imp; R.vidrio.imp = 0; R.vidrio.noCosto = true;
  R.sV = 0; R.unit = R.sP + R.sH; return R;
}
function buildPartida0(pd){
  if(pd.secciones) return buildCombinado(pd);
  const p = prodById(pd.prodId); if(!p) return null;
  const L = Math.round((+pd.ancho||0)*1000)||1800, H = Math.round((+pd.alto||0)*1000)||1200, q = Math.max(1, parseInt(pd.cantidad)||1);
  const acab = pd.acabado, vid = VIDRIOS.find(v=>String(v.id)===String(pd.vidrioId)) || VIDRIOS[0];
  const conds = pd.conds||{}, subs = pd.subs||{}, lados = {...LADOS_STD, ...(pd.lados||{})};
  const cfg0 = ESPEJO[pd.cfg] || pd.cfg, cfg = p.configs.some(c=>c.c===cfg0) ? cfg0 : p.configs[0].c;
  const tm = tipoMosq(conds, mosqTipos(p, cfg));
  const act = activas(condsMosq(conds, tm));
  const r = p.tipo==="scavi" ? recetaSCAVi(p, cfg, L/1000, H/1000, act, vid, lados, acab) : p.tipo==="puertaOpc" ? consumibles(recetaPuertaOpc(p, cfg, L, H, pd.opc, vid.tipo), L, H, acab) : p.tipo==="espejoOpc" ? recetaEspejo(p, cfg, L, H, pd.opc) : recetaCuprum(p, cfg, L, H, tm, lados, vid.tipo, acab, pd.opc);
  r.mosq = tm;
  const per0 = perimVidrio(r);
  aplicarHerrPuerta(r, p, pd.opc, cfg);
  aplicarIntermedios(r, p, pd.opc);
  aplicarMangetes(r, p, cfg, L, H, vid, pd.opc);
  vinilPorVidrio(r, per0);
  calzasPorVidrio(r, p, cfg, L);
  fijacionFijo(r, 2*(L+H)/1000);
  perfilHPolicarbonato(r, vid);
  // Extras (como SCAVi): se recalculan con las medidas actuales
  (pd.extras||[]).forEach((ex,i)=>{
    const lv = +ex.lv||H/1000, lh = +ex.lh||L/1000;
    if(ex.tipo==="perfil"){
      const cortes=[]; if(+ex.v>0) cortes.push({n:+ex.v, len:lv}); if(+ex.h>0) cortes.push({n:+ex.h, len:lh});
      if(cortes.length) r.perfiles.push({key:"ex:"+i, clave:String(ex.clave), desc:ex.desc||String(ex.clave), cortes, m:"x", extra:i, alt:[],
        formula:[+ex.v>0?`${ex.v}×${ex.lv?ex.lv+" m":"alto"}`:"", +ex.h>0?`${ex.h}×${ex.lh?ex.lh+" m":"ancho"}`:""].filter(Boolean).join(" + ")});
    } else {
      const h = HERR.get(String(ex.herrajeId));
      if(!h){ r.herrajes.push({clave:"", desc:"Herraje extra no encontrado", cantTxt:"—", puTxt:"—", imp:0, tags:["extra","sin precio"], extra:i}); return; }
      const ml = (+ex.v||0)*lv + (+ex.h||0)*lh, pz = +ex.cant||0, cant=[], pu=[], qty={}; let costo=0;
      if(ml>0){ costo += (h.ml||0)*ml; cant.push(ml.toFixed(2)+" ml"); pu.push(mxn(h.ml)+"/ml"); qty.ml=ml; }
      if(pz>0){ costo += (h.pu||0)*pz; cant.push(pz+" pza"); pu.push(mxn(h.pu)+"/pza"); qty.pz=pz; }
      r.herrajes.push({hid:String(h.id), qty, clave:h.clave, desc:h.d, cantTxt:cant.join(" + ")||"—", puTxt:pu.join(" + ")||"—", imp:costo, tags:["extra"], extra:i});
    }
  });
  r.perfiles.forEach(x=>{
    x.claveOrig = x.clave;
    const s=subs[x.key]; if(s){ x.clave=s.clave; x.desc=s.desc||x.desc; }
    const cat = perfilCat(x.clave, x.acabadoFijo || acab);
    if(cat && (p.tipo==="scavi" || x.extra!=null)) x.desc = cat.nombre;
    x.cat = cat;
    partirLargos(x, cat, cfg, L, r);
    x.ml = x.cortes.reduce((a,c)=>a+c.n*c.len,0);
    x.pu = cat ? cat.pml : (p.tipo==="scavi" || x.extra!=null ? 0 : 58+(hash(x.clave)%90));
    x.precioFuente = cat ? (cat.est==="pend" ? "pend" : "scavi") : (p.tipo==="scavi" || x.extra!=null ? "sin" : "ejemplo");
    x.imp = x.ml*x.pu;
  });
  r.herrajes.forEach(x=>{ const h=x.hid && HERR.get(x.hid); if(h && h.est==="pend" && !x.tags.includes("precio por confirmar")) x.tags.push("precio por confirmar"); });
  const v=r.vidrio; v.id=vid.id; v.d=vid.d; v.tipo=vid.tipo; v.pu=vid.m2; v.pend = vid.est==="pend";
  r.rellenoTxt = r.relleno ? r.relleno.txt : "";
  r.usados = {p:[...new Set(r.perfiles.filter(x=>x.cat).map(x=>x.cat._k))], h:[...new Set(r.herrajes.map(x=>x.hid).filter(Boolean))], v:[String(vid.id)]};
  if(!v.piezas) v.piezas=[{n:v.pzs, w:v.w, h:v.h}];
  v.m2=v.piezas.reduce((a,x)=>a+x.n*x.w*x.h,0); v.imp=v.m2*v.pu;
  // ¿La medida sirve para mandar a fabricar? (templados no se pueden recortar)
  if(v.calcVidrio){ v.medida = v.validado ? "ok" : "verificar"; v.motivo = v.validado ? "" : "descuentos calculados, por validar"; }
  else if(p.tipo!=="scavi"){ const ok = r.estado==="oficial" || r.estado==="validada"; v.medida = ok ? "ok" : "verificar"; v.motivo = ok ? "" : "fórmula de vidrio derivada (por validar)"; }
  else { v.medida = "verificar"; v.motivo = "sin descuentos de vidrio: es la medida del cancel"; }
  if(v.sep){ v.sepImp=v.sep.ml*v.sep.pu; v.imp+=v.sepImp; }
  r.sP = r.perfiles.reduce((a,x)=>a+x.imp,0); r.sH = r.herrajes.reduce((a,x)=>a+x.imp,0); r.sV=v.imp;
  Object.assign(r,{p, pd, L, H, q, acabado:acab, cfg, draw:dib(p,cfg), unit:r.sP+r.sH+r.sV});
  return r;
}
function build(){
  const p = prodById(st.prod); if(!p || !prods(st.linea).includes(p)) return null;
  return buildPartida(leerEditor());
}

/* ---------- Aspecto del vidrio (elevación e iconos) ----------
   El tono se adivina por el nombre del vidrio. Los colores claros van como respaldo dentro del SVG
   (así la impresión siempre sale clara); el modo oscuro los cambia con variables CSS (.vt-*). */
const TONOS = { // [inicio, medio, fin, borde]
  claro:["#e6f4f6","#c3e2e7","#9dccd5","#6fa3ad"], bronce:["#ecd9bf","#c9a57d","#9c774f","#86643f"],
  verde:["#d6efdd","#a2d3b0","#73ad86","#5a9670"], gris:["#dfe3e5","#b3babe","#879095","#6b7378"],
  reflecta:["#8db4c1","#4b7c8e","#2b4f5c","#24424d"], esmerilado:["#f3f6f7","#e6ebed","#d5dde0","#aab6ba"],
  lechoso:["#fbfbf9","#efefea","#deded7","#b7b7ae"], azul:["#e0eef8","#b1d0e8","#83aed2","#5b89ae"],
  espejo:["#f1f3f4","#cfd5d8","#a3acb0","#7d878b"], panel:["#d9dcde","#c5c9cc","#b0b5b8","#8a9094"]};
function tonoVidrio(nombre){
  const s = String(nombre||"").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"");
  if(/^panel|\spanel/.test(s)) return "panel";
  if(/lechos/.test(s) || (/acril|policarb/.test(s) && /blanc|opal/.test(s))) return "lechoso";
  if(/espejo/.test(s)) return "espejo";
  if(/reflect|reflej|solar ?cool|eclipse/.test(s)) return "reflecta";
  if(/esmeril|satin|opal|acidad|sandbl|grabad|privacidad/.test(s)) return "esmerilado";
  if(/filtrasol|bronce|bronze|ambar/.test(s)) return "bronce";
  if(/tintex|verde|green/.test(s)) return "verde";
  if(/cristazul|azul|blue/.test(s)) return "azul";
  if(/gris|humo|smoke|grey/.test(s)) return "gris";
  return "claro";
}
let GV = 0;
function defsVidrio(id, tono){
  const t = TONOS[tono]||TONOS.claro;
  return `<defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" style="stop-color:var(--vg1,${t[0]})"/><stop offset=".55" style="stop-color:var(--vg2,${t[1]})"/><stop offset="1" style="stop-color:var(--vg3,${t[2]})"/></linearGradient>`
    + (tono==="esmerilado" ? `<pattern id="${id}p" width="4" height="4" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".6" style="fill:var(--vgh,#fff);opacity:calc(var(--vgr,.42) * 1.8)"/><circle cx="3" cy="3" r=".5" fill="#9aa7ab" opacity=".5"/></pattern>` : "") + `</defs>`;
}
// Una hoja de vidrio: degradado, canto con brillo, reflejos diagonales (o grano si es esmerilado)
function hojaVidrio(x, y, w, h, id, tono, dv){
  if(!(w>0&&h>0)) return "";
  const t = TONOS[tono]||TONOS.claro, f = v => +v.toFixed(1);
  let o = `<g class="vd" pointer-events="none"><rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="url(#${id})" style="stroke:var(--vge,${t[3]})" stroke-width=".8"/>`;
  if(tono==="esmerilado") o += `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="url(#${id}p)"/>`;
  else {
    const s = Math.min(w, h)*0.32, op = "var(--vgr,.42)";
    const banda = (a, b, k) => `<polygon points="${f(x+s*a)},${f(y)} ${f(x+s*b)},${f(y)} ${f(x)},${f(y+s*b)} ${f(x)},${f(y+s*a)}" style="fill:var(--vgh,#fff);opacity:calc(${op} * ${k})"/>`;
    o += banda(.18, .78, 1) + banda(1.0, 1.14, .8);
    if(w>30 && h>30){ const r = Math.min(w,h)*0.22; o += `<line x1="${f(x+w-r*.25)}" y1="${f(y+h-r*1.25)}" x2="${f(x+w-r*1.25)}" y2="${f(y+h-r*.25)}" style="stroke:var(--vgh,#fff);opacity:calc(${op} * .7)" stroke-width="${f(Math.max(1.2,r*.09))}" stroke-linecap="round"/>`; }
  }
  o += `<path d="M${f(x+.7)} ${f(y+h-.7)}V${f(y+.7)}H${f(x+w-.7)}" fill="none" style="stroke:var(--vgh,#fff);opacity:calc(var(--vgr,.42) * 1.6)" stroke-width=".9"/>`;
  if(dv && w>12 && h>12) o += `<rect x="${f(x+2.5)}" y="${f(y+2.5)}" width="${f(w-5)}" height="${f(h-5)}" fill="none" style="stroke:var(--vge,${t[3]})" stroke-width=".6" opacity=".7"/>`;
  return o + `</g>`;
}
// Cambia los <rect class="glass"> de un SVG ya armado por hojas de vidrio con su tono
function vidriar(svg, nombre, dv, etiq){
  const tono = tonoVidrio(nombre), id = "gv"+(++GV); let k = 0;
  return svg.replace(/^<svg /, `<svg class="vt vt-${tono}" `).replace(/(<svg[^>]*>)/, `$1${defsVidrio(id, tono)}`)
    .replace(/<rect class="glass" x="([-\d.e]+)" y="([-\d.e]+)" width="([-\d.e]+)" height="([-\d.e]+)"\/>/g, (m,x,y,w,h)=>hojaVidrio(+x,+y,+w,+h,id,tono,dv) + (etiq ? etiq(k++, +x,+y,+w,+h) : ""));
}
/* Letra y medida de fabricación (mm) sobre cada vidrio de la elevación */
const LETRA = i => String.fromCharCode(65+i);
function etiquetasVidrio(R, svg){
  const v = R.vidrio, pz = v.piezas||[], nRect = (svg.match(/<rect class="glass"/g)||[]).length;
  const idx = k => v.orden && v.orden.length===nRect ? v.orden[k] : pz.length===1 ? 0 : -1;
  return (k, x, y, w, h)=>{ const i = idx(k); if(i<0 || !pz[i]) return "";
    const t = `${Math.round(pz[i].w*1000)} × ${Math.round(pz[i].h*1000)}`, fs = Math.max(7, Math.min(13, w/7.5)), cx = x+w/2, cy = y+h/2;
    return `<g class="etq"><circle cx="${cx}" cy="${cy-fs*.9}" r="${fs*.95}" fill="#0f2a3d"/><text x="${cx}" y="${cy-fs*.55}" text-anchor="middle" font-size="${fs}" font-weight="700" fill="#fff">${LETRA(i)}</text>`
      + `<rect x="${cx-t.length*fs*.31}" y="${cy+fs*.45}" width="${t.length*fs*.62}" height="${fs*1.45}" rx="2" fill="#fff" opacity=".92"/><text x="${cx}" y="${cy+fs*1.5}" text-anchor="middle" font-size="${fs}" font-weight="600" fill="#0f2a3d">${t}</text></g>`; };
}
/* ---------- Pantalla ---------- */
function dirOf(i,n){ return n===1?1:(i===0?1:i===n-1?-1:(i%2?1:-1)); }
function thumb(code){
  const W=88,H=56,n=code.length,fr=fracHojas(code),ps=posHojas(code); let s=`<svg viewBox="0 0 ${W} ${H}" aria-hidden="true"><rect x="2" y="2" width="${W-4}" height="${H-4}" fill="none" stroke="currentColor" stroke-width="2"/>`;
  for(let i=0;i<n;i++){const pw=(W-8)*fr[i], x=4+(W-8)*ps[i], cx=x+pw/2, cy=H/2, L=code[i];
    s+=`<rect class="glass" x="${x+.5}" y="5" width="${Math.max(1,pw-1)}" height="${H-10}"/>`+`<rect x="${x+.5}" y="5" width="${Math.max(1,pw-1)}" height="${H-10}" fill="none" stroke="currentColor" stroke-width=".8"/>`;
    if(L==="X"){const d=dirOf(i,n); s+=`<path d="M${cx-8} ${cy}h16 M${cx+8*d} ${cy} l${-4*d} -4 M${cx+8*d} ${cy} l${-4*d} 4" fill="none" stroke="currentColor" stroke-width="1.4"/>`;}
    else if(L==="A"){const r=(n>1&&i===0); s+=`<path d="M${r?x+3:x+pw-2} 6L${r?x+pw-2:x+3} ${cy}L${r?x+3:x+pw-2} ${H-6}" fill="none" stroke="currentColor" stroke-width=".9" stroke-dasharray="2 2"/>`;}
    else if(L==="P"){s+=`<path d="M${x+3} 6L${cx} ${H-6}L${x+pw-2} 6" fill="none" stroke="currentColor" stroke-width=".9" stroke-dasharray="2 2"/>`;}
    else if(L==="V"){s+=`<path d="M${x+3} ${H-6}L${cx} 6L${x+pw-2} ${H-6}" fill="none" stroke="currentColor" stroke-width=".9" stroke-dasharray="2 2"/>`;}  // vasistas: proyección al revés
    else if(L==="B"){s+=`<path d="M${x+pw-2} 6L${x+3} ${cy}L${x+pw-2} ${H-6} M${x+3} ${H-6}L${cx} 6L${x+pw-2} ${H-6}" fill="none" stroke="currentColor" stroke-width=".9" stroke-dasharray="2 2"/>`;}
    else if(n<=6){s+=`<text x="${cx}" y="${cy+3}" text-anchor="middle" font-size="9" font-family="IBM Plex Mono,monospace" fill="currentColor" opacity=".6">F</text>`;}}
  return vidriar(s+"</svg>", "claro", false);
}
function renderLines(){ $("lines").innerHTML = LINEAS.map(l=>`<button class="chip${prods(l).length?"":" off"}" type="button" aria-pressed="${l===st.linea}" data-l="${esc(l)}">${esc(l)}</button>`).join(""); }
function renderProds(){
  const ps=prods(st.linea);
  if(!ps.length){ $("prods").innerHTML=`<p class="empty">No hay recetas de ${esc(st.linea)} en los manuales Cuprum ni en SCAVi. Se pueden capturar cuando tenga la información.</p>`; return; }
  const sinAc = t => String(t||"").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"");
  const pal = sinAc($("prod-q").value).split(/\s+/).filter(Boolean);
  const vis = pal.length ? ps.filter(p=>{ const n=sinAc(p.nombre); return pal.every(w=>n.includes(w)); }) : ps;
  if(!vis.length){ $("prods").innerHTML=`<p class="empty">Ningún producto de ${esc(st.linea)} contiene «${esc($("prod-q").value.trim())}».</p>`; return; }
  $("prods").innerHTML = vis.map(p=>`<button class="prod" type="button" aria-pressed="${p.id===st.prod}" data-p="${p.id}">${esc(p.nombre)}<small>${p.configs.length} conf.</small></button>`).join("");
}
$("prod-q").addEventListener("input", ()=>renderProds());
function renderCfgs(p){
  if(!p){ $("cfgs").innerHTML=""; $("cfg-count").textContent=""; return; }
  if(!p.configs.some(c=>c.c===st.cfg)) st.cfg=p.configs[0].c;
  $("cfg-count").textContent=`· ${p.configs.length} disponibles`;
  $("cfgs").innerHTML = p.configs.map((c,i)=>{ const d=dib(p,c.c); const lab=c.c.length>9?c.c.replace(/MODULOS?/i,"MÓD."):c.c;
    return `<button class="cfg" type="button" aria-pressed="${c.c===st.cfg}" data-ci="${i}" title="${esc(c.c)} · ${esc(ESTADO[estadoConf(c)])}">${thumb(d.code)}<span>${esc(lab)}</span><i class="dot-${estadoConf(c)}"></i></button>`; }).join("");
}
function opcionesPuertaHTML(p){
  const M = p.modelo, o = opcPuerta(p, st.opc), nom = id => { const h = HERR.get(String(id)); return h ? h.d+((+h.pu||+h.ml)?"":" (sin precio)") : "#"+id; };
  const sel = (k, ops, val) => `<select data-opc="${k}">${ops.map(([v,t])=>`<option value="${esc(v)}"${String(v)===String(val)?" selected":""}>${esc(t)}</option>`).join("")}</select>`;
  const bis = [[M.opciones.bisagra.libro, nom(M.opciones.bisagra.libro)]].concat((M.opciones.bisagra.pivote||[]).concat(M.opciones.bisagra.piso||[]).map(id=>[id, nom(id)]));
  return `<div class="opc-puerta">
    <span class="mosq-t">Opciones de la puerta</span>
    <p class="note full">Cerco, zoclo inferior y superior: toque el perfil en la elevación o en el detalle de la partida para cambiarlo.</p>
    <label class="field full">Relleno de la hoja${sel("rel", [["vidrio","Vidrio"],["duela","Duela"],["louver","Louver"]], o.rel)}</label>
    ${o.rel==="duela"?`<label class="field">Orientación${sel("relOri", [["H","Horizontal"],["V","Vertical"]], o.relOri)}</label>
    <label class="field">Caras${sel("relCaras", [[1,"1 cara"],[2,"2 caras"]], o.relCaras)}</label>`:""}
    ${o.rel!=="vidrio"?`<label class="field full">Altura del ${o.rel}${sel("relAlt", [[1,"Toda la hoja (sin vidrio)"],[0.5,"1/2 inferior + intermedio"],[0.25,"1/4 inferior + intermedio"]], o.relAlt)}</label>`:""}
    ${o.rel!=="vidrio"&&o.relAlt===1 ? `<p class="note full">Sin vidrio: el tipo de vidrio y los intermedios quedan bloqueados.</p>` : `
    <label class="field">Intermedios horizontales${o.rel!=="vidrio"?" (vidrio)":""}${sel("nH", [0,1,2,3,4].map(n=>[n,n]), o.nH)}</label>
    <label class="field">Intermedios verticales${o.rel!=="vidrio"?" (vidrio)":""}${sel("nV", [0,1,2,3,4].map(n=>[n,n]), o.nV)}</label>`}
    <label class="check"><input type="checkbox" data-opc="sello"${o.sello?" checked":""}> Sello de hermeticidad ${esc(M.sello.clave)}</label>
    <label class="field full">Bisagra${sel("bis", bis, o.bis)}</label>
    <label class="field full">Cerradura${sel("chapa", M.opciones.chapa.map(id=>[id, nom(id)]), o.chapa)}</label>
    <label class="check full"><input type="checkbox" data-opc="cierra"${o.cierra?" checked":""}> Cierrapuertas aéreo</label>
    ${o.cierra?`<label class="field full">${sel("cierraId", M.opciones.cierra.map(id=>[id, nom(id)]), o.cierraId)}</label>`:""}
    <label class="check full"><input type="checkbox" data-opc="jal"${o.jal?" checked":""}> Jaladera</label>
    ${o.jalH?`<p class="note full">Jaladera tipo H: se coloca cerco de lujo ${esc(M.cercos[o.cerco].clave)} forzosamente.</p>`:""}
    ${o.jal?`<label class="field full">${sel("jalId", M.opciones.jaladera.map(id=>[id, nom(id)]), o.jalId)}</label>`:""}
  </div>`;
}
function renderConds(p){
  if(p && p.tipo==="puertaOpc"){ $("opt-conds").innerHTML = opcionesPuertaHTML(p); $("opt-conds").hidden = false; return; }
  if(p && p.tipo==="espejoOpc"){ $("opt-conds").innerHTML = opcionesEspejoHTML(p); $("opt-conds").hidden = false; return; }
  const cs = p ? condsDeConfig(p, st.cfg) : [], mt = p ? mosqTipos(p, st.cfg) : [], sel = tipoMosq(st.conds, mt);
  const mq = mt.length ? `<div class="mosq-grp" role="radiogroup" aria-label="Mosquitero"><span class="mosq-t">Mosquitero</span>${["sin",...mt].map(t=>`<label class="check"><input type="radio" name="mosq" data-mosq="${t}"${sel===t?" checked":""}> ${MOSQ_TXT[t]}</label>`).join("")}</div>` : "";
  const esFijo = p && (fijoFamilia(p, st.cfg, ($("in-vid") && (VIDRIOS.find(v=>String(v.id)===$("in-vid").value)||{}).tipo) || "SENCILLO") || p.tipo==="fijo");
  const conInt = p && p.intermedioHoja, num = (k, max, val) => `<select data-opc="${k}">${Array.from({length:max+1},(_,i)=>`<option value="${i}"${+val===i?" selected":""}>${i}</option>`).join("")}</select>`;
  const extra = (esFijo ? `<div class="mosq-grp"><span class="mosq-t">Mangetes horizontales</span>${num("mangH", 8, st.opc.mangH||0)}${+st.opc.mangH>0?`<label class="field full">Alto de cada sección (m, de abajo hacia arriba; vacío = iguales)<input data-opc="mangAlt" value="${esc(st.opc.mangAlt||"")}" placeholder="${Array(+st.opc.mangH+1).fill("0.00").join(", ")}"></label>`:""}</div>` : "")
    + (conInt ? (p.tipo==="fijo"
      ? `<div class="mosq-grp"><span class="mosq-t">Intermedios del fijo (módulos)</span><label class="check">Verticales ${num("intV", 12, st.opc.intV||0)}</label><label class="check">Horizontales ${num("intH", 12, st.opc.intH||0)}</label></div>`
      : `<div class="mosq-grp"><span class="mosq-t">Intermedios por hoja</span><label class="check">Verticales ${num("intV", 3, st.opc.intV||0)}</label><label class="check">Horizontales ${num("intH", 3, st.opc.intH||0)}</label></div>`) : "");
  const hp = opcHerrPuertaHTML(p);
  $("opt-conds").innerHTML = mq + extra + hp + cs.map(c=>`<label class="check"><input type="checkbox" data-cond="${c}" id="cond-${c}"${st.conds[c]?" checked":""}> ${esc(COND_TXT[c]||c.replace(/^CON_/,"").replace(/_/g," ").toLowerCase())}</label>`).join("");
  $("opt-conds").hidden = !cs.length && !mt.length && !extra && !hp;
}
const rowOn = (R,r) => st.sel && (R.fijo ? r.m===st.sel : R.p.tipo==="scavi" ? [...st.sel].some(ch=>r.m.includes(ch)) : r.m===st.sel);
function alternativas(R, r){
  if(r.opcOps) return r.opcOps;
  if(R.p.tipo!=="scavi") return [{clave:r.base.clave, desc:r.base.desc}, ...(r.base.alt||[])];
  const acab=$("in-acab").value, orig=perfilCat(r.claveOrig,acab), w=(orig?orig.nombre:r.desc).split(/[\s.]+/)[0].toUpperCase();
  const lista=[{clave:r.claveOrig, desc:orig?orig.nombre:r.desc}, ...r.alt];
  PERF_L.forEach(x=>{ if(norm(x.acabado)===norm(acab) && x.nombre.toUpperCase().startsWith(w) && !lista.some(y=>y.clave===x.clave)) lista.push({clave:x.clave, desc:x.nombre}); });
  return lista.slice(0,25);
}
/* Origen del precio (solo admin): al pasar el cursor sobre el precio unitario se ve el documento y proveedor;
   al darle clic se abre ese registro en el Historial de precios. */
function origenPrecio(tipo, it, txt){
  if(!it || !(window.NUBE && window.NUBE.admin)) return txt;
  const f = Date.parse(it.act||it.f||""), fe = isFinite(f) ? new Date(f+6e4*new Date().getTimezoneOffset()).toLocaleDateString("es-MX",{day:"numeric",month:"short",year:"numeric"}) : "";
  const mot = it.mot || "Captura manual", prov = it.prov && !String(mot).toUpperCase().includes(String(it.prov).toUpperCase()) ? " · "+it.prov : "";
  const tip = `${mot}${prov}${fe?" · "+fe:""} — clic para ver el historial`;
  return `<span class="po" tabindex="0" role="button" data-po="${esc(tipo)}|${esc(it.id)}" title="${esc(tip)}">${txt}</span>`;
}
document.addEventListener("click", e=>{
  const s = e.target.closest && e.target.closest(".po[data-po]"); if(!s || !window.CATALOGOS) return;
  e.stopPropagation(); e.preventDefault();
  const [tipo, id] = s.dataset.po.split("|"), lista = (window.__DATOS.cat[tipo]||[]), it = lista.find(x=>String(x.id)===id); if(!it) return;
  const folio = (String(it.mot||"").match(/^(?:Factura|Cotización|Oferta|Cotizacion)\s+(.+?)(?:\s+·|$)/i)||[])[1];
  window.CATALOGOS.historial({id:it.upd, q: folio || (tipo==="perfiles" ? it.clave : it.d)});
}, true);
function renderDetail(R){
  if(!R){ $("rec").innerHTML=`<tr><td colspan="6" class="empty">Elija un producto con receta.</td></tr>`; $("totals").innerHTML=""; $("det-note").textContent=""; return; }
  let h=`<tr class="grp"><td colspan="5">Perfiles · acabado ${esc($("in-acab").value)}</td><td class="r">${mxn(R.sP)}</td></tr>`;
  R.perfiles.forEach(r=>{
    const on=rowOn(R,r), abierto=st.selRow===r.key, alts=abierto&&!r.lado?alternativas(R,r):[];
    const opLado = r.lado&&!r.acomp ? ["bolsa","escalonado"].concat(R.fijo.zoclo&&(r.lado==="sup"||r.lado==="inf")?["zoclo"]:[]) : [];
    const selLado = abierto&&opLado.length ? `<div class="swap"><select data-lado="${r.lado}" aria-label="Perfil del lado ${esc(LADO_TXT[r.lado])}">${opLado.map(t=>`<option value="${t}"${R.fijo.lados[r.lado]===t?" selected":""}>${esc(TIPO_TXT[t])}</option>`).join("")}</select></div>` : "";
    const lab = r.sufijo ? ` <span class="lado">· ${esc(r.sufijo)}</span>` : "";
    const acompTag = (r.acomp ? ` <span class="tg calc">va con ${esc(r.acomp)}</span>` : "") + (r.extra!=null ? ` <span class="tg ext">extra</span><button class="del-ex" type="button" data-del-extra="${r.extra}" title="Quitar extra" aria-label="Quitar extra">×</button>` : "");
    const tags=[r.dv?'<span class="tg calc">duovent</span>':"", r.estimado?'<span class="tg est">estimado</span>':r.calc?'<span class="tg calc">calculado</span>':"",
      r.precioFuente==="ejemplo"?'<span class="tg est">precio ejemplo</span>':r.precioFuente==="pend"?'<span class="tg bad">precio por confirmar</span>':r.precioFuente==="sin"?'<span class="tg bad">sin precio en este acabado</span>':""].join(" ");
    h+=`<tr class="row${on?" on":""}${abierto?" open":""}" data-r="${esc(r.m)}" data-k="${esc(r.key)}" title="Corte: ${esc(r.formula)}"><td class="cl">${esc(r.clave)}${window.IMG?window.IMG.marca(r.clave, r.desc):""}</td><td><span class="pname">${esc(r.desc)}</span>${lab}${acompTag} ${tags}${r.clave!==r.claveOrig?' <span class="changed">· cambiado</span>':""}${r.lado&&!r.acomp&&R.fijo.lados[r.lado]!==LADOS_STD[r.lado]?' <span class="changed">· cambiado</span>':""}<span class="pos">Corte ${esc(r.formula)}</span>${selLado}${abierto&&alts.length>1?`<div class="swap"><select data-swap="${esc(r.key)}" aria-label="Cambiar perfil">${alts.map((a,k)=>`<option value="${k}"${(r.opcOps ? a.val===r.opcVal : a.clave===r.clave)?" selected":""}>${esc(a.clave)} · ${esc(a.desc)}</option>`).join("")}</select></div>`:""}</td>`+
       `<td class="r cort">${r.cortes.map(c=>`<span class="ct">${c.n} × ${m3(c.len)}</span>`).join(" + ")}<span class="u">m</span></td><td class="r">${r.ml.toFixed(2)}<span class="u">ml</span></td><td class="r">${origenPrecio("perfiles", r.cat && r.cat.item, `${mxn(r.pu)}<span class="u">/ml</span>`)}</td><td class="r">${mxn(r.imp)}</td></tr>`;
  });
  h+=`<tr class="grp"><td colspan="5">Herrajes y accesorios</td><td class="r">${mxn(R.sH)}</td></tr>`;
  R.herrajes.forEach(x=>{ const tags=x.tags.map(t=>`<span class="tg ${t==="calculado"||t==="duovent"?"calc":t==="sin precio"||t==="precio por confirmar"?"bad":t==="extra"?"ext":"est"}">${t}</span>`).join(" ")+(x.extra!=null?`<button class="del-ex" type="button" data-del-extra="${x.extra}" title="Quitar extra" aria-label="Quitar extra">×</button>`:"");
    const hk = x.hopOps ? x.hopKey : "", hAb = hk && st.selHerr===hk;
    const hSel = hAb ? `<div class="swap"><select data-hswap="${esc(hk)}" aria-label="Cambiar herraje">${x.hopOps.map((o,k)=>`<option value="${k}"${k===x.hopIdx?" selected":""}>${esc(o.clave?o.clave+" · ":"")}${esc(o.desc)}</option>`).join("")}</select></div>` : "";
    const hTip = hk && !hAb ? ' <span class="tg calc" title="Clic en la fila para cambiarlo">opciones</span>' : "";
    h+=`<tr${hk?` class="row${hAb?" open":""}" data-hk="${esc(hk)}"`:""}${x.formula?` title="Manual: ${esc(x.formula)}"`:""}><td class="cl">${esc(x.clave||"—")}${window.IMG?window.IMG.marca(x.clave, x.desc):""}</td><td><span class="pname">${esc(x.desc)}</span> ${tags}${hTip}${hSel}</td><td class="r cort">${x.formula&&/[LH]/.test(x.formula)?esc(x.formula):"—"}</td><td class="r cort">${esc(x.cantTxt)}</td><td class="r cort">${origenPrecio("herrajes", x.hid && HERR.get(String(x.hid)), esc(x.puTxt))}</td><td class="r">${mxn(x.imp)}</td></tr>`; });
  const v=R.vidrio;
  h+=`<tr class="grp"><td colspan="5">Vidrio${v.noCosto?` <span class="tg est">no incluido en el precio · costo ${mxn(v.impReal)}</span>`:""}</td><td class="r">${mxn(R.sV)}</td></tr>`;
  h+=`<tr><td class="cl">${esc(v.tipo)}</td><td><span class="pname">${esc(v.d)}</span>${v.calcVidrio?' <span class="tg est">calculado · por validar</span>':""}${v.pend?' <span class="tg bad">precio por confirmar</span>':""}${v.calcVidrio?`<span class="pos" style="display:block">${esc(v.fL)}</span>`:""}${v.sep?`<span class="pos" style="display:block">Incluye separador ${esc(v.sep.nom)}: ${v.sep.ml.toFixed(2)} ml × ${mxn(v.sep.pu)} = ${mxn(v.sepImp)}</span>`:""}</td><td class="r cort">${v.piezas.map(x=>`<span class="ct">${x.n} ×</span> <span class="ct">${m3(x.w)} × ${m3(x.h)}</span>`).join(" + ")}<span class="u">m</span></td><td class="r">${v.m2.toFixed(2)}<span class="u">m²</span></td><td class="r">${origenPrecio("vidrios", VIDRIOS.find(z=>String(z.id)===String(v.id)), `${mxn(v.pu)}<span class="u">/m²</span>`)}</td><td class="r">${mxn(v.imp)}</td></tr>`;
  $("rec").innerHTML=h;
  $("det-note").textContent=`Por pieza · ${R.perfiles.length} perfiles, ${R.herrajes.length} herrajes`;
  $("totals").innerHTML=`<div><span class="k">Perfiles</span><span class="v">${mxn(R.sP)}</span></div><div><span class="k">Herrajes</span><span class="v">${mxn(R.sH)}</span></div><div><span class="k">Vidrio</span><span class="v">${mxn(R.sV)}</span></div><div><span class="k">Precio unitario</span><span class="v">${mxn(R.unit)}</span></div>`+
    `<div class="grand"><span class="k">Total de la partida <span class="x">${R.q} pza × ${mxn(R.unit)} · sin IVA</span></span><span class="v">${mxn(R.unit*R.q)}</span></div>`;
}

/* ---------- Elevación ---------- */

/* Dibujo del fijo por lados: bolsa, escalonado (con junquillo) o zoclo en cada lado */
function dibFijo(R, x0, y0, fw, fh, f, SEL){
  const L=R.fijo.lados, n=R.draw.code.length;
  const grosor = t => t==="zoclo" ? f*2.4 : t==="escalonado" ? f*1.15 : f;
  const tS=grosor(L.sup), tI=grosor(L.inf), tL=grosor(L.izq), tR=grosor(L.der);
  const lado = (id, t, x, y, w, h) => { const on=SEL==="f-"+id, horiz=w>=h;
    let o=`<g class="lado-${t}"><rect class="mem${on?" on":""}" data-m="f-${id}" x="${x}" y="${y}" width="${w}" height="${h}"><title>${LADO_TXT[id]}: ${TIPO_TXT[t]}</title></rect>`;
    if(!["bolsa","marco","ninguno"].includes(t)){ // junquillo: franja del lado del vidrio
      const j=Math.max(2,f*0.3);
      const jx = horiz ? x : (id==="izq" ? x+w-j : x), jy = horiz ? (id==="sup" ? y+h-j : y) : y;
      o+=`<rect class="jq" data-m="f-${id}" x="${jx}" y="${jy}" width="${horiz?w:j}" height="${horiz?j:h}"/>`;
    }
    if(t==="zoclo") o+=`<text class="dim lbl" x="${x+w/2}" y="${y+h/2+4}" text-anchor="middle">ZOCLO</text>`;
    return o+"</g>"; };
  let o = lado("sup",L.sup,x0,y0,fw,tS) + lado("inf",L.inf,x0,y0+fh-tI,fw,tI) + lado("izq",L.izq,x0,y0+tS,tL,fh-tS-tI) + lado("der",L.der,x0+fw-tR,y0+tS,tR,fh-tS-tI);
  const ix=x0+tL, iy=y0+tS, iw=fw-tL-tR, ih=fh-tS-tI, pw=iw/n;
  // mangetes: secciones de abajo hacia arriba, proporcionales a sus alturas
  const M = R.mang, secs = M ? M.secs : [1], tot = secs.reduce((a,b)=>a+b,0), mt = f*1.15, ys = []; let acc = 0;
  secs.forEach((s,k)=>{ const yB = iy+ih-(acc/tot)*ih, yT = iy+ih-((acc+s)/tot)*ih; ys.push([yT+(k<secs.length-1?mt/2:0), yB-(k>0?mt/2:0)]); acc += s; });
  for(let i=0;i<n;i++){ const x=ix+i*pw, a=i>0?f/2:0, b=i<n-1?f/2:0;
    ys.forEach(([yT,yB])=>{ o+=`<rect class="glass" x="${x+a+1}" y="${yT+1}" width="${Math.max(1,pw-a-b-2)}" height="${Math.max(1,yB-yT-2)}"/>`; });
    if(i>0) o+=`<rect class="mem${SEL==="f-mul"?" on":""}" data-m="f-mul" x="${x-f/2}" y="${iy}" width="${f}" height="${ih}"><title>Intermedio</title></rect>`;
    if(n<=8) ys.forEach(([yT,yB])=>{ o+=`<text class="dim" x="${x+pw/2}" y="${(yT+yB)/2+4}" text-anchor="middle">${n>1||M?"F":"FIJO"}</text>`; }); }
  if(M){ acc = 0; secs.slice(0,-1).forEach(s=>{ acc += s; const y = iy+ih-(acc/tot)*ih-mt/2;
    o+=`<rect class="mem${SEL==="f-mang"?" on":""}" data-m="f-mang" x="${ix}" y="${y}" width="${iw}" height="${mt}"><title>Mangete</title></rect>`; }); }
  return o;
}
function renderElev(R){
  if(!R){ $("elev").innerHTML=""; return; }
  const box=$("elev").getBoundingClientRect();
  const VW=Math.max(320,Math.round(box.width)||420), VH=Math.max(220,Math.round(box.height)||300);
  $("elev").innerHTML = elevSVG(R, VW, VH, st.sel);
}
// Elevación como texto SVG: la pantalla la usa con selección; el PDF sin selección

/* ---------- Herrajes dibujados en la elevación de puertas (misma idea que SCAVi) ----------
   Se reconocen por nombre en los herrajes de la partida y se dibujan a escala sobre cada hoja. */
const HERR_DIB = [
  [/CIERRAPUERTA/,"cierra"],
  [/BISAGRA.*HIDR|HIDR.*PISO/,"piso_h"], [/BISAGRA DE PISO/,"piso"], [/BISAGRA DE LIBRO|BISAGRA LIBRO/,"libro"], [/PIVOTE/,"pivote"],
  [/BARRA DE EMPUJE/,"barra"], [/CHIVAS/,"jal_chiv"], [/TIPO\s*H\b/,"jal_h"], [/TIPO\s*C\b/,"jal_c"], [/TROMPA/,"jal_trompa"], [/CONCHA/,"concha"],
  [/CHAPA.*(SIN MANIJA|GANCHO)|TETRA/,"chapa_sin"], [/CHAPA DE PISO/,"chapa_piso"], [/CHAPA.*(MANIJA|PALETA|585)/,"chapa_man"],
  [/CERRADURA CILINDRICA/,"cilindrica"], [/PASADOR DE MAROMA/,"maroma"]
];
function medidaJal(t){ const m = t.match(/(\d+(?:\.\d+)?)\s*(MTS?\b|M\b|CM)/); return m ? (/CM/.test(m[2]) ? +m[1]/100 : +m[1]) : 0; }
function herrajesDibujo(R){
  const out = [];
  (R.herrajes||[]).forEach(h=>{
    const t = String(h.desc||"").toUpperCase().split(" · ")[0];
    const f = HERR_DIB.find(([re])=>re.test(t)); if(!f) return;
    const pz = (h.qty&&+h.qty.pz) || parseFloat((String(h.cantTxt||"").match(/(\d+(?:\.\d+)?)\s*pza/)||[])[1]) || 1;
    out.push({k:f[1], med:/^jal_/.test(f[1]) ? medidaJal(t) : 0, pz});
  });
  return out;
}
// x,y,w,h = hoja; izq = bisagras a la izquierda; k = px por metro; lista = herrajes de esta hoja
function herrHojaSVG(lista, x, y, w, h, k, izq){
  const T = new Set(lista.map(e=>e.k)), get = key => lista.find(e=>e.k===key) || {};
  const d = izq?1:-1, hx = izq?x:x+w, ox = izq?x+w:x, piso = y+h, at = m => Math.max(y+3, piso - m*k);
  let s = "";
  if(T.has("libro")){ const nB = Math.max(2, Math.min(5, Math.round(get("libro").pz)||2)), bh = Math.max(3, .1*k), bw = Math.max(2, .022*k);
    for(let i=0;i<nB;i++){ const by = y + .1*h + (h*.8 - bh)*i/(nB-1); s += `<rect class="hwk" x="${izq?hx-bw/2:hx-bw/2}" y="${by}" width="${bw}" height="${bh}"/>`; } }
  if(T.has("pivote")){ const px = hx + d*Math.max(2.5,.06*k); s += `<circle class="hwk" cx="${px}" cy="${y+2}" r="1.5"/><circle class="hwk" cx="${px}" cy="${piso-2}" r="1.5"/>`; }
  if(T.has("piso") || T.has("piso_h")){   // caja de cimentación bajo el piso + pivote superior
    const L = Math.max(10,.30*k), bx = izq?hx+1:hx-1-L, ph = Math.max(3,.05*k), pv = Math.max(5,.1*k);
    s += `<rect class="hw" x="${bx}" y="${piso+1}" width="${L}" height="${ph}" rx=".8"/>`;
    s += `<rect class="hwk" x="${izq?hx+1:hx-1-pv}" y="${y+1}" width="${pv}" height="${Math.max(2,.035*k)}"/>`; }
  if(T.has("cierra")){
    const L = Math.max(10,.32*k), bx = izq?hx+3:hx-3-L, by = y + Math.max(3,.05*k), bh = Math.max(3,.05*k);
    s += `<rect class="hw" x="${bx}" y="${by}" width="${L}" height="${bh}" rx="1"/>`;
    s += `<line class="hwl" x1="${izq?bx+L:bx}" y1="${by+bh/2}" x2="${izq?bx+L*1.45:bx-L*.45}" y2="${by-1}"/>`; }
  // Jaladeras del lado de la chapa, centradas a ~1.05 m
  const jx = ox - d*Math.max(4,.07*k), hc = Math.min(1.05, (piso-y)/k*.55);
  const vbar = (L, shape) => { const L2 = Math.min(L*k, (piso-y)*.85), y1 = Math.max(y+3, at(hc)-L2/2), y2 = y1+L2, t = Math.max(2,.025*k);
    if(shape==="c") return `<path class="hwl" style="stroke-width:${t*.7}" d="M${jx} ${y1} q${-d*t*1.5} 0 ${-d*t*1.5} ${t*1.5} v${L2-3*t} q0 ${t*1.5} ${d*t*1.5} ${t*1.5}"/>`;
    return `<line class="hwl" style="stroke-width:${t}" stroke-linecap="round" x1="${jx}" y1="${y1}" x2="${jx}" y2="${y2}"/>`+
      `<line class="hwl" x1="${jx}" y1="${y1+t}" x2="${jx+d*t*1.4}" y2="${y1+t}"/><line class="hwl" x1="${jx}" y1="${y2-t}" x2="${jx+d*t*1.4}" y2="${y2-t}"/>`; };
  const conJal = ["jal_h","jal_chiv","jal_c","jal_trompa"].some(t=>T.has(t));
  if(T.has("jal_h")) s += vbar(get("jal_h").med||1.0);
  if(T.has("jal_chiv")) s += vbar(get("jal_chiv").med||.30);
  if(T.has("jal_c")) s += vbar(get("jal_c").med||.30, "c");
  if(T.has("jal_trompa")) s += vbar(.20, "c");
  if(T.has("concha")) s += `<rect class="hwk" x="${jx-1.5}" y="${at(1.0)-5}" width="3" height="10" rx="1.5"/>`;
  if(T.has("barra")){ const by = at(1.0), t = Math.max(2,.03*k); s += `<rect class="hwk" x="${x+w*.14}" y="${by-t/2}" width="${w*.72}" height="${t}" rx="${t/2}"/>`; }
  const cx = ox - d*(Math.max(4,.06*k) + (conJal ? Math.max(5,.06*k) : 0)), cy = at(conJal ? .9 : 1.05), r = Math.max(1.5,.02*k);
  if(T.has("chapa_man")) s += `<circle class="hwk" cx="${cx}" cy="${cy}" r="${r}"/><line class="hwl" style="stroke-width:${r}" stroke-linecap="round" x1="${cx}" y1="${cy}" x2="${cx-d*Math.max(5,.12*k)}" y2="${cy}"/>`;  // la palanca apunta hacia la bisagra
  else if(T.has("chapa_sin")) s += `<circle class="hwk" cx="${cx}" cy="${cy}" r="${r}"/>`;
  if(T.has("cilindrica")) s += `<circle class="hw" cx="${cx}" cy="${at(.95)}" r="${r*1.4}"/>`;
  if(T.has("chapa_piso")) s += `<rect class="hwk" x="${ox-d*Math.max(4,.1*k)-1}" y="${piso-5}" width="2" height="4"/>`;
  if(T.has("maroma")) s += `<rect class="hwk" x="${ox-d*3-.8}" y="${y+3}" width="1.6" height="5"/>`;
  return s;
}
// Duela (tablas a cada 10 cm, horizontales o verticales) o louver (celosías a cada 5 cm entre dos jambas) a escala
function rellenoSVG(RL, mem, x, y, w, h, sc){
  if(!(w>0 && h>0)) return "";
  let s = mem("rel", x, y, w, h), d = "";
  if(RL.tipo==="duela"){ const p = Math.max(2.5, 100*sc);
    if(RL.ori==="V") for(let xx=x+p; xx<x+w-1; xx+=p) d += `M${xx.toFixed(1)} ${y.toFixed(1)}V${(y+h).toFixed(1)}`;
    else for(let yy=y+p; yy<y+h-1; yy+=p) d += `M${x.toFixed(1)} ${yy.toFixed(1)}H${(x+w).toFixed(1)}`;
    return s + `<path class="rlin" d="${d}"/>`; }
  const jw = Math.max(1.5, 15.88*sc), p = Math.max(2, 50*sc);
  s += mem("rel", x, y, jw, h) + mem("rel", x+w-jw, y, jw, h);
  for(let yy=y+p*.5; yy<y+h-.5; yy+=p) d += `M${(x+jw).toFixed(1)} ${(yy-p*.3).toFixed(1)}L${(x+w-jw).toFixed(1)} ${(yy-p*.3).toFixed(1)}M${(x+jw).toFixed(1)} ${(yy+p*.25).toFixed(1)}L${(x+w-jw).toFixed(1)} ${(yy+p*.25).toFixed(1)}`;
  return s + `<path class="rlin lv" d="${d}"/>`;
}
function elevSVG(R, VW, VH, SEL, OPC){
  if(R.espejo) return espejoSVG(R, VW, VH, SEL, OPC);
  if(R.combinado) return combSVG(R, VW, VH, SEL, OPC);
  const sub = OPC && OPC.sub, padL=sub?0:14, padR=sub?0:34, padT=sub?0:8, padB=sub?0:30, aw=VW-padL-padR, ah=VH-padT-padB, ratio=R.H/R.L;
  let fw=aw, fh=fw*ratio; if(fh>ah){ fh=ah; fw=fh/ratio; }
  const x0=padL+(aw-fw)/2, y0=padT+(ah-fh)/2, sc=fw/R.L;
  const f=Math.max(6,Math.min(14,55*sc)), hf=Math.max(5,Math.min(11,45*sc));
  const esSC = R.p.tipo==="scavi";
  const has = m => esSC ? !["adap","jun","ht","hinf"].includes(m) : R.perfiles.some(r=>r.m===m);
  const mem = (m,x,y,w,h) => { if(!(w>0&&h>0)) return ""; const id = esSC ? (w>=h?"h":"v") : m;
    const on = SEL && (esSC ? SEL.includes(id) : SEL===id);
    return `<rect class="mem${on?" on":""}" data-m="${id}" x="${x}" y="${y}" width="${w}" height="${h}"/>`; };
  const top = has("sup")?"sup":has("supinf")?"supinf":null, bot = has("inf")?"inf":has("supinf")?"supinf":null;
  const G = R.geo, ft = G ? G.mTop*sc : f;   // puerta con cotas: marco superior a escala
  let s=`<svg viewBox="0 0 ${VW} ${VH}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Elevación ${esc(R.cfg)}">`;
  if(R.fijo){ s+=dibFijo(R, x0, y0, fw, fh, f, SEL); } else {
  if(top) s+=mem(top,x0,y0,fw,ft);
  if(bot) s+=mem(bot,x0,y0+fh-f,fw,f);
  const fl = (R.p.tipo==="puertaOpc" && !has("lat")) ? 0 : G ? G.mLat*sc : f;   // sin marco batiente (bisagra de piso): la hoja llega a la orilla
  s+=mem("lat",x0,y0+(top?ft:0),fl,fh-(top?ft:0)-(bot?f:0))+mem("lat",x0+fw-fl,y0+(top?ft:0),fl,fh-(top?ft:0)-(bot?f:0));
  const ix=x0+fl, iy=y0+(top?ft:0), iw=fw-2*fl, ih=fh-(top?ft:0)-(bot?f:0);
  const {code,tipo}=R.draw, n=code.length, v=R.p.vidrio||{L:"",H:""};
  const cols = R.grid ? R.grid.cols : /L\/2/.test(v.L)&&tipo!=="corrediza"&&n===1?2:1, rows = R.grid ? R.grid.rows : /H\/4/.test(v.H)?4:/H\/2/.test(v.H)?2:1;
  function panes(x,y,w,h){ let o=""; const cw=w/cols, rh=h/rows;
    for(let c=0;c<cols;c++) for(let r=0;r<rows;r++) o+=`<rect class="glass" x="${x+c*cw+1}" y="${y+r*rh+1}" width="${Math.max(1,cw-2)}" height="${Math.max(1,rh-2)}"/>`;
    const it = G ? Math.max(1.5, G.ic*sc) : hf/1.5;
    for(let c=1;c<cols;c++) o+=mem(has("inter")?"inter":"jun",x+c*cw-it/2,y,it,h);
    for(let r=1;r<rows;r++) o+=mem(has("inter")?"inter":"jun",x,y+r*rh-it/2,w,it);
    return o; }
  if(tipo==="fijo"){
    const pw=iw/n;
    for(let i=0;i<n;i++){ const x=ix+i*pw;
      if(i>0) s+=mem("lat",x-f/2,iy,f,ih);
      s+=panes(x+(i>0?f/2:0)+2,iy+2,pw-(i>0?f/2:0)-(i<n-1?f/2:0)-4,ih-4);
      if(n<=8) s+=`<text class="dim" x="${x+pw/2}" y="${iy+ih/2+4}" text-anchor="middle">${n>1?"F":"FIJO"}</text>`; }
    const j=Math.max(3,hf*.45); if(has("jun")) s+=mem("jun",ix+2,iy+2,iw-4,j)+mem("jun",ix+2,iy+ih-2-j,iw-4,j)+mem("jun",ix+2,iy+2+j,j,ih-4-2*j)+mem("jun",ix+iw-2-j,iy+2+j,j,ih-4-2*j);
  } else if(tipo==="corrediza"){
    const fr=fracHojas(code), ps=posHojas(code);
    const geo=[];
    for(let i=0;i<n;i++){
      const L=code[i], pw=iw*fr[i], x=ix+iw*ps[i], ov=hf*.6, lx=x-(i>0?ov:0), lw=pw+(i>0?ov:0)+(i<n-1?ov:0); geo[i]={lx,lw};
      s+=`<rect class="glass" x="${lx+hf}" y="${iy+hf}" width="${lw-2*hf}" height="${ih-2*hf}"/>`;
      if(R.grid){ const gx=lx+hf, gy=iy+hf, gw=lw-2*hf, gh=ih-2*hf, it=Math.max(2,hf*.6);
        for(let c=1;c<R.grid.cols;c++) s+=mem("inter", gx+c*gw/R.grid.cols-it/2, gy, it, gh);
        for(let q=1;q<R.grid.rows;q++) s+=mem("inter", gx, gy+q*gh/R.grid.rows-it/2, gw, it); }
      s+=mem("hh",lx,iy,lw,hf)+mem("hh",lx,iy+ih-hf,lw,hf);
      const lId=(i===0||!has("ht"))?"hc":"ht", rId=(i===n-1||!has("ht"))?"hc":"ht";
      s+=mem(lId,lx,iy+hf,hf,ih-2*hf)+mem(rId,lx+lw-hf,iy+hf,hf,ih-2*hf);
      const cx=lx+lw/2, cy=iy+ih/2;
      if(L==="X"){ const d=dirOf(i,n), a=Math.min(22,pw/4); s+=`<path class="glyph" d="M${cx-a} ${cy}h${2*a} M${cx+a*d} ${cy} l${-7*d} -6 M${cx+a*d} ${cy} l${-7*d} 6"/>`; }
      else { s+=`<text class="dim" x="${cx}" y="${cy+4}" text-anchor="middle">FIJO</text>`; }
    }
    if(has("adap")) s+=mem("adap",ix+iw/2-hf*0.4,iy+hf,hf*0.8,ih-2*hf);
    // manilla o estiradera F-702 en cada hoja que cierra (a muro o al centro)
    const conPz = re => (R.herrajes||[]).some(h=>re.test(String(h.clave||"")) && h.qty && h.qty.pz>0);
    const jt = conPz(/^F-?702$/i) ? "f702" : conPz(/^MANRL/i) ? "man" : null;
    if(jt) hojasCierre(code).forEach(({i,lado})=>{ const g=geo[i]; if(!g || code[i]!=="X") return;
      const xs = lado==="izq" ? g.lx+hf+1.5 : g.lx+g.lw-hf-1.5, yc = Math.max(iy+hf+20, Math.min(iy+ih-hf-20, y0+fh-1050*sc));
      s+=jaladeroSVG(jt, xs, yc, sc, lado); });
  } else {
    const pw=iw/n, k=sc*1000, conHerr = (tipo==="puerta"||tipo==="puertaOpc"||esPuerta(R.p)) ? herrajesDibujo(R) : [];
    for(let i=0;i<n;i++){
      const x=ix+i*pw, w=pw;
      if(i>0 && has("inter") && R.p.tipo!=="puertaOpc") s+=mem("inter",x-f/2,iy,f,ih);   // en la Batiente S50 doble no hay parteluz
      const cw = G ? G.cerco*sc : hf, zt = G ? G.zSup*sc : hf, zb = G ? G.zInf*sc : hf;   // cerco, superior e inferior (a escala si hay cotas)
      const ax=x+cw, ay=iy+zt, aw=w-2*cw, ah=ih-zt-zb;
      if(R.relleno){ // relleno (duela / louver) abajo; vidrio arriba separado por el intermedio
        const RLL=R.relleno, rh=ah*RLL.Hr/RLL.Hv, ip=RLL.Hg>0?Math.max(2,ah*RLL.ic/RLL.Hv):0, gh=RLL.Hg>0?ah-rh-ip:0;
        if(gh>0){ s+=panes(ax,ay,aw,gh); s+=mem("inter",ax,ay+gh,aw,ip); }
        s+=rellenoSVG(RLL, mem, ax, ay+gh+ip, aw, rh, sc);
      } else s+=panes(ax,ay,aw,ah);
      // los cercos mandan: van de abajo hasta arriba y el zoclo / cabezal queda entre cerco y cerco
      s+=mem("hh",ax,iy,aw,zt)+mem(has("hinf")?"hinf":"hh",ax,iy+ih-zb,aw,zb)+mem("hc",x,iy,cw,ih)+mem("hc",x+w-cw,iy,cw,ih);
      const L=code[i];
      if(L==="P") s+=`<path class="glyph" stroke-dasharray="5 4" d="M${x+hf} ${iy+hf}L${x+w/2} ${iy+ih-hf}L${x+w-hf} ${iy+hf}"/>`;
      else if(L==="V") s+=`<path class="glyph" stroke-dasharray="5 4" d="M${x+hf} ${iy+ih-hf}L${x+w/2} ${iy+hf}L${x+w-hf} ${iy+ih-hf}"/>`;   // vasistas: abre arriba
      else { // el vértice de la línea punteada señala el lado de las bisagras; en puerta doble cada hoja abisagra en su lado exterior
        const izq = !(n>1 && i===n-1);
        s+=`<path class="glyph" stroke-dasharray="5 4" d="M${izq?x+w-hf:x+hf} ${iy+hf}L${izq?x+hf+4:x+w-hf-4} ${iy+ih/2}L${izq?x+w-hf:x+hf} ${iy+ih-hf}"/>`;
        if(L==="B") s+=`<path class="glyph" stroke-dasharray="5 4" d="M${x+hf} ${iy+ih-hf}L${x+w/2} ${iy+hf+4}L${x+w-hf} ${iy+ih-hf}"/>`; // oscilobatiente: también abate hacia adentro
        if(conHerr.length){ // piezas por hoja: si alcanza para todas, en cada hoja; si no (p. ej. una chapa), en las primeras
          const lista = conHerr.filter(e=> e.k==="libro" ? true : e.pz>=n || i < e.pz).map(e=> e.k==="libro" ? {...e, pz:e.pz/n} : e);
          s+=herrHojaSVG(lista, x, iy, w, ih, k, izq); }
      }
    }
  }
  }
  if(!sub){ const yd=y0+fh+12; s+=`<line class="dimline" x1="${x0}" y1="${yd}" x2="${x0+fw}" y2="${yd}"/><line class="dimline" x1="${x0}" y1="${yd-4}" x2="${x0}" y2="${yd+4}"/><line class="dimline" x1="${x0+fw}" y1="${yd-4}" x2="${x0+fw}" y2="${yd+4}"/><text class="dim" x="${x0+fw/2}" y="${yd+13}" text-anchor="middle">${m3(R.L/1000)} m</text>`;
  const xd=x0+fw+12; s+=`<line class="dimline" x1="${xd}" y1="${y0}" x2="${xd}" y2="${y0+fh}"/><line class="dimline" x1="${xd-4}" y1="${y0}" x2="${xd+4}" y2="${y0}"/><line class="dimline" x1="${xd-4}" y1="${y0+fh}" x2="${xd+4}" y2="${y0+fh}"/><text class="dim" x="${xd+6}" y="${y0+fh/2}" transform="rotate(90 ${xd+6} ${y0+fh/2})" text-anchor="middle">${m3(R.H/1000)} m</text>`; }
  return vidriar(s+"</svg>", R.vidrio&&R.vidrio.d, R.vidrio&&/duovent/i.test((R.vidrio.tipo||"")+" "+(R.vidrio.d||"")), OPC&&OPC.etiquetas ? etiquetasVidrio(R, s) : null);
}

/* ---------- Ciclo ---------- */
let R;
function render(){
  renderLines(); renderProds();
  const p=prodById(st.prod), ok = p && prods(st.linea).includes(p);
  renderCfgs(ok?p:null); renderConds(ok?p:null);
  R = ok ? build() : null;
  $("in-vid").disabled = !!(R && R.vidrio && R.vidrio.sinVidrio);
  const soloEsp = !!(ok && p.tipo==="espejoOpc");
  if(soloEsp !== !!$("in-vid").dataset.esp){ opcionesVidrio(soloEsp); if(R) R = build(); }   // puerta con duela/louver en toda la hoja: no lleva vidrio
  if(R){
    const conf=p.configs.find(c=>c.c===st.cfg);
    const fuente = p.fuente==="scavi" ? `precios del catálogo SCAVi (exportado ${SC.exportado})` : p.fuente==="propia" ? "receta con las reglas del taller · precios del catálogo" : `${p.fuente==="classic"?"Manual Eurovent Classic":"Manual Eurovent Premium"}, pág. PDF ${p.pdf} · precios SCAVi donde existe la clave`;
    $("ai-text").innerHTML = `<b>${esc(p.nombre)} · ${esc(st.cfg)}</b> · ${esc(ESTADO[estadoConf(conf)])} · ${esc(fuente)}${R.notas.length?" · "+esc(R.notas[0]):""}`;
    $("ai-strip").className = "ai-strip st-"+estadoConf(conf);
    $("crumbs").textContent = `${p.nombre} · ${st.cfg}`;
  } else {
    $("ai-text").textContent = `Sin recetas para ${st.linea}.`;
    $("ai-strip").className = "ai-strip st-none";
  }
  renderElev(R); renderDetail(R);
}
function medidasTipicas(id){
  const p=prodById(id); if(!p) return; const nm=(p.nombre+" "+(p.src?p.src.linea:"")).toLowerCase(); const d=dib(p,p.configs[0].c);
  const m = /fachada/.test(nm)?[3.00,3.00] : /domo/.test(nm)?[2.00,1.50] : p.tipo==="espejoOpc"?[0.80,1.20] : /espejo|sifon/.test(nm)?[1.00,1.00]
          : d.tipo==="puerta"||p.tipo==="puerta"||p.tipo==="puertaOpc" ? [0.90,2.10] : d.tipo==="corrediza" ? (nm.includes("puerta")?[1.80,2.10]:/baño|bano/.test(nm)?[1.40,1.90]:[1.80,1.20])
          : p.tipo==="batiente" && p.configs[0].c==="AA" ? [1.20,1.00] : (p.tipo==="batiente"||p.tipo==="proyectable") ? [0.80,0.60] : [1.20,1.20];
  $("in-w").value=m[0].toFixed(2); $("in-h").value=m[1].toFixed(2);
}
function elegirProducto(id){ st.prod=id; st.cfg=null; st.sel=null; st.selRow=null; st.subs={}; st.conds={}; st.opc={}; st.lados={...LADOS_STD}; st.extras=[]; medidasTipicas(id); }
function select(m, key){
  if(key){ st.selRow = st.selRow===key?null:key; st.sel = st.selRow ? m : null; }
  else { st.sel = st.sel===m?null:m; st.selRow = null;
    if(st.sel && R){ const r=R.perfiles.find(x=>R.fijo?(x.m===m&&!x.acomp):R.p.tipo==="scavi"?x.m.includes(m):x.m===m); if(r) st.selRow=r.key; } }
  render(); const tr=document.querySelector("tr.row.on"); if(tr) tr.scrollIntoView({block:"nearest"});
}
document.addEventListener("click", e=>{
  const l=e.target.closest("[data-l]"); if(l){ st.linea=l.dataset.l; const ps=prods(st.linea); if(ps.length) elegirProducto(ps[0].id); render(); return; }
  const p=e.target.closest("[data-p]"); if(p){ elegirProducto(p.dataset.p); render(); return; }
  const c=e.target.closest("[data-ci]"); if(c){ const pr=prodById(st.prod); st.cfg=pr.configs[+c.dataset.ci].c; st.sel=null; st.selRow=null; render(); return; }
  const m=e.target.closest("[data-m]"); if(m){ select(m.dataset.m); return; }
  if(e.target.closest("select")) return;
  const hr=e.target.closest("tr[data-hk]"); if(hr){ st.selHerr = st.selHerr===hr.dataset.hk ? null : hr.dataset.hk; render(); return; }
  const r=e.target.closest("tr[data-k]"); if(r) select(r.dataset.r, r.dataset.k);
});
document.addEventListener("change", e=>{
  if(e.target.dataset.hswap){ st.opc = {...st.opc, hop:{...(st.opc.hop||{}), [e.target.dataset.hswap]: +e.target.value}}; render(); return; }
  const k=e.target.dataset.swap;
  if(k){ const row=R.perfiles.find(x=>x.key===k); const a=alternativas(R,row)[+e.target.value];
    if(row.opcKey){ st.opc[row.opcKey] = a.val==="cab" ? "cab" : +a.val; render(); return; }
    if(a.clave===row.claveOrig) delete st.subs[k]; else st.subs[k]=a; render(); return; }
  if(e.target.dataset.lado){ st.lados[e.target.dataset.lado]=e.target.value; render(); return; }
  if(e.target.dataset.mosq){ st.conds = condsMosq(st.conds, e.target.dataset.mosq); render(); return; }
  if(e.target.dataset.cond){ st.conds[e.target.dataset.cond]=e.target.checked; render(); return; }
  if(e.target.dataset.opc){ const k=e.target.dataset.opc; st.opc[k] = e.target.type==="checkbox" ? e.target.checked : (/^(n[HV]|relCaras|relAlt|ranuras|mangH|intV|intH)$/.test(k) ? +e.target.value : e.target.value);
    if(k==="rel" || k==="relAlt") st.opc.nH = st.opc.rel==="vidrio" ? OPC_DEF.nH : 0;   // el relleno parcial ya trae su intermedio; los del vidrio se eligen aparte
    render(); return; }
  // Los campos de texto y número ya se calcularon al escribir: redibujar al salir de ellos se comía el clic siguiente (mosquitero, configuración, producto)
  if(e.target.closest(".side") && !e.target.matches("input[type=number],input[type=text],input[type=search]")) render();
});
document.addEventListener("input", e=>{ if(e.target.matches(".side input[type=number]")) render(); });
document.addEventListener("click", e=>{ const d=e.target.closest("[data-del-extra]"); if(d){ e.stopPropagation(); st.extras.splice(+d.dataset.delExtra,1); render(); } }, true);

/* ---------- Arranque ---------- */
$("in-acab").innerHTML = ACABADOS.map(a=>`<option${a==="Negro"?" selected":""}>${a}</option>`).join("");
/* Artículos exclusivos de un taller: solo se ofrecen al cotizar en ese taller (el admin ve todos) */
const visible = x => !x.taller || !window.PERFIL || window.PERFIL.admin || x.taller===window.PERFIL.taller;
function opcionesVidrio(soloEsp){ if(soloEsp===undefined) soloEsp = !!$("in-vid").dataset.esp;
  const esEsp = v => /espejo/i.test(v.d), lista = VIDRIOS.filter(v=>!v.inactivo && visible(v) && (!soloEsp || esEsp(v)));
  let sel = $("in-vid").value; if(!soloEsp && $("in-vid").dataset.esp) sel = "";   // al salir de Espejos regresa al cristal claro
  if(!lista.some(v=>String(v.id)===sel)) sel = (lista.find(v=>v.d===(soloEsp?"Espejo Claro 6 mm":"Cristal Claro 6 mm"))||lista[0]||{}).id;
  if(soloEsp) $("in-vid").dataset.esp = "1"; else delete $("in-vid").dataset.esp;
  $("in-vid").innerHTML = lista.concat(VIDRIOS.filter(v=>String(v.id)===String(sel) && !lista.includes(v))).map(v=>`<option value="${v.id}"${String(v.id)===String(sel)?" selected":""}>${esc(v.d)}</option>`).join(""); }
opcionesVidrio();
let rt; const re=()=>{ clearTimeout(rt); rt=setTimeout(()=>R&&renderElev(R),60); };
window.addEventListener("resize", re); if(window.ResizeObserver) new ResizeObserver(re).observe($("elev"));
elegirProducto(prodById("sc-14") ? "sc-14" : prods(st.linea)[0].id); st.cfg = "OX";
render();
window.dispatchEvent(new Event("cotizador-listo"));
window.__cot = window.COT = {fracHojas, posHojas, visible, LETRA, build, buildPartida, filasDe, unionDefecto, unionPar, paresUnion, serieDe, tuboDe, TUBO_DEF, MARCO_LADOS, leerEditor, cargarEnEditor, elevSVG, recetaSCAVi, recetaCuprum, prods, LINEAS, SC, DB, st, render, prodById, medidasPd, estadoConf,
  perfilCat, PERF, PERF_L, HERR, HERR_CLAVE, VIDRIOS, ACABADOS, dib, esc, mxn, toMM, LADO_TXT, TIPO_TXT, LADOS_STD, ESTADO, elegirProducto,
  alertaPrecio, hoyISO, DIAS_VIGENCIA, capturarPrecios, preciosCambiados, evalF, medidasTipicas,
  setSnap(s){ SNAP = s||null; }, get snap(){ return SNAP; },
  recargarCatalogo(){ cargarCatalogo(); opcionesVidrio(); render(); }};
})();
