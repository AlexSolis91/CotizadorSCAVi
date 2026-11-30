/* Precios de herrajes desde facturas.
   Las facturas (fotos o PDF) se leen en el chat con Claude; aquí está el motor que las relaciona
   con el catálogo y aplica los precios:
     FACTURAS.analizar({prov, folio, fecha, renglones:[{codigo, desc, cant, unidad, precio}]})
       → por renglón: equivalencia ya aprendida o los 3 herrajes más parecidos (por código o nombre).
     FACTURAS.previsualizar(lote) → antes / después / variación de cada renglón, sin guardar.
     FACTURAS.aplicar(lote)        → guarda precios (con respaldo para deshacer) y aprende equivalencias.
   lote = {prov, folio, fecha:"AAAA-MM-DD", renglones:[{id, desc, codigo, precio, campo:"pu"|"ml"|"m2", factor, uf}]}
   precio = precio unitario de la factura sin IVA; factor = cuántas piezas / metros / m² trae esa unidad
   (caja de 100 pijas → 100; rollo de felpa de 150 m → 150; tela 1.50×10 → 15). */
(()=>{
const N = window.NUBE, D = window.__DATOS;
const CAT = () => D.cat.herrajes;

/* ---------- Normalización de descripciones ---------- */
const SIN = {pulgada:"pulg", pulgadas:"pulg", pulg:"pulg", plg:"pulg", in:"pulg",
  mosq:"mosquitero", mosquitera:"mosquitero", mosquiter:"mosquitero",
  alum:"aluminio", alu:"aluminio", esc:"escuadra", escdra:"escuadra",
  pza:"pieza", pz:"pieza", pzas:"pieza", pieza:"pieza",
  neg:"negro", negra:"negro", bco:"blanco", blanca:"blanco", nat:"natural",
  inox:"inoxidable", galv:"galvanizado", corred:"corrediza", corredizo:"corrediza",
  emp:"empaque", felp:"felpa", torn:"tornillo", pij:"pija", rod:"rodaja", jal:"jaladera", chap:"chapa"};
const VACIAS = new Set(["de","del","la","el","los","las","para","con","y","en","a","p","c","x","tipo","mod","modelo","no","num","caja","rollo","paquete","bolsa","pieza","juego","color","marca"]);
function tokens(txt){
  let s = String(txt||"").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"");
  s = s.replace(/[”“″"]|''/g," pulg ").replace(/\bp\//g,"para ").replace(/\bc\//g,"con ").replace(/\bs\//g,"sin ").replace(/(\d)\s*-\s*(\d+\/\d+)/g,"$1 $2");
  s = s.replace(/(\d)([a-z])/g,"$1 $2").replace(/([a-z])(\d)/g,"$1 $2"); // 8x1/2 -> 8 x 1/2 · 50kg -> 50 kg
  // códigos de modelo: GN-154, FN-100, S-80, S80 -> gn154 (no se confunden con medidas)
  s = s.replace(/\b([a-z]{1,3})(\s*-\s*|\s)(\d+)\b(?![\/.]\d)/g, (m,l,sep,n)=> sep.includes("-") || !VACIAS.has(l) ? l+n : m);
  return s.split(/[^a-z0-9/.]+/).map(w=>w.replace(/^\.+|\.+$/g,"")).filter(Boolean).map(w=>{
    if(/^\d/.test(w)) return w.replace(/\.0+$/,"");
    if(SIN[w]) return SIN[w];
    if(w.length>4 && w.endsWith("es")) w = w.slice(0,-2); else if(w.length>3 && w.endsWith("s")) w = w.slice(0,-1);
    return SIN[w] || w;
  }).filter(w=>!VACIAS.has(w) && (w.length>1 || /[0-9]/.test(w)));
}
const clave = s => String(s||"").toUpperCase().replace(/[^A-Z0-9]/g,"");
const esNum = w => /^\d/.test(w);
const UNIDAD = new Set(["pulg","mm","cm","m","mt","mts","metro","kg","lb","ml","m2"]);
const esCodigo = w => /^[a-z]{1,3}\d+$/.test(w);
const peso = w => esNum(w) ? 2 : UNIDAD.has(w) ? 0.3 : esCodigo(w) ? 0.5 : 1;
// 1.50 (m) = 150 (cm): solo cuando uno de los dos trae punto decimal
const mismoNum = (a,b) => a===b || ((a.includes(".")||b.includes(".")) && (Math.abs(parseFloat(a)*100-parseFloat(b))<1e-6 || Math.abs(parseFloat(b)*100-parseFloat(a))<1e-6));
const igual = (w,v) => esNum(w)||esNum(v) ? (esNum(w)&&esNum(v)&&mismoNum(w,v) ? 1 : 0)
  : v===w ? 1 : (Math.min(v.length,w.length)>=3 && (v.startsWith(w)||w.startsWith(v))) ? 0.8 : 0;
// Qué parte de las palabras de "de" aparece en "en" (ponderado: las medidas pesan doble)
function cubre(de, en){ let m=0; for(const w of de){ let b=0; for(const v of en){ b=Math.max(b, igual(w,v)); } m+=b*peso(w); } return m/(de.reduce((s,w)=>s+peso(w),0)||1); }
function parecido(factura, catalogo){
  const A = tokens(factura), B = tokens(catalogo); if(!A.length || !B.length) return 0;
  // el nombre del catálogo debe estar contenido en la descripción de la factura (que suele traer de más)
  let sc = 0.6*cubre(B,A) + 0.4*cubre(A,B);
  const nA = A.filter(esNum), nB = B.filter(esNum);
  if(nB.some(n=>!nA.some(x=>mismoNum(x,n)))) sc *= 0.5;      // el catálogo pide una medida que la factura no trae
  else if(nA.some(n=>!nB.some(x=>mismoNum(x,n)))) sc *= 0.9; // la factura trae medidas extra (caja c/100, rollo 150 m)
  return sc;
}
const llave = r => r.codigo ? "c:"+clave(r.codigo) : "d:"+tokens(r.desc).join(" ");
const campoDe = h => +h.pu>0 ? "pu" : +h.ml>0 ? "ml" : +h.m2>0 ? "m2" : "pu";

function analizar(f){
  const A = (D.alias||{})[String(f.prov||"").toUpperCase()] || {}, act = CAT().filter(h=>!h.inactivo);
  return f.renglones.map(r=>{
    const al = A[llave(r)];
    if(al && CAT().some(h=>String(h.id)===String(al.id))) return {...r, alias:al, candidatos:[{id:al.id, d:CAT().find(h=>String(h.id)===String(al.id)).d, score:1, por:"equivalencia"}]};
    const cod = r.codigo ? clave(r.codigo) : "", codTok = r.codigo ? tokens(r.codigo).join("") : "";
    const porCodigo = cod ? act.filter(h=>(h.clave && clave(h.clave)===cod) || (cod.length>=4 && tokens(h.d).includes(codTok))) : [];
    const c = porCodigo.length ? porCodigo.map(h=>({id:h.id, d:h.d, clave:h.clave, score:1, por:"código"}))
      : act.map(h=>({id:h.id, d:h.d, clave:h.clave, score:parecido(r.desc,h.d), por:"nombre"})).sort((x,y)=>y.score-x.score).slice(0,3);
    return {...r, candidatos:c.map(x=>({...x, score:Math.round(x.score*100)/100}))};
  });
}

function previsualizar(l){
  const H = new Map(CAT().map(h=>[String(h.id),h]));
  return l.renglones.map(r=>{
    const h = H.get(String(r.id)); if(!h) return {...r, error:"no existe en el catálogo"};
    const campo = r.campo || campoDe(h), nuevo = Math.round((+r.precio/(+r.factor||1))*10000)/10000, antes = +h[campo]||0;
    const masNuevo = h.est!=="pend" && h.f && l.fecha && h.f > l.fecha;
    return {...r, d:h.d, campo, antes, nuevo, var: antes ? Math.round((nuevo/antes-1)*1000)/10 : null,
      aviso: masNuevo ? "el catálogo ya tiene un precio más reciente ("+h.f+")" : !nuevo ? "precio en cero" : antes && Math.abs(nuevo/antes-1)>0.3 ? "variación mayor a 30%" : ""};
  });
}

async function aplicar(l, opc={}){
  const prov = String(l.prov||"").toUpperCase(), filas = previsualizar(l);
  const omitir = filas.filter(r=>r.error || (r.aviso && r.aviso.startsWith("el catálogo") && !opc.forzar) || !r.nuevo);
  const usar = filas.filter(r=>!omitir.includes(r));
  const mot = `Factura ${l.folio||"s/f"} · ${prov}`, porId = new Map(usar.map(r=>[String(r.id),r]));
  const lista = CAT().map(h=>{
    const r = porId.get(String(h.id)); if(!r) return h;
    const it = JSON.parse(JSON.stringify(h)), antes = window.CATALOGOS.precioDe("herrajes", h);
    it.hist = (it.hist||[]).concat([{...antes, f:h.f, por:h.por||"", ...(h.mot?{mot:h.mot}:{})}]).slice(-20);
    it[r.campo] = r.nuevo; it.f = l.fecha || window.COT.hoyISO(); it.por = N.email; it.est = "ok"; it.mot = mot; delete it.nota;
    return it;
  });
  if(usar.length && !(await window.CATALOGOS.aplicarMasivo("herrajes", lista, `${mot} (${usar.length} precios)`))) return {ok:false};
  // Aprende cómo llama este proveedor a cada artículo
  const A = JSON.parse(JSON.stringify(D.alias||{})); A[prov] = A[prov] || {};
  usar.forEach(r=>{ A[prov][llave(r)] = {id:r.id, campo:r.campo, factor:+r.factor||1, ...(r.uf?{uf:r.uf}:{}), txt:r.desc||r.codigo}; });
  if(usar.length){ try{ await N.guardarCat("alias_facturas", A); D.alias = A; }catch(e){ console.warn("Equivalencias no guardadas:", e.message); } }
  window.CATALOGOS.pintar();
  return {ok:true, aplicados:usar.map(r=>({d:r.d, antes:r.antes, nuevo:r.nuevo, var:r.var})), omitidos:omitir.map(r=>({desc:r.desc, id:r.id, motivo:r.error||r.aviso||"sin precio"}))};
}

window.FACTURAS = {tokens, parecido, analizar, previsualizar, aplicar};
})();
