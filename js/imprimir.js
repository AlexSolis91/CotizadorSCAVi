(function(){
/* =====================================================================
   Formatos imprimibles (estilo de los formatos de SCAVi):
   · Cotización de materiales (a costo, con sobrante informativo)
   · Cotización con utilidad (factor + IVA opcional, sobrante prorrateado)
   · Lista de material (tramos optimizados FFD, herrajes, vidrio, cortes)
   Se muestran en una vista previa con botón «Imprimir / Guardar PDF».
   ===================================================================== */
const C = window.COT, UI = window.UI, PROY = window.PROY, $ = id => document.getElementById(id);
const E = s => String(s==null?"":s).replace(/[&<>"]/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const fmt = v => "$" + (+v||0).toLocaleString("es-MX",{minimumFractionDigits:2,maximumFractionDigits:2});
const n2 = v => (+v||0).toFixed(2);

/* ---------- Optimización de cortes: First Fit Decreasing en mm enteros (igual que SCAVi, kerf 0, despunte 0) ---------- */
function ffd(cortes, tramoM, medios){
  const Lmm=Math.round((+tramoM||6.1)*1000), util=Lmm, medio=Math.floor(Lmm/2);
  const piezas=[], exced=[];
  cortes.forEach(c=>{ const mm=Math.round(c.longitud*1000); if(mm<=0) return; if(mm>util) exced.push(c); else piezas.push({mm, c}); });
  piezas.sort((a,b)=>b.mm-a.mm);
  const bins=[];
  piezas.forEach(p=>{ const b=bins.find(b=>util-b.usado>=p.mm); if(b){ b.cortes.push(p.c); b.usado+=p.mm; } else bins.push({cortes:[p.c], usado:p.mm}); });
  const tramos=bins.map(b=>{ const m=!!medios && b.usado<=medio, cap=m?medio:util; return {cortes:b.cortes, usado:b.usado/1000, libre:(cap-b.usado)/1000, total:cap/1000, medio:m}; });
  const sobrante=tramos.reduce((a,t)=>a+t.libre,0), nMed=tramos.filter(t=>t.medio).length;
  return {tramos, sobrante, completos:tramos.length-nMed, medios:nMed, metros:tramos.reduce((a,t)=>a+t.total,0), excedentes:exced};
}
// En tramos y fracción (½) para que el proveedor no confunda "1 medio" con 1 tramo: ½ tramo · 1 ½ tramos · 3 tramos
const txtTramos = r => { const ent=r.completos+Math.floor(r.medios/2), med=r.medios%2;
  if(!ent && !med) return "0 tramos"; if(!ent) return "½ tramo";
  return ent+(med?" ½":"")+" tramo"+(ent===1&&!med?"":"s"); };

/* ---------- Recopila materiales de todo el proyecto ---------- */
function recopilar(rows){
  const perf=new Map(), herr=new Map(), vid=new Map();
  rows.forEach(({pd,R},i)=>{ if(!R) return; const q=+pd.cantidad||1, ubi="P"+(i+1);
    R.perfiles.forEach(x=>{
      const k=x.clave+"|"+(x.cat?x.cat.acabado:R.acabado);   // el bastidor del espejo va en Natural Mate aunque la partida sea de otro acabado
      if(!perf.has(k)) perf.set(k,{clave:x.clave, nombre:x.cat?x.cat.nombre:x.desc, acabado:x.cat?x.cat.acabado:R.acabado, tramo:x.cat?x.cat.tramo:6.1, pml:x.pu, sinMedios:!!(x.cat&&x.cat.item&&x.cat.item.sinMedios), cortes:[]});
      const P=perf.get(k); x.cortes.forEach(c=>{ for(let k2=0;k2<c.n*q;k2++) P.cortes.push({longitud:c.len, ubicacion:ubi}); });
    });
    R.herrajes.forEach(h=>{ if(!h.qty) return; const k=h.hid||h.clave||h.desc;
      if(!herr.has(k)) herr.set(k,{hid:h.hid, clave:h.clave, desc:h.desc.split(" → ").pop().replace(/ · \d+ por hoja.*$/,""), ml:0, pz:0, m2:0, cart:0});
      const H=herr.get(k); ["ml","pz","m2","cart"].forEach(u=>{ if(h.qty[u]) H[u]+=h.qty[u]*q; }); });
    const v=R.vidrio; const kv=v.d;
    if(v.pzs>0){ if(!vid.has(kv)) vid.set(kv,{d:v.d, tipo:v.tipo, m2:0, piezas:0, cortes:[]}); const V=vid.get(kv); V.m2+=v.m2*q; V.piezas+=v.pzs*q;
    (v.piezas||[{n:v.pzs,w:v.w,h:v.h}]).forEach(x=>V.cortes.push({ref:ubi, n:x.n*q, w:x.w, h:x.h, calc:!!v.calcVidrio})); }   // puerta sin vidrio (duela/louver): no entra a la lista
  });
  return {perf:[...perf.values()], herr:[...herr.values()], vid:[...vid.values()]};
}
function sobrantes(mat, medios){
  return mat.perf.map(p=>{ const r=ffd(p.cortes,p.tramo,medios && !p.sinMedios); return {...p, r, costo:r.sobrante*p.pml}; });
}

/* ---------- Texto de cada partida ---------- */
const HERRAJES_PRINCIPALES=[
  [/BISAGRA.*CRISTAL\s*-\s*CRISTAL/,"bis_cc","Bisagra cristal-cristal"],[/BISAGRA.*TEMPLADA DE BA/,"bis_bano","Bisagra para puerta templada de baño"],
  [/BANDEROLA/,"banderola","Soporte banderola con pivote"],[/HERRAJE INFERIOR|ZAPATA/,"zapata","Zapata inferior hidráulica"],[/TOALLERO/,"toallero","Barra toallero con pomo"],
  [/POMO/,"pomo","Jaladera de pomo"],[/BOTAGUA/,"botagua","Botagua"],[/\bCLIP/,"clip","Clip"],[/PIPETA|CHAPETON/,"pipeta","Pipeta con chapetón"],
  [/BISAGRA.*HIDR|HIDR.*PISO/,"piso_h","Bisagra hidráulica de piso"],[/BISAGRA DE PISO/,"piso","Bisagra de piso"],[/BISAGRA DE LIBRO|BISAGRA LIBRO/,"libro","Bisagra de libro"],
  [/PIVOTE/,"pivote","Bisagra de pivote"],[/BISAGRA/,"bisagra","Bisagra"],[/CIERRAPUERTA/,"cierra","Cierrapuertas aéreo"],
  [/TIPO\s*H\b/,"jal_h","Jaladera tipo H"],[/CHIVAS/,"jal_chiv","Jaladera de chivaso"],[/TIPO\s*C\b/,"jal_c","Jaladera tipo C"],[/TROMPA/,"jal_trompa","Jaladera trompa de elefante"],
  [/BARRA DE EMPUJE/,"barra","Barra de empuje"],[/CHAPA.*SIN MANIJA/,"chapa_sin","Chapa sin manija"],[/CHAPA DE PISO/,"chapa_piso","Chapa de piso"],
  [/CHAPA.*(MANIJA|PALETA)|CERRADURA CON MANIJA/,"chapa_man","Chapa con manija"],[/CERRADURA CILINDRICA/,"cilindrica","Cerradura cilíndrica"],[/CERRADURA/,"cerradura","Cerradura"],
  [/F-?702|ESTIRADERA/,"f702","Estiradera F-702"],[/MANILLA.*(C\/|CON )LLAVE/,"manilla_llave","Manilla con llave"],
  [/MANILLA/,"manilla","Manilla"],[/MULTIPUNTO/,"multipunto","Cierre multipunto"],[/OPERADOR/,"operador","Operador"],[/PASADOR DE MAROMA/,"maroma","Pasador de maroma"]
];
function medidaJaladera(t){ const m=t.match(/(\d+(?:\.\d+)?)\s*(MTS?|M\b|CM)/); if(!m) return 0; return /CM/.test(m[2])?(+m[1])/100:+m[1]; }
function textoHerrajes(R){
  const vistos={}, lista=[];
  R.herrajes.forEach(h=>{ if(h.qty && h.qty.pz===0) return; const t=String(h.desc||"").toUpperCase(); const k=HERRAJES_PRINCIPALES.find(([re])=>re.test(t)); if(!k) return;
    const med=/^jal_|toallero/.test(k[1])?medidaJaladera(t):0, key=k[1]+"|"+med; if(vistos[key]) return; vistos[key]=1;
    let txt=k[2];
    // más específico (usuario, 2026-12-17): «Cierre multipunto 4 puntos», «Manilla con llave negra»
    if(k[1]==="multipunto"){ const pts=R.herrajes.map(x=>String(x.desc||"").toUpperCase().match(/(\d+)\s*PUNTOS/)).find(Boolean); if(pts) txt+=` ${pts[1]} puntos`; }
    if(k[1]==="manilla_llave"){ const col=t.match(/\b(NEGR|BLANC)[OA]\b/); if(col) txt+=col[1]==="NEGR"?" negra":" blanca"; }
    lista.push(txt+(med?` ${med>=1?med.toFixed(2)+" m":Math.round(med*100)+" cm"}`:"")); });
  return lista.join(" · ");
}
function textoPerfiles(R){
  const t=[];
  if(R.composTxt) t.push(R.composTxt);
  if(R.mosq && R.mosq!=="sin") t.push("con mosquitero "+R.mosq);
  if(R.fijo) ["sup","izq","der","inf"].forEach(k=>{ if(R.fijo.lados[k]!==C.LADOS_STD[k]) t.push(`${C.LADO_TXT[k].toLowerCase()} con ${C.TIPO_TXT[R.fijo.lados[k]].toLowerCase()}`); });
  // Los cambios de perfil (clave original → clave nueva) son información interna: no van en la cotización del cliente (usuario, 2026-12-10)
  const ex=R.perfiles.filter(x=>x.extra!=null).map(x=>x.desc);
  if(ex.length) t.push("incluye "+ex.join(", ").toLowerCase());
  return t.join(" · ");
}
// Herrajes extra que no son «principales» (los principales ya salen en la línea Herrajes)
function textoExtrasHerraje(R){
  return R.herrajes.filter(h=>h.extra!=null && !HERRAJES_PRINCIPALES.some(([re])=>re.test(String(h.desc).toUpperCase()))).map(h=>h.desc.toLowerCase()).join(", ");
}

/* ---------- Encabezado, firma y estilos (formato SCAVi) ---------- */
const LOGO=`<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-label="SCAVi"><defs><linearGradient id="lgv" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7cc6e3"/><stop offset="1" stop-color="#2f8fb5"/></linearGradient><linearGradient id="lga" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4f7f9"/><stop offset="1" stop-color="#b9c6d0"/></linearGradient></defs><rect x="2" y="2" width="60" height="60" rx="12" fill="url(#lga)"/><rect x="9" y="9" width="21" height="46" rx="2.5" fill="url(#lgv)"/><rect x="34" y="9" width="21" height="46" rx="2.5" fill="url(#lgv)"/><path d="M12 26 L24 12 L28 12 L12 31 Z" fill="#fff" opacity=".55"/><path d="M37 40 L51 23 L52 28 L40 42 Z" fill="#fff" opacity=".45"/><rect x="30.5" y="6" width="3" height="52" rx="1.5" fill="#0f2a3d"/></svg>`;
/* Datos del taller de la cuenta: nombre, firma y contacto; logo propio solo si el admin lo activó */
/* Taller con cuyos datos se imprime: el taller abierto o, en proyectos de SCAVi, el que el admin elija («Imprimir con datos de») */
const CACHE_T = window.TALLERES_IMP = window.TALLERES_IMP || {};
const idImp = () => { const P = PROY.actual, t = window.PERFIL ? window.PERFIL.taller : "scavi"; return (t==="scavi" && P && P.marcaTaller && CACHE_T[P.marcaTaller]) ? P.marcaTaller : t; };
const TALLER = () => { const id = idImp(); return (window.PERFIL && id===window.PERFIL.taller ? window.PERFIL.datosTaller : CACHE_T[id]) || {}; };
const esSCAVi = () => !window.PERFIL || idImp()==="scavi";
// la marca SCAVi se puede apagar por taller (p. ej. IDACSA); al imprimir desde SCAVi «con datos de» un cliente, nunca sale
const conSCAVi = () => esSCAVi() || (window.PERFIL && idImp()!==window.PERFIL.taller ? false : TALLER().marcaSCAVi !== false);
async function prepararDatos(){ const P = PROY.actual;
  if(window.PERFIL && window.PERFIL.taller==="scavi" && P && P.marcaTaller && !CACHE_T[P.marcaTaller] && window.NUBE.datosTaller){
    try{ const d = await window.NUBE.datosTaller(P.marcaTaller); if(d) CACHE_T[P.marcaTaller] = d; }catch(e){} } }
const logoTaller = () => { const t=TALLER(); return !esSCAVi() && t.usarLogo && /^data:image\//.test(t.logo||"") ? t.logo : ""; };
const logoSinFondo = () => TALLER().logoFondo==="ninguno";
function firma(){
  const t=TALLER(), nom=t.firmante||t.nombre||"", car=t.cargo||(esSCAVi()||!t.firmante?"":t.nombre||"");
  const c=[t.telefono?`<div><span class="lbl">Teléfono / WhatsApp</span>${E(t.telefono)}</div>`:"", t.direccion?`<div><span class="lbl">Oficina</span>${E(t.direccion)}</div>`:"", t.correo?`<div><span class="lbl">Correo</span>${E(t.correo)}</div>`:""].join("");
  return `<div class="sign"><div><div class="name">${E(nom)}</div><div class="role">${E(car)}</div></div><div class="contact">${c}</div></div>`;
}
function marca(mini){
  const t=TALLER(), lg=logoTaller();
  const ancho = (t.logoRatio||1) > 2;  // logo horizontal que ya incluye el nombre del taller
  if(lg && ancho) return `<div class="logo"><img class="tlogo ancho${logoSinFondo()?" sinfondo":""}" src="${lg}" alt="${E(t.nombre||"")}">${mini||!conSCAVi()?"":`<div class="tagline">Cotización elaborada con SCAVi</div>`}</div>`;
  if(lg) return `<div class="logo"><img class="tlogo${logoSinFondo()?" sinfondo":""}" src="${lg}" alt=""><div><div class="brand tb">${E(t.nombre||"")}</div>${mini||!conSCAVi()?"":`<div class="tagline">Cotización elaborada con SCAVi · Consultoría en Aluminio y Vidrio</div>`}</div></div>`;
  if(!esSCAVi() && !conSCAVi()) return `<div class="logo"><div><div class="brand tb">${E(t.nombre||"")}</div>${mini?"":`<div class="tagline">Cancelería de aluminio y vidrio</div>`}</div></div>`;
  const sc=`${LOGO}<div><div class="brand">SCAV<span>i</span></div>`;
  if(!esSCAVi()) return `<div class="logo">${sc}${mini?"":`<div class="tagline">${E(t.nombre||"")}</div>`}</div></div>`;
  return `<div class="logo">${sc}${mini?"":`<div class="tagline">Consultoría Especializada en Proyectos de Aluminio y Vidrio</div>`}</div></div>`;
}
const pie = () => esSCAVi() ? "<b>SCAVi</b>" : "<b>"+E(TALLER().nombre||"")+"</b>"+(logoTaller()&&conSCAVi()?" · elaborado con SCAVi":"");
const CSS_BASE=`@page{size:Letter;margin:0}
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:"Segoe UI",Arial,sans-serif;color:#14212b;font-size:9.6pt;line-height:1.38;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}
@media screen{body{background:#e9edf0}.page{margin:16px auto;box-shadow:0 2px 12px rgba(0,0,0,.15)}}
.page{width:8.5in;height:11in;position:relative;overflow:hidden;background:#fff;page-break-after:always;break-after:page}
.page:last-child{page-break-after:auto;break-after:auto}
.hero{background:#0f2a3d;color:#fff;padding:.3in .6in .24in;position:relative;display:flex;justify-content:space-between;align-items:center}
.hero::after{content:"";position:absolute;right:0;top:0;width:3in;height:100%;pointer-events:none;background:linear-gradient(115deg,transparent 0 35%,rgba(47,143,181,.30) 35% 55%,rgba(255,255,255,.07) 55% 70%,transparent 70%)}
.hero.mini{padding:.16in .6in}
.logo{display:flex;align-items:center;gap:12pt}.logo img.tlogo{height:50pt;max-width:130pt;object-fit:contain;background:#fff;border-radius:6pt;padding:3pt;flex-shrink:0}.hero.mini .logo img.tlogo{height:30pt;max-width:80pt}.logo img.tlogo.sinfondo{background:none;padding:0;height:62pt}.logo img.tlogo.ancho{height:auto;max-height:62pt;max-width:230pt}.hero.mini .logo img.tlogo.ancho{max-height:30pt;max-width:120pt}.hero.mini .logo img.tlogo.sinfondo{height:34pt}.brand.tb{font-size:20pt;letter-spacing:.04em}.hero.mini .brand.tb{font-size:13pt}.logo svg{width:50pt;height:50pt;flex-shrink:0}.hero.mini .logo svg{width:30pt;height:30pt}
.brand{font-size:27pt;font-weight:700;letter-spacing:.14em;line-height:1}.hero.mini .brand{font-size:16pt}.brand span{color:#7cc6e3;font-weight:600}
.tagline{font-size:9.3pt;font-weight:300;margin-top:4pt;color:#d6e6ee}
.doc{text-align:right;position:relative;z-index:1}
.doc .tipo{font-size:8pt;letter-spacing:.2em;text-transform:uppercase;border:1px solid rgba(255,255,255,.45);padding:3pt 9pt;border-radius:20pt;display:inline-block}
.doc .folio{font-size:13pt;font-weight:700;margin-top:6pt;letter-spacing:.04em}.hero.mini .doc .folio{margin-top:0;font-size:11pt}
.doc .fecha{font-size:9pt;color:#d6e6ee;margin-top:1pt}
.content{padding:.2in .6in 0}
.titulo{font-size:15pt;font-weight:700;color:#0f2a3d}
.subtitulo{font-size:9pt;letter-spacing:.14em;text-transform:uppercase;color:#2f8fb5;font-weight:600;margin-top:1pt}
.datos{display:flex;margin-top:10pt;border:1px solid #d9e1e7;border-radius:7pt;overflow:hidden}
.datos div{flex:1;padding:6pt 11pt;border-right:1px solid #d9e1e7}.datos div:last-child{border-right:none}
.datos .lbl{display:block;font-size:7.3pt;letter-spacing:.1em;text-transform:uppercase;color:#5b6a76}.datos b{color:#0f2a3d;font-size:10pt}
.c{text-align:center}.r{text-align:right;white-space:nowrap}.mu{color:#5b6a76}
.continua{margin-top:6pt;font-size:8.3pt;color:#5b6a76;text-align:right;font-style:italic}
.box{border:1px solid #d9e1e7;border-radius:8pt;padding:9pt 13pt}.box h3{font-size:10.5pt;color:#0f2a3d;margin-bottom:4pt}
.box table{width:100%;border-collapse:collapse;font-size:9pt}.box td{padding:2.5pt 0;border-bottom:1px solid #d9e1e7}.box tr:last-child td{border-bottom:none}
.box td+td{padding-left:8pt}.cl{font-size:7.5pt;color:#5b6a76}
.total{background:#0f2a3d;color:#fff;border-radius:8pt;padding:11pt 16pt;display:flex;justify-content:space-between;align-items:center;gap:12pt}
.total .lbl{font-size:9pt;color:#d6e6ee;white-space:nowrap}.total .lbl b{display:block;color:#fff;font-size:11pt}
.total .amt{white-space:nowrap;font-size:16pt;font-weight:700}.total .amt small{font-size:9.5pt;font-weight:400;color:#d6e6ee;margin-left:3pt}
.legend{background:#e8f3f8;border-left:4pt solid #2f8fb5;border-radius:6pt;padding:8pt 12pt;font-size:8.7pt;color:#24414f}.legend b{color:#0f2a3d}
.note{background:#eef1f4;border-radius:6pt;padding:7pt 11pt;font-size:8.4pt;color:#33434f}
.sign{position:absolute;left:.6in;right:.6in;bottom:.6in;padding-top:9pt;border-top:1px solid #d9e1e7;display:flex;justify-content:space-between;gap:16pt;align-items:flex-end}
.sign .name{font-size:11.5pt;font-weight:700;color:#0f2a3d}.sign .role{color:#5b6a76;font-size:9.2pt}
.contact{display:flex;gap:20pt;font-size:9pt}.contact .lbl{display:block;font-size:7.5pt;letter-spacing:.1em;text-transform:uppercase;color:#5b6a76}
.footer{position:absolute;bottom:0;left:0;right:0;padding:9pt .6in;border-top:1px solid #d9e1e7;display:flex;justify-content:space-between;font-size:8pt;color:#5b6a76}.footer b{color:#0f2a3d}
/* elevación */
.mem{fill:#b9c3c8;stroke:#0f2a3d;stroke-width:.6}.glass{fill:#d7ebf3;stroke:#8fb7c9;stroke-width:.6}.glyph{stroke:#0f2a3d;stroke-width:1.2;fill:none;opacity:.6}.hw{fill:#7b8a96;stroke:#0f2a3d;stroke-width:.5}.led{fill:none;stroke:#f6c945;stroke-width:5;opacity:.55}.canto{fill:none;stroke:#6d7a7e;stroke-width:1}.canto.cpb{stroke:#2f8fb5;stroke-width:1.8}.cenefa{fill:#fff;opacity:.6;stroke:#9aa7ab;stroke-width:.4}.bast{fill:none!important;stroke:#0f2a3d;stroke-width:.7;stroke-dasharray:3 2}.rlin{stroke:#0f2a3d;stroke-width:.5;fill:none;opacity:.45}.rlin.lv{stroke-width:.8;opacity:.6}.hwk{fill:#0f2a3d}.hwl{stroke:#0f2a3d;stroke-width:1;fill:none}
.dim{font:500 9px "Segoe UI",Arial,sans-serif;fill:#5b6a76}.dimline{stroke:#5b6a76;stroke-width:.6}.jq{fill:#2f8fb5}.lado-zoclo .mem{fill:#d3dae0}`;
const CSS_COT=`.thead,.partida{display:grid;grid-template-columns:24pt 1fr 34pt 74pt 80pt 1.55in;gap:0 8pt}
.thead{margin-top:12pt;border-bottom:1.5pt solid #0f2a3d;padding:0 0 3pt;font-size:7.6pt;letter-spacing:.08em;text-transform:uppercase;color:#5b6a76}
.hero.mini+.content .thead{margin-top:4pt}
.partida{align-items:center;border-bottom:1px solid #d9e1e7;padding:7pt 0;min-height:1.2in;break-inside:avoid}
.partida .n{font-weight:700;color:#fff;background:#2f8fb5;min-width:20pt;height:20pt;padding:0 3pt;border-radius:10pt;display:flex;align-items:center;justify-content:center;font-size:8.5pt}
.partida .ubi{font-size:7.5pt;letter-spacing:.1em;text-transform:uppercase;color:#2f8fb5;font-weight:700}
.partida .desc{font-weight:700;color:#0f2a3d;font-size:10.2pt;line-height:1.25}
.partida .esp{color:#40505c;font-size:8.6pt;margin-top:2pt}.partida .esp b{color:#0f2a3d}
.partida .med{display:inline-block;margin-top:4pt;background:#eef1f4;border-radius:4pt;padding:1pt 6pt;font-size:8.3pt;color:#0f2a3d;font-weight:600}
.partida .cant{font-weight:700;font-size:11pt;color:#0f2a3d}.partida .st{font-weight:700;color:#0f2a3d;font-size:10.4pt}
.partida .img{height:1.12in;display:flex;align-items:center;justify-content:center;background:linear-gradient(#fbfcfd,#f3f6f8);border:1px solid #d9e1e7;border-radius:6pt}
.partida .img svg{width:100%;height:100%}
.resumen{display:flex;gap:14pt;margin-top:14pt;align-items:stretch}
.resumen .izq{flex:1;display:flex;flex-direction:column;gap:9pt}.resumen .der{width:3.25in;display:flex;flex-direction:column;gap:9pt}
.sobr{border-left:4pt solid #b7791f}.sobr h3 span{font-size:8pt;font-weight:400;color:#5b6a76;margin-left:4pt}
.sobr .tot td{font-weight:700;color:#b7791f;font-size:10pt;padding-top:5pt}
.tots td{padding:4pt 0;font-size:9.6pt}
.note.cond{white-space:pre-line;font-size:7.3pt;line-height:1.32;padding:8pt 11pt}`;

/* Paginación por hoja carta (misma lógica que SCAVi): bloques que no caben pasan a la siguiente hoja */
function paginar(){
  const D=window.__DOC, IN=96, PAGE_H=11*IN, LIM=PAGE_H-0.85*IN, LIM_FIRMA=PAGE_H-1.62*IN, root=document.getElementById("root"), pages=[];
  function nueva(primera,sinThead){ const pg=document.createElement("section"); pg.className="page";
    pg.innerHTML=(primera?D.hero:D.heroMini)+'<div class="content">'+(primera?D.cabecera:"")+(sinThead?"":D.thead)+"</div>"+'<div class="footer"><span>'+D.pie+' · '+D.folio+'</span><span class="pnum"></span></div>';
    root.appendChild(pg); pages.push(pg); return pg.querySelector(".content"); }
  const fondo=(pg,el)=>el.getBoundingClientRect().bottom-pg.getBoundingClientRect().top;
  const mk=h=>{ const t=document.createElement("div"); t.innerHTML=h; return t.firstElementChild; };
  let cont=nueva(true);
  const saltar=(sinThead)=>{ cont.appendChild(mk('<div class="continua">Continúa en la siguiente página →</div>')); cont=nueva(false,sinThead); };
  const pg=()=>pages[pages.length-1];
  // Coloca un bloque; si no cabe pasa a la hoja siguiente; si ni así cabe y es una tabla, la parte por renglones
  function colocar(el, continuacion){
    cont.appendChild(el);
    if(fondo(pg(),el)<=LIM) return;
    if(!continuacion && cont.children.length>1){ el.remove(); saltar(false); cont.appendChild(el); if(fondo(pg(),el)<=LIM) return; }
    const tb=el.querySelector("tbody"); if(!tb || tb.rows.length<2) return;
    const resto=el.cloneNode(true), rtb=resto.querySelector("tbody"); rtb.innerHTML="";
    while(fondo(pg(),el)>LIM && tb.rows.length>1) rtb.insertBefore(tb.rows[tb.rows.length-1], rtb.firstChild);
    resto.querySelectorAll("h2").forEach(h=>h.remove());
    saltar(true); colocar(resto, true);
  }
  D.bloques.forEach(h=>colocar(mk(h)));
  if(D.resumen){ const res=mk(D.resumen); cont.appendChild(res); if(fondo(pages[pages.length-1],res)>(D.firma?LIM_FIRMA:LIM)){ res.remove(); saltar(true); cont.appendChild(res); } }
  if(D.firma) pages[pages.length-1].insertAdjacentHTML("beforeend",D.firma);
  pages.forEach((pg,i)=>{ pg.querySelector(".pnum").textContent="Página "+(i+1)+" de "+pages.length; });
}
function documento(titulo, css, doc){
  return `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><title>${E(titulo)}</title><style>${CSS_BASE}${css}</style></head><body><div id="root"></div>
  <script>window.__DOC=${JSON.stringify(doc).replace(/</g,"\\u003c")};(${paginar.toString()})();<\/script></body></html>`;
}
function hero(tipo, P, fecha){
  return {pie:pie(), hero:`<div class="hero">${marca(false)}
    <div class="doc"><div class="tipo">${E(tipo)}</div><div class="folio">${E(P.folio)}</div><div class="fecha">Nuevo León, ${fecha}</div></div></div>`,
    heroMini:`<div class="hero mini">${marca(true)}<div class="doc"><div class="folio">${E(P.folio)}</div><div class="fecha">${E(P.proyecto||P.cliente)}</div></div></div>`};
}

/* ---------- Cotización (a costo o con utilidad) ---------- */
function cotizacion(venta, medios){
  const P=PROY.actual, rows=PROY.calcular(P).filter(x=>x.R), fecha=new Date().toLocaleDateString("es-MX",{day:"numeric",month:"long",year:"numeric"});
  const sob=sobrantes(recopilar(rows), medios), sobV=sobranteVidrio(rows, P), sobVTot=sobV.reduce((a,g)=>a+g.costo,0), sobPTot=sob.reduce((a,s)=>a+s.costo,0), sobTot=sobPTot+sobVTot, sobM=sob.reduce((a,s)=>a+s.r.sobrante,0);
  // precio fijo (admin): esa partida sale con el precio que indicó el cliente; las demás no cambian
  const costos=rows.map(({pd,R})=>R.unit*pd.cantidad), base=costos.reduce((a,c)=>a+c,0), fijo=({pd})=>venta && +pd.precioFijo>0;
  let total=0, piezas=0;
  const bloques=rows.map(({pd,R},i)=>{
    const cant=+pd.cantidad||1; let pu, st;
    if(fijo(rows[i])){ pu=Math.round(+pd.precioFijo*100)/100; st=Math.round(pu*cant*100)/100; }
    else if(venta){ const parte=base>0?sobTot*costos[i]/base:0; pu=Math.round((costos[i]*venta.factor+parte)/cant); st=pu*cant; } else { st=costos[i]; pu=R.unit; }
    total+=st; piezas+=cant;
    const herr=[textoHerrajes(R), textoExtrasHerraje(R)].filter(Boolean).join(" · "), perf=textoPerfiles(R);
    const esp=[R.p.src?R.p.src.linea:pd.linea, "Acabado "+R.acabado].join(" · ");
    return `<div class="partida"><div><div class="n">${i+1}</div></div>
      <div>${pd.ubicacion?`<div class="ubi">${E(pd.ubicacion)}</div>`:""}<div class="desc">${E(R.p.nombre)} ${E(pd.cfg)}</div>
        <div class="esp">${E(esp)}</div><div class="esp"><b>Vidrio:</b> ${R.vidrio.sinVidrio?"Sin vidrio":E(R.vidrio.d)+(R.rellenoTxt?" (parte superior)":"")+(R.vidrio.noCosto?" · <b>no incluido en el precio</b>":"")}</div>${R.rellenoTxt?`<div class="esp"><b>Relleno:</b> ${E(R.rellenoTxt)}</div>`:""}${herr?`<div class="esp"><b>Herrajes:</b> ${E(herr)}</div>`:""}${perf?`<div class="esp"><b>Perfiles:</b> ${E(perf)}</div>`:""}
        <span class="med">${n2(C.medidasPd(pd).w)} × ${n2(C.medidasPd(pd).h)} m</span></div>
      <div class="c cant">${cant}</div><div class="r pu">${fmt(pu)}</div><div class="r st">${fmt(st)}</div>
      <div class="img">${C.elevSVG(R, 300, 215, null, {sinBastidor:true})}</div></div>`;
  });
  const h=hero(venta?"Cotización":"Cotización de materiales", P, fecha);
  const cabecera=`<div class="titulo">${venta?"Cotización de Cancelería de Aluminio y Vidrio":"Cotización de Materiales de Aluminio y Vidrio"}</div>
    ${venta?"":'<div class="subtitulo">Servicios Profesionales de Análisis de Costos</div>'}
    <div class="datos">${P.cliente?`<div><span class="lbl">Cliente</span><b>${E(P.cliente)}</b></div>`:""}${P.proyecto?`<div><span class="lbl">Proyecto</span><b>${E(P.proyecto)}</b></div>`:""}
      <div style="flex:.55"><span class="lbl">Partidas</span><b>${rows.length}</b></div><div style="flex:.55"><span class="lbl">Piezas</span><b>${piezas}</b></div></div>`;
  const thead=`<div class="thead"><span>#</span><span>Descripción</span><span class="c">Cant.</span><span class="r">P. unitario</span><span class="r">Subtotal</span><span class="c">Elevación</span></div>`;
  const iva=venta&&venta.iva?Math.round(total*16)/100:0;
  const filasSob=sob.filter(s=>s.r.sobrante>0.01).sort((a,b)=>b.costo-a.costo);
  const tablaSob=(filasSob.length?filasSob.slice(0,6).map(s=>`<tr><td>${E(s.nombre)} <span class="cl">${E(s.clave)}</span></td><td class="r mu">${n2(s.r.sobrante)} m</td><td class="r">${fmt(s.costo)}</td></tr>`).join("")
      +(filasSob.length>6?`<tr><td colspan="3" class="mu" style="font-size:8pt">y ${filasSob.length-6} perfiles más</td></tr>`:""):`<tr><td colspan="3" class="mu">Sin sobrante significativo de perfil.</td></tr>`)
      +sobV.map(g=>`<tr><td>Vidrio · ${E(g.vid.d)} <span class="cl">${txtLaminas(g)}</span></td><td class="r mu">${n2(g.sobM2)} m²</td><td class="r">${fmt(g.costo)}</td></tr>`).join("")
      +`<tr class="tot"><td>Costo total del sobrante</td><td class="r">${sobV.length?"":n2(sobM)+" m"}</td><td class="r">${fmt(sobTot)}</td></tr>`;
  const cond = (TALLER().condiciones||"").trim();  // términos propios del taller (p. ej. IDACSA) en lugar de la leyenda estándar
  const resumen = venta ? `<div class="resumen"><div class="izq">${cond?`<div class="note cond">${E(cond)}</div>`:`<div class="note">Precios en pesos mexicanos (MXN)${venta.iva?", con IVA desglosado":""}, calculados con las medidas y especificaciones proporcionadas. Vigentes a la fecha de emisión y sujetos a cambio sin previo aviso.</div>`}</div>
      <div class="der"><div class="box"><table class="tots"><tr><td>Partidas</td><td class="r">${rows.length}</td></tr><tr><td>Piezas totales</td><td class="r">${piezas}</td></tr><tr><td>Subtotal</td><td class="r">${fmt(total)}</td></tr>${venta.iva?`<tr><td>IVA 16%</td><td class="r">${fmt(iva)}</td></tr>`:""}</table></div>
      <div class="total"><div class="lbl"><b>Total</b>${E(P.folio)}</div><div class="amt">${fmt(total+iva)}<small>MXN</small></div></div></div></div>`
    : `<div class="resumen"><div class="izq"><div class="box sobr"><h3>Sobrante de ${sobV.length?"perfil y vidrio":"perfil"} del proyecto <span>optimización de cortes · ${medios?"medios tramos":"tramos completos"}${sobV.length?" · láminas de vidrio":""}</span></h3><table>${tablaSob}</table></div>
      <div class="legend"><b>Importante:</b> los importes de esta cotización corresponden exclusivamente al <b>costo de material</b> (perfiles de aluminio, vidrio y herrajes) calculado con las medidas y especificaciones proporcionadas.</div></div>
      <div class="der"><div class="box"><table class="tots"><tr><td>Partidas</td><td class="r">${rows.length}</td></tr><tr><td>Piezas totales</td><td class="r">${piezas}</td></tr><tr><td>Subtotal de material</td><td class="r">${fmt(total)}</td></tr></table></div>
      <div class="total"><div class="lbl"><b>Total de material</b>${E(P.folio)}</div><div class="amt">${fmt(total)}<small>MXN</small></div></div>
      <div class="note">Precios vigentes a la fecha de emisión, sujetos a cambio sin previo aviso por parte de los proveedores.</div></div></div>`;
  return documento((venta?"Cotización ":"Cotización de materiales ")+P.folio, CSS_COT, {folio:P.folio, ...h, cabecera, thead, bloques, resumen, firma:firma()});
}

/* ---------- Lista de material (formato nuevo) ---------- */
const CSS_LISTA=`h2.sec{font-size:10.5pt;color:#0f2a3d;margin:12pt 0 4pt;border-left:4pt solid #2f8fb5;padding-left:8pt}
h2.sec span{font-size:8pt;font-weight:400;color:#5b6a76;margin-left:4pt}
table.t{width:100%;border-collapse:collapse;font-size:8.8pt;break-inside:avoid}
table.t th{text-align:left;font-size:7.4pt;letter-spacing:.08em;text-transform:uppercase;color:#5b6a76;border-bottom:1.5pt solid #0f2a3d;padding:3pt 6pt}
table.t td{padding:3pt 6pt;border-bottom:1px solid #d9e1e7;vertical-align:top}
table.t th.r{text-align:right}.mono{font-family:Consolas,"Courier New",monospace}
.tramo{display:flex;flex-wrap:wrap;gap:3pt;margin:1pt 0}.tramo i{font-style:normal;background:#eef1f4;border-radius:3pt;padding:0 4pt;font-size:8pt}
.tramo i.med{background:#fff4e5}.tramo .lib{color:#b7791f;font-size:8pt}
.res{display:flex;gap:10pt;margin-top:10pt}.res .box{flex:1}.res b.big{font-size:13pt;color:#0f2a3d}`;
function listaMaterial(medios){
  const P=PROY.actual, rows=PROY.calcular(P).filter(x=>x.R), fecha=new Date().toLocaleDateString("es-MX",{day:"numeric",month:"long",year:"numeric"});
  const mat=recopilar(rows), perf=sobrantes(mat, medios).sort((a,b)=>String(a.clave).localeCompare(String(b.clave)));
  const piezas=rows.reduce((a,x)=>a+(+x.pd.cantidad||1),0);
  const h=hero("Lista de material", P, fecha);
  const cabecera=`<div class="titulo">Lista de Material</div><div class="subtitulo">${medios?"Optimización con medios tramos":"Optimización en tramos completos"} · sin desperdicio de corte</div>
    <div class="datos">${P.cliente?`<div><span class="lbl">Cliente</span><b>${E(P.cliente)}</b></div>`:""}${P.proyecto?`<div><span class="lbl">Proyecto</span><b>${E(P.proyecto)}</b></div>`:""}
      <div style="flex:.55"><span class="lbl">Partidas</span><b>${rows.length}</b></div><div style="flex:.55"><span class="lbl">Piezas</span><b>${piezas}</b></div></div>`;
  const bloques=[];
  // Partidas incluidas (referencia P1, P2… usada en los cortes)
  bloques.push(`<div><h2 class="sec">Partidas <span>referencia de los cortes</span></h2><table class="t"><thead><tr><th>Ref.</th><th>Partida</th><th>Medidas</th><th class="r">Cant.</th></tr></thead><tbody>${rows.map(({pd,R},i)=>`<tr><td class="mono">P${i+1}</td><td>${E(R.p.nombre)} ${E(pd.cfg)}${pd.ubicacion?` · <span class="mu">${E(pd.ubicacion)}</span>`:""}</td><td class="mono">${n2(C.medidasPd(pd).w)} × ${n2(C.medidasPd(pd).h)} m</td><td class="r">${pd.cantidad}</td></tr>`).join("")}</tbody></table></div>`);
  const totT=perf.reduce((a,p)=>a+p.r.tramos.length,0), totSob=perf.reduce((a,p)=>a+p.r.sobrante,0);
  bloques.push(`<div><h2 class="sec">Perfiles de aluminio <span>${totT} tramos · sobrante ${n2(totSob)} m</span></h2><table class="t"><thead><tr><th>Clave</th><th>Perfil</th><th>Acabado</th><th class="r">Tramo</th><th class="r">Requerido</th><th class="r">Comprar</th><th class="r">Sobrante</th></tr></thead><tbody>${
    perf.map(p=>`<tr><td class="mono"><b>${E(p.clave)}</b></td><td>${E(p.nombre)}</td><td>${E(p.acabado)}</td><td class="r mono">${n2(p.tramo)} m</td><td class="r mono">${n2(p.cortes.reduce((a,c)=>a+c.longitud,0))} m</td><td class="r"><b>${txtTramos(p.r)}</b></td><td class="r mono">${n2(p.r.sobrante)} m</td></tr>${p.r.excedentes.length?`<tr><td colspan="7" style="color:#b42318;font-size:8pt">⚠ ${p.r.excedentes.length} corte(s) más largos que el tramo: requieren empalme o tramo especial.</td></tr>`:""}`).join("")}</tbody></table></div>`);
  const hml=mat.herr.filter(x=>x.ml>0.01), hpz=mat.herr.filter(x=>x.pz>0), hm2=mat.herr.filter(x=>x.m2>0.001), hca=mat.herr.filter(x=>x.cart>0);
  if(hpz.length) bloques.push(`<div><h2 class="sec">Herrajes y accesorios <span>por pieza</span></h2><table class="t"><thead><tr><th>Clave</th><th>Descripción</th><th class="r">Cantidad</th></tr></thead><tbody>${hpz.sort((a,b)=>a.desc.localeCompare(b.desc)).map(x=>`<tr><td class="mono">${E(x.clave||"—")}</td><td>${E(x.desc)}</td><td class="r mono"><b>${Math.ceil(x.pz)} pzs</b></td></tr>`).join("")}</tbody></table></div>`);
  if(hml.length||hca.length) bloques.push(`<div><h2 class="sec">Herrajes y accesorios <span>por metro lineal</span></h2><table class="t"><thead><tr><th>Clave</th><th>Descripción</th><th class="r">Cantidad</th></tr></thead><tbody>${hml.sort((a,b)=>a.desc.localeCompare(b.desc)).map(x=>{ const c=x.hid&&C.HERR.get(String(x.hid)), cm=c&&c.compra&&c.compra.rinde>0 ? Math.ceil(x.ml/c.compra.rinde-1e-9) : 0;
      return `<tr><td class="mono">${E(x.clave||"—")}</td><td>${E(x.desc)}</td><td class="r mono"><b>${n2(x.ml)} ml</b>${cm?` → <b>${cm} ${E(c.compra.u)}${cm>1?(/[aeiou]$/i.test(c.compra.u)?"s":"es"):""}</b>`:""}</td></tr>`; }).join("")}${hca.map(x=>`<tr><td class="mono">${E(x.clave||"—")}</td><td>${E(x.desc)}</td><td class="r mono"><b>${Math.ceil(x.cart)} cartuchos</b></td></tr>`).join("")}</tbody></table></div>`);
  bloques.push(`<div><h2 class="sec">Vidrio${hm2.length?" y materiales por m²":""}</h2><table class="t"><thead><tr><th>Material</th><th class="r">Piezas</th><th class="r">Total m²</th></tr></thead><tbody>${mat.vid.map(v=>`<tr><td>${E(v.d)}</td><td class="r mono">${v.piezas}</td><td class="r mono"><b>${n2(v.m2)} m²</b></td></tr>`).join("")}${hm2.map(x=>`<tr><td>${E(x.desc)}</td><td class="r">—</td><td class="r mono"><b>${n2(x.m2)} m²</b></td></tr>`).join("")}</tbody></table></div>`);
  // Piezas de vidrio con medida (base para comprar láminas o mandar a fabricar)
  mat.vid.forEach(v=>bloques.push(`<div><h2 class="sec">Piezas de vidrio · ${E(v.d)} <span>${v.cortes.some(c=>c.calc)?"* medidas calculadas con descuentos (por validar)":"medida del cancel completo"}</span></h2><table class="t"><thead><tr><th>Ref.</th><th class="r">Ancho</th><th class="r">Alto</th><th class="r">Piezas</th><th class="r">m²</th></tr></thead><tbody>${v.cortes.map(c=>`<tr><td class="mono">${E(c.ref)}${c.calc?" *":""}</td><td class="r mono">${(+c.w).toFixed(3)} m</td><td class="r mono">${(+c.h).toFixed(3)} m</td><td class="r">${c.n}</td><td class="r mono">${n2(c.n*c.w*c.h)}</td></tr>`).join("")}</tbody></table></div>`));
  // Distribución de cortes: un bloque por perfil
  bloques.push(`<div><h2 class="sec">Distribución de cortes <span>cada fila es un tramo · referencia de partida entre paréntesis</span></h2></div>`);
  perf.forEach(p=>{ bloques.push(`<div><table class="t"><thead><tr><th style="width:24%">${E(p.clave)} · ${E(p.nombre)}</th><th>Cortes en el tramo (m)</th></tr></thead><tbody>${p.r.tramos.map((t,k)=>`<tr><td class="mono">Tramo ${k+1}${t.medio?" (½ tramo)":""} · ${n2(t.total)} m</td><td><div class="tramo">${t.cortes.map(c=>`<i${t.medio?' class="med"':""}>${(+c.longitud).toFixed(3)} (${E(c.ubicacion)})</i>`).join("")}<span class="lib">libre ${n2(t.libre)} m</span></div></td></tr>`).join("")}</tbody></table></div>`); });
  const resumen=`<div class="res"><div class="box"><span class="cl">Tramos de perfil</span><br><b class="big">${totT}</b></div><div class="box"><span class="cl">Sobrante de perfil</span><br><b class="big">${n2(totSob)} m</b></div><div class="box"><span class="cl">Vidrio</span><br><b class="big">${n2(mat.vid.reduce((a,v)=>a+v.m2,0))} m²</b></div></div>`;
  return documento("Lista de material "+P.folio, CSS_LISTA, {folio:P.folio, ...h, cabecera, thead:"", bloques, resumen, firma:""});
}

/* =====================================================================
   VIDRIO: pedido a fabricación (templado, Duovent, laminado, espejo a medida)
   y láminas para cortar en el taller (optimización con cortes de lado a lado).
   Medidas en milímetros enteros. Láminas sin orilla y sin separación de corte.
   ===================================================================== */
const MM = m => Math.round((+m||0)*1000);
const esEspejo = v => /espejo/i.test(v.d||"");
// ¿Se manda a fabricar a la medida o se corta de lámina en el taller?
function destino(v, espejoFab){
  const t = String(v.tipo||"").toUpperCase(), d = String(v.d||"");
  if(t==="DUOVENT" || t==="TEMPLADO" || /templad|laminad|duovent/i.test(d)) return "fab";
  if(esEspejo(v)) return espejoFab ? "fab" : "lam";
  return "lam";
}
const sepDe = R => (R.vidrio.sep && R.vidrio.sep.nom) || ((R.herrajes.find(h=>String(h.hid||"").startsWith("sep:"))||{}).desc||"").replace(/^Separador Duovent\s*/i,"");
/* Todas las piezas de vidrio del proyecto con su referencia P1-A, P1-B… */
function piezasProyecto(rows){
  const out = [];
  rows.forEach(({pd,R},i)=>{ const v=R.vidrio, q=+pd.cantidad||1;
    (v.piezas||[{n:v.pzs,w:v.w,h:v.h}]).forEach((x,j)=>out.push({part:i, letra:C.LETRA(j), ref:"P"+(i+1)+"-"+C.LETRA(j), n:x.n*q, porCancel:x.n, w:MM(x.w), h:MM(x.h),
      vid:C.VIDRIOS.find(z=>String(z.id)===String(v.id)) || {id:v.id, d:v.d, tipo:v.tipo, m2:v.pu}, d:v.d, tipo:v.tipo, pu:v.pu, sep:sepDe(R), medida:v.medida||"verificar", motivo:v.motivo||"", R, pd}));
  });
  return out;
}

/* ---------- Optimizador de láminas: guillotina (cortes de lado a lado), giro permitido ---------- */
function empacar(piezas, W, H, orden){
  const ps = piezas.slice().sort(orden), hojas = [], fuera = [];
  const cabe = (f,w,h) => w<=f.w && h<=f.h;
  function colocar(hj, p){
    let mejor = null;
    hj.libres.forEach((f,fi)=>[[p.w,p.h,false],[p.h,p.w,true]].forEach(([w,h,rot])=>{ if(!cabe(f,w,h)) return;
      const sc = Math.min(f.w-w, f.h-h); if(!mejor || sc<mejor.sc || (sc===mejor.sc && f.w*f.h<mejor.a)) mejor = {fi, w, h, rot, sc, a:f.w*f.h}; }));
    if(!mejor) return false;
    const f = hj.libres.splice(mejor.fi,1)[0], {w,h} = mejor;
    hj.puestas.push({x:f.x, y:f.y, w, h, rot:mejor.rot, p});
    const dw = f.w-w, dh = f.h-h; // corte por el eje del sobrante más corto (deja retazos más grandes)
    if(dw<dh){ if(dw>0) hj.libres.push({x:f.x+w, y:f.y, w:dw, h}); if(dh>0) hj.libres.push({x:f.x, y:f.y+h, w:f.w, h:dh}); }
    else     { if(dw>0) hj.libres.push({x:f.x+w, y:f.y, w:dw, h:f.h}); if(dh>0) hj.libres.push({x:f.x, y:f.y+h, w, h:dh}); }
    return true;
  }
  ps.forEach(p=>{
    if(!((p.w<=W&&p.h<=H)||(p.h<=W&&p.w<=H))){ fuera.push(p); return; }
    if(hojas.some(hj=>colocar(hj,p))) return;
    const hj = {W, H, puestas:[], libres:[{x:0,y:0,w:W,h:H}]}; hojas.push(hj); colocar(hj,p);
  });
  return {hojas, fuera};
}
const ORDENES = [(a,b)=>b.w*b.h-a.w*a.h, (a,b)=>Math.max(b.w,b.h)-Math.max(a.w,a.h), (a,b)=>b.h-a.h||b.w-a.w, (a,b)=>b.w-a.w||b.h-a.h, (a,b)=>(b.w+b.h)-(a.w+a.h)];
function mejorEmpaque(piezas, W, H){
  let best = null;
  ORDENES.forEach(o=>{ const r = empacar(piezas, W, H, o); if(!best || r.hojas.length<best.hojas.length || (r.hojas.length===best.hojas.length && r.fuera.length<best.fuera.length)) best = r; });
  return best;
}
/* Láminas para un vidrio: llena láminas completas y cada una se cambia por media o cuarto si sus piezas caben (precio proporcional) */
function optimizar(piezas, W, H, conFracciones){
  const indiv = []; piezas.forEach(p=>{ for(let k=0;k<p.n;k++) indiv.push({...p, n:1}); });
  const base = mejorEmpaque(indiv, W, H);
  const tams = conFracciones ? [{w:W/2,h:H/2,f:.25,t:"cuarto"},{w:W/2,h:H,f:.5,t:"media"},{w:W,h:H/2,f:.5,t:"media"}].map(t=>({...t, w:Math.floor(t.w), h:Math.floor(t.h)})) : [];
  // Cada lámina completa se cambia por la combinación más barata de medias o cuartos que acomode sus mismas piezas
  const laminas = base.hojas.flatMap(hj=>{
    const ps = hj.puestas.map(x=>x.p); let mejor = {costo:1, hojas:[{...hj, frac:1, tipo:"completa"}]};
    for(const t of tams){ const r = mejorEmpaque(ps, t.w, t.h), costo = r.hojas.length*t.f;
      if(!r.fuera.length && costo < mejor.costo-1e-9) mejor = {costo, hojas:r.hojas.map(x=>({...x, frac:t.f, tipo:t.t}))}; }
    return mejor.hojas;
  });
  laminas.forEach(l=>{ l.usado = l.puestas.reduce((a,x)=>a+x.w*x.h,0); l.area = l.W*l.H;
    l.retazos = l.libres.filter(f=>Math.min(f.w,f.h)>=300).sort((a,b)=>b.w*b.h-a.w*a.h); });
  return {laminas, fuera:base.fuera};
}
/* Agrupa por vidrio las piezas que se cortan de lámina y calcula compra y sobrante */
function calcLaminas(rows, espejoFab, conFracciones){
  const grupos = new Map();
  piezasProyecto(rows).filter(p=>destino(p.vid, espejoFab)==="lam").forEach(p=>{ const k=String(p.vid.id); if(!grupos.has(k)) grupos.set(k,{vid:p.vid, piezas:[]}); grupos.get(k).piezas.push(p); });
  return [...grupos.values()].map(g=>{
    const W = MM(g.vid.ancho), H = MM(g.vid.alto), m2p = +g.vid.m2||0, usadoM2 = g.piezas.reduce((a,p)=>a+p.n*p.w*p.h,0)/1e6;
    if(!(W>0 && H>0) || (W===1000 && H===1000)) return {...g, sinMedida:true, usadoM2, m2p, sobM2:0, costo:0};
    const rollo = /\brollo\b/i.test(g.vid.d||""); // los rollos (policarbonato celular) no se venden en medias ni cuartos
    const r = optimizar(g.piezas, W, H, conFracciones && !rollo);
    const compraM2 = r.laminas.reduce((a,l)=>a+l.area,0)/1e6, enLam = r.laminas.reduce((a,l)=>a+l.usado,0)/1e6;
    const cuenta = {completa:0, media:0, cuarto:0}; r.laminas.forEach(l=>cuenta[l.tipo]++);
    return {...g, W, H, m2p, usadoM2, compraM2, sobM2:compraM2-enLam, costo:(compraM2-enLam)*m2p, ...r, cuenta, rollo};
  });
}
const txtLaminas = (g) => { const c=g.cuenta, mW=(g.W/1000).toFixed(2), mH=(g.H/1000).toFixed(2), h=(n,t)=>n?`${n} ${t}`:"";
  if(g.rollo) return h(c.completa, `rollo${c.completa>1?"s":""} de ${mW} × ${mH}`) || "—";
  return [h(c.completa, `de ${mW} × ${mH}`), h(c.media, "media"+(c.media>1?"s":"")), h(c.cuarto, "cuarto"+(c.cuarto>1?"s":""))].filter(Boolean).join(" + ") || "—"; };
/* Sobrante de vidrio para las cotizaciones (mismo trato que el sobrante de perfil) */
function sobranteVidrio(rows, P){ return calcLaminas(rows.filter(r=>!(r.R&&r.R.vidrio&&r.R.vidrio.noCosto)), !!(P&&P.espejoFab), true).filter(g=>!g.sinMedida && g.costo>0.005); }

/* ---------- Dibujo de una lámina ---------- */
function svgLamina(l, ancho){
  const k = ancho/l.W, alto = l.H*k, t = v => (v*k).toFixed(1);
  let s = `<svg viewBox="0 0 ${ancho} ${alto.toFixed(1)}" width="${ancho}" height="${alto.toFixed(1)}" xmlns="http://www.w3.org/2000/svg"><rect x="0" y="0" width="${ancho}" height="${alto.toFixed(1)}" fill="#fbe9d0" stroke="#7a5a2a" stroke-width="1"/>`;
  s += `<defs><pattern id="hx" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="#e2b77a" stroke-width="1.2"/></pattern></defs><rect x="0" y="0" width="${ancho}" height="${alto.toFixed(1)}" fill="url(#hx)"/>`;
  l.retazos.forEach(f=>{ s += `<rect x="${t(f.x)}" y="${t(f.y)}" width="${t(f.w)}" height="${t(f.h)}" fill="none" stroke="#2f855a" stroke-width="1" stroke-dasharray="4 3"/>`; });
  l.puestas.forEach(x=>{ const w=x.w*k, h=x.h*k, fs=Math.max(6, Math.min(11, w/7, h/3.2));
    s += `<rect x="${t(x.x)}" y="${t(x.y)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="#d7ebf3" stroke="#2f6f8f" stroke-width="1"/>`;
    if(w>18 && h>14) s += `<text x="${(x.x*k+w/2).toFixed(1)}" y="${(x.y*k+h/2-fs*.15).toFixed(1)}" text-anchor="middle" font-size="${fs.toFixed(1)}" font-weight="700" fill="#0f2a3d">${E(x.p.ref)}${x.rot?" ↻":""}</text><text x="${(x.x*k+w/2).toFixed(1)}" y="${(x.y*k+h/2+fs*1.05).toFixed(1)}" text-anchor="middle" font-size="${(fs*.85).toFixed(1)}" fill="#33434f">${x.w} × ${x.h}</text>`; });
  return s + "</svg>";
}

/* ---------- Documento: Pedido de vidrio a fabricación ---------- */
const CSS_VID = CSS_LISTA + `.pv{display:grid;grid-template-columns:2.9in 1fr;gap:10pt;border-bottom:1px solid #d9e1e7;padding:8pt 0;break-inside:avoid}
.pv .elev{border:1px solid #d9e1e7;border-radius:6pt;background:#fbfcfd;height:2.05in;display:flex;align-items:center;justify-content:center}.pv .elev svg{width:100%;height:100%}
.pv h3{font-size:10.2pt;color:#0f2a3d}.pv .ubi{font-size:7.5pt;letter-spacing:.1em;text-transform:uppercase;color:#2f8fb5;font-weight:700}
.ver{display:inline-block;background:#fff1e0;color:#b45309;border:1px solid #f0c98a;border-radius:4pt;padding:0 5pt;font-size:7.6pt;font-weight:700;white-space:nowrap}
.okm{display:inline-block;color:#2f855a;font-size:7.6pt;font-weight:700}
.alerta{background:#fff1e0;border-left:4pt solid #d97706;border-radius:6pt;padding:8pt 12pt;font-size:8.7pt;color:#7c3e06;margin-top:8pt}.alerta b{color:#7c2d12}
.lam{border:1px solid #d9e1e7;border-radius:6pt;padding:6pt;break-inside:avoid}.lam .cap{font-size:8.4pt;color:#33434f;margin-top:3pt}.lam .cap b{color:#0f2a3d}
.lams{display:grid;grid-template-columns:1fr 1fr;gap:8pt;margin-top:6pt;break-inside:avoid}.lams.una{grid-template-columns:1fr}
.ley{display:flex;gap:12pt;font-size:7.8pt;color:#5b6a76;margin-top:4pt}.ley i{display:inline-block;width:10pt;height:8pt;border:1px solid #2f6f8f;background:#d7ebf3;vertical-align:-1pt;margin-right:3pt}.ley i.s{background:#fbe9d0;border-color:#7a5a2a}.ley i.r{background:none;border:1px dashed #2f855a}`;
function pedidoVidrio(espejoFab, conElev){
  const P=PROY.actual, rows=PROY.calcular(P).filter(x=>x.R), fecha=new Date().toLocaleDateString("es-MX",{day:"numeric",month:"long",year:"numeric"});
  const fab = piezasProyecto(rows).filter(p=>destino(p.vid, espejoFab)==="fab");
  const h = hero("Pedido de vidrio", P, fecha), nVer = fab.filter(p=>p.medida!=="ok").length;
  const grupos = new Map(); fab.forEach(p=>{ const k=p.d+"|"+(p.sep||""); if(!grupos.has(k)) grupos.set(k,{d:p.d, tipo:p.tipo, sep:p.sep, piezas:[]}); grupos.get(k).piezas.push(p); });
  const m2 = ps => ps.reduce((a,p)=>a+p.n*p.w*p.h,0)/1e6, sepMl = ps => ps.reduce((a,p)=>a+p.n*2*(p.w+p.h),0)/1000;
  const cabecera = `<div class="titulo">Pedido de Vidrio a Fabricación</div><div class="subtitulo">Medidas de fabricación en milímetros · ancho × alto · ya con descuentos</div>
    <div class="datos">${P.cliente?`<div><span class="lbl">Cliente</span><b>${E(P.cliente)}</b></div>`:""}${P.proyecto?`<div><span class="lbl">Proyecto</span><b>${E(P.proyecto)}</b></div>`:""}
      <div style="flex:.55"><span class="lbl">Piezas</span><b>${fab.reduce((a,p)=>a+p.n,0)}</b></div><div style="flex:.55"><span class="lbl">Total m²</span><b>${n2(m2(fab))}</b></div></div>
    ${nVer?`<div class="alerta"><b>Atención: ${nVer} medida(s) marcadas «verificar».</b> Sus descuentos de vidrio aún no están validados con un cancel real. Revíselas antes de enviar: un vidrio templado no se puede recortar.</div>`:""}`;
  const bloques = [];
  [...grupos.values()].forEach(g=>{
    const dv = /duovent/i.test(g.tipo+" "+g.d);
    bloques.push(`<div><h2 class="sec">${E(g.d)}${dv&&g.sep?` <span>separador ${E(g.sep)}</span>`:""}<span>${g.piezas.reduce((a,p)=>a+p.n,0)} piezas · ${n2(m2(g.piezas))} m²${dv?` · separador ${n2(sepMl(g.piezas))} ml`:""}</span></h2>
      <table class="t"><thead><tr><th>Ref.</th><th>Partida</th><th class="r">Cant.</th><th class="r">Ancho</th><th class="r">Alto</th><th class="r">m²</th><th></th></tr></thead><tbody>${
      g.piezas.map(p=>`<tr><td class="mono"><b>${E(p.ref)}</b></td><td>${E(p.R.p.nombre)} ${E(p.pd.cfg)}${p.pd.ubicacion?` · <span class="mu">${E(p.pd.ubicacion)}</span>`:""}</td><td class="r"><b>${p.n}</b></td><td class="r mono"><b>${p.w}</b></td><td class="r mono"><b>${p.h}</b></td><td class="r mono">${n2(p.n*p.w*p.h/1e6)}</td><td>${p.medida==="ok"?`<span class="okm">✓ validada</span>`:`<span class="ver" title="${E(p.motivo)}">verificar</span>`}</td></tr>`).join("")}</tbody></table></div>`);
  });
  if(conElev){
    bloques.push(`<div><h2 class="sec">Elevaciones <span>vista exterior · cada vidrio con su letra y medida de fabricación (mm)</span></h2></div>`);
    rows.forEach(({pd,R},i)=>{ const ps = fab.filter(p=>p.part===i); if(!ps.length) return;
      bloques.push(`<div class="pv"><div class="elev">${C.elevSVG(R, 330, 236, null, {etiquetas:true, sinBastidor:true})}</div><div>${pd.ubicacion?`<div class="ubi">${E(pd.ubicacion)}</div>`:""}<h3>P${i+1} · ${E(R.p.nombre)} ${E(pd.cfg)}</h3>
        <div class="mu" style="font-size:8.6pt">Cancel ${MM(C.medidasPd(pd).w)} × ${MM(C.medidasPd(pd).h)} mm · ${pd.cantidad} pieza(s) · ${E(R.vidrio.d)}${ps[0].sep?` · separador ${E(ps[0].sep)}`:""}</div>
        <table class="t" style="margin-top:5pt"><thead><tr><th>Vidrio</th><th class="r">Por cancel</th><th class="r">Total</th><th class="r">Ancho × alto (mm)</th></tr></thead><tbody>${ps.map(p=>`<tr><td class="mono"><b>${E(p.ref)}</b></td><td class="r">${p.porCancel}</td><td class="r"><b>${p.n}</b></td><td class="r mono"><b>${p.w} × ${p.h}</b> ${p.medida==="ok"?"":'<span class="ver">verificar</span>'}</td></tr>`).join("")}</tbody></table></div></div>`); });
  }
  const resumen = `<div class="res"><div class="box"><span class="cl">Piezas</span><br><b class="big">${fab.reduce((a,p)=>a+p.n,0)}</b></div>${[...grupos.values()].map(g=>`<div class="box"><span class="cl">${E(g.d)}</span><br><b class="big">${n2(m2(g.piezas))} m²</b></div>`).join("")}</div>`;
  return documento("Pedido de vidrio "+P.folio, CSS_VID, {folio:P.folio, ...h, cabecera, thead:"", bloques, resumen, firma:""});
}

/* ---------- Documento: Láminas de vidrio y acomodo de cortes ---------- */
function laminasVidrio(espejoFab, conFracciones){
  const P=PROY.actual, rows=PROY.calcular(P).filter(x=>x.R), fecha=new Date().toLocaleDateString("es-MX",{day:"numeric",month:"long",year:"numeric"});
  const gs = calcLaminas(rows, espejoFab, conFracciones), h = hero("Láminas de vidrio", P, fecha);
  const ok = gs.filter(g=>!g.sinMedida), costoSob = ok.reduce((a,g)=>a+g.costo,0);
  const cabecera = `<div class="titulo">Láminas de Vidrio y Acomodo de Cortes</div><div class="subtitulo">${conFracciones?"Láminas completas, medias y cuartos (precio proporcional)":"Solo láminas completas"} · cortes de lado a lado · medidas en mm</div>
    <div class="datos">${P.cliente?`<div><span class="lbl">Cliente</span><b>${E(P.cliente)}</b></div>`:""}${P.proyecto?`<div><span class="lbl">Proyecto</span><b>${E(P.proyecto)}</b></div>`:""}
      <div style="flex:.7"><span class="lbl">Láminas</span><b>${ok.reduce((a,g)=>a+g.laminas.length,0)}</b></div><div style="flex:.8"><span class="lbl">Sobrante</span><b>${n2(ok.reduce((a,g)=>a+g.sobM2,0))} m² · ${fmt(costoSob)}</b></div></div>`;
  const bloques = [];
  bloques.push(`<div><h2 class="sec">Láminas a comprar</h2><table class="t"><thead><tr><th>Vidrio</th><th>Comprar</th><th class="r">Vidrio usado</th><th class="r">Comprado</th><th class="r">Sobrante</th><th class="r">Costo sobrante</th></tr></thead><tbody>${
    gs.map(g=>g.sinMedida ? `<tr><td>${E(g.vid.d)}</td><td colspan="5" style="color:#b45309">Sin medida de lámina en el catálogo: ${n2(g.usadoM2)} m² de piezas. Capture ancho y alto de la lámina en Catálogos → Vidrios.</td></tr>`
      : `<tr><td>${E(g.vid.d)}</td><td><b>${txtLaminas(g)}</b></td><td class="r mono">${n2(g.usadoM2)} m²</td><td class="r mono">${n2(g.compraM2)} m²</td><td class="r mono">${n2(g.sobM2)} m²</td><td class="r"><b>${fmt(g.costo)}</b></td></tr>${g.fuera.length?`<tr><td colspan="6" style="color:#b42318;font-size:8pt">⚠ ${g.fuera.length} pieza(s) no caben en la lámina de ${(g.W/1000).toFixed(2)} × ${(g.H/1000).toFixed(2)} m: ${g.fuera.map(p=>E(p.ref)+" "+p.w+"×"+p.h).join(", ")}</td></tr>`:""}`).join("") || `<tr><td colspan="6" class="mu">No hay vidrios que se corten de lámina en este proyecto (todos van a fabricación).</td></tr>`}</tbody></table></div>`);
  ok.forEach(g=>{
    bloques.push(`<div><h2 class="sec">${E(g.vid.d)} <span>lámina ${(g.W/1000).toFixed(2)} × ${(g.H/1000).toFixed(2)} m · ${txtLaminas(g)} · sobrante ${n2(g.sobM2)} m²</span></h2>
      <div class="ley"><span><i></i>pieza (↻ = girada)</span><span><i class="s"></i>desperdicio</span><span><i class="r"></i>retazo aprovechable (30 × 30 cm o más)</span></div></div>`);
    for(let k=0;k<g.laminas.length;k+=2){ const par = g.laminas.slice(k,k+2);
      bloques.push(`<div class="lams${par.length===1?" una":""}">${par.map((l,j)=>`<div class="lam">${svgLamina(l, par.length===1?520:250)}
        <div class="cap"><b>Lámina ${k+j+1}${l.tipo!=="completa"?" ("+l.tipo+")":""}</b> · ${(l.W/1000).toFixed(2)} × ${(l.H/1000).toFixed(2)} m · ${l.puestas.length} pieza(s) · aprovecha ${Math.round(l.usado/l.area*100)}%
        ${l.retazos.length?`<br>Retazos: ${l.retazos.map(f=>Math.round(f.w)+" × "+Math.round(f.h)).join(", ")} mm`:""}</div></div>`).join("")}</div>`); }
  });
  const resumen = `<div class="res"><div class="box"><span class="cl">Láminas a comprar</span><br><b class="big">${ok.reduce((a,g)=>a+g.laminas.length,0)}</b></div><div class="box"><span class="cl">Vidrio usado</span><br><b class="big">${n2(ok.reduce((a,g)=>a+g.usadoM2,0))} m²</b></div><div class="box"><span class="cl">Costo del sobrante</span><br><b class="big">${fmt(costoSob)}</b></div></div>`;
  return documento("Láminas de vidrio "+P.folio, CSS_VID, {folio:P.folio, ...h, cabecera, thead:"", bloques, resumen, firma:""});
}
function abrirVidrio(tipo){
  const P=PROY.actual; if(!P.partidas.length){ UI.toast("Agregue al menos una partida", true); return; }
  const rows=PROY.calcular(P).filter(x=>x.R), todas=piezasProyecto(rows), hayEsp=todas.some(p=>esEspejo(p.vid));
  let espejoFab=!!P.espejoFab, frac=P.laminasFrac!==false, elev=P.pedidoElev!==false;
  const nFab=()=>todas.filter(p=>destino(p.vid,espejoFab)==="fab").reduce((a,p)=>a+p.n,0), nLam=()=>todas.filter(p=>destino(p.vid,espejoFab)==="lam").reduce((a,p)=>a+p.n,0);
  const titulo = tipo==="pedido" ? "Pedido de vidrio a fabricación" : "Láminas de vidrio";
  const b=UI.modal(`<div class="mb-head"><h2>${titulo}</h2><button class="btn" type="button" id="ov-cerrar">Cerrar</button></div>
    <p class="note">${tipo==="pedido"?"Templados, Duovent y laminados se mandan a fabricar con la medida exacta. El cristal sencillo, acrílico y espejo (si así lo elige) se cortan de lámina en el taller.":"Acomodo de las piezas que se cortan en el taller para comprar las menos láminas posibles. El desperdicio se suma al sobrante del proyecto."}</p>
    ${hayEsp?`<div class="tramos-op" id="ov-esp"><button type="button" data-e="0"><b>Espejo por lámina</b><span>Se corta en el taller</span></button><button type="button" data-e="1"><b>Espejo a fabricación</b><span>Se pide a la medida</span></button></div>`:""}
    ${tipo==="laminas"?`<div class="tramos-op" id="ov-frac"><button type="button" data-f="1"><b>Completas, medias y cuartos</b><span>Precio proporcional · menos sobrante</span></button><button type="button" data-f="0"><b>Solo láminas completas</b></button></div>`
      :`<label class="check"><input type="checkbox" id="ov-elev"${elev?" checked":""}> Incluir elevaciones con la letra y medida de cada vidrio</label>`}
    <p class="prev" id="ov-prev"></p>
    <div class="fila-btns"><button class="btn pri" type="button" id="ov-ok">Generar</button></div>`);
  const q=id=>b.querySelector("#"+id);
  const pintar=()=>{ b.querySelectorAll("#ov-esp button").forEach(x=>x.classList.toggle("on",(x.dataset.e==="1")===espejoFab)); b.querySelectorAll("#ov-frac button").forEach(x=>x.classList.toggle("on",(x.dataset.f==="1")===frac));
    q("ov-prev").innerHTML = tipo==="pedido" ? `${nFab()} pieza(s) a fabricación${nLam()?` · ${nLam()} se cortan de lámina (vea «Láminas de vidrio»)`:""}.` : `${nLam()} pieza(s) se cortan de lámina${nFab()?` · ${nFab()} van a fabricación (vea «Pedido de vidrio»)`:""}.`; };
  b.addEventListener("click", e=>{ const t=e.target.closest("[data-e],[data-f]"); if(!t) return; if(t.dataset.e!=null) espejoFab=t.dataset.e==="1"; if(t.dataset.f!=null) frac=t.dataset.f==="1"; pintar(); });
  pintar();
  q("ov-cerrar").onclick=UI.cerrarModal;
  q("ov-ok").onclick=async ()=>{
    if(tipo==="pedido" && !nFab()){ UI.toast("Este proyecto no tiene vidrios para mandar a fabricar", true); return; }
    if(tipo==="laminas" && !nLam()){ UI.toast("Este proyecto no tiene vidrios que se corten de lámina", true); return; }
    if(tipo==="pedido") elev=q("ov-elev").checked;
    P.espejoFab=espejoFab; P.laminasFrac=frac; P.pedidoElev=elev;
    await prepararDatos();
    const html = tipo==="pedido" ? pedidoVidrio(espejoFab, elev) : laminasVidrio(espejoFab, frac);
    if(P.id) await PROY.guardar(true);
    vistaPrevia(titulo+" "+(P.folio||"sin guardar"), html);
  };
}

/* ---------- Vista previa e impresión ---------- */
/* El navegador propone como nombre del PDF el título de la página principal (no el del iframe): se cambia mientras se imprime. */
function imprimirCon(fr, titulo){
  const w=fr.contentWindow, antes=document.title, nombre=titulo.replace(/[\/:*?"<>|]/g,"-").trim();
  const volver=()=>{ if(document.title===nombre) document.title=antes; };
  w.document.title=nombre; document.title=nombre;
  w.addEventListener("afterprint", ()=>setTimeout(volver,300), {once:true});
  const obs=new MutationObserver(()=>{ if(!fr.isConnected){ obs.disconnect(); volver(); } }); obs.observe(document.body,{childList:true,subtree:true});
  w.focus(); w.print();
}
function vistaPrevia(titulo, html){
  const b=UI.modal(`<div class="mb-head"><h2>${E(titulo)}</h2><button class="btn pri" type="button" id="vp-print">Imprimir / Guardar PDF</button><button class="btn" type="button" id="vp-cerrar">Cerrar</button></div><iframe id="vp-frame" title="${E(titulo)}"></iframe>`, true);
  const fr=b.querySelector("#vp-frame"); fr.srcdoc=html;
  b.querySelector("#vp-print").onclick=()=>{ try{ imprimirCon(fr, titulo); }catch(e){ UI.toast("No se pudo abrir la impresión: "+e.message, true); } };
  b.querySelector("#vp-cerrar").onclick=UI.cerrarModal;
}
function abrir(tipo){
  const P=PROY.actual;
  if(tipo==="costo" && window.PERFIL && !window.PERFIL.admin){ UI.toast("La cotización de materiales es exclusiva de SCAVi", true); return; }
  if(!P.partidas.length){ UI.toast("Agregue al menos una partida", true); return; }
  const rows=PROY.calcular(P).filter(x=>x.R), mat=recopilar(rows);
  if(tipo==="pedido"||tipo==="laminas"){ abrirVidrio(tipo); return; }
  const sv=sobranteVidrio(rows, P).reduce((a,g)=>a+g.costo,0), sobT=m=>sobrantes(mat,m).reduce((a,s)=>a+s.costo,0)+sv, sc=sobT(false), sm=sobT(true);
  let medios=!!P.mediosTramos;
  const titulo={costo:"Cotización de materiales", venta:"Cotización con utilidad", lista:"Lista de material"}[tipo];
  const b=UI.modal(`<div class="mb-head"><h2>${titulo}</h2><button class="btn" type="button" id="op-cerrar">Cerrar</button></div>
    <p class="note">Proyecto ${E(P.folio||"sin guardar")} · ${rows.length} partidas.</p>
    <div class="tramos-op"><button type="button" data-m="0"><b>Tramos completos</b><span>Todos los perfiles en tramo completo</span><span>Sobrante ${fmt(sc)}</span></button>
      <button type="button" data-m="1"><b>Medios tramos</b><span>Si los cortes caben en la mitad, se compra medio tramo</span><span>Sobrante ${fmt(sm)}</span></button></div>
    ${tipo==="venta"?`<div class="kv"><label>Factor de utilidad<input id="op-factor" type="number" min="1" step="0.01" value="${P.factorUtilidad||1.35}"></label>
      <label style="align-self:end"><span class="check" style="margin:0"><input id="op-iva" type="checkbox"${P.cotVentaIva?" checked":""}> Agregar IVA 16%</span></label></div>
      <p class="prev" id="op-prev"></p>`:""}
    <div class="fila-btns"><button class="btn pri" type="button" id="op-ok">Generar</button></div>`);
  const marcar=()=>b.querySelectorAll(".tramos-op button").forEach(x=>x.classList.toggle("on", (x.dataset.m==="1")===medios));
  const prev=()=>{ if(tipo!=="venta") return; const f=+b.querySelector("#op-factor").value||1, fj=rows.filter(({pd})=>+pd.precioFijo>0), libres=rows.filter(({pd})=>!(+pd.precioFijo>0));
    const costo=libres.reduce((a,{pd,R})=>a+R.unit*pd.cantidad,0), cT=rows.reduce((a,{pd,R})=>a+R.unit*pd.cantidad,0), s=cT>0?(medios?sm:sc)*costo/cT:0, fijo=fj.reduce((a,{pd})=>a+pd.precioFijo*pd.cantidad,0);
    const sub=costo*f+s+fijo, iva=b.querySelector("#op-iva").checked; b.querySelector("#op-prev").innerHTML=`${libres.length?`Costo ${fmt(costo)} × ${f} + sobrante ${fmt(s)}`:""}${fj.length?`${libres.length?" + ":""}${fj.length} partida(s) con precio fijo ${fmt(fijo)}`:""} ≈ <b>${fmt(sub*(iva?1.16:1))}</b>${iva?" con IVA":" sin IVA"} (cada precio unitario se redondea a peso).`; };
  marcar(); prev();
  b.querySelector(".tramos-op").addEventListener("click", e=>{ const t=e.target.closest("[data-m]"); if(!t) return; medios=t.dataset.m==="1"; marcar(); prev(); });
  b.addEventListener("input", prev);
  b.querySelector("#op-cerrar").onclick=UI.cerrarModal;
  b.querySelector("#op-ok").onclick=async ()=>{
    await prepararDatos();
    P.mediosTramos=medios;
    let html;
    if(tipo==="venta"){ const f=+b.querySelector("#op-factor").value; if(!(f>=1)){ UI.toast("El factor debe ser 1 o mayor", true); return; }
      P.factorUtilidad=f; P.cotVentaIva=b.querySelector("#op-iva").checked; html=cotizacion({factor:f, iva:P.cotVentaIva}, medios); }
    else if(tipo==="costo") html=cotizacion(null, medios);
    else html=listaMaterial(medios);
    if(P.id) await PROY.guardar(true);
    vistaPrevia(({costo:"Cotizacion de materiales", venta:"Cotizacion", lista:"Lista de material"}[tipo]+" "+(P.folio||"sin guardar")), html);
  };
}
window.IMPR={abrir, cotizacion, listaMaterial, ffd, recopilar, pedidoVidrio, laminasVidrio, calcLaminas, optimizar, piezasProyecto, destino};
})();
