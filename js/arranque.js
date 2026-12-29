/* =====================================================================
   Arranque: Firebase (proyecto cotizador-scavi), inicio de sesión y datos.
   · Recetas Cuprum: archivo público data/recetas_cuprum.json
   · Recetas y precios SCAVi: Firestore catalogo/scavi (solo con sesión).
     Si aún no está en la nube y existe data/scavi_cotizador.json (solo en
     este equipo), se usa ese archivo y se ofrece subirlo.
   · Cuentas: usuarios/{uid} (rol admin | compartido | normal, taller, activo, vigencia)
   · Proyectos: talleres/{taller}/proyectos/{id}; el admin y los compartidos usan el taller "scavi"
   ===================================================================== */
import { initializeApp, deleteApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut, sendPasswordResetEmail, setPersistence, browserLocalPersistence, createUserWithEmailAndPassword, inMemoryPersistence }
  from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, deleteDoc, collection, getDocs, serverTimestamp, runTransaction, Timestamp }
  from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyCvXylz-Dcmx9uFSuCqZpOyRgbBChG2gKc",
  authDomain: "cotizador-scavi.firebaseapp.com",
  projectId: "cotizador-scavi",
  storageBucket: "cotizador-scavi.firebasestorage.app",
  messagingSenderId: "38156007782",
  appId: "1:38156007782:web:023154566c033a1cebb0a7"
};
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
auth.languageCode = "es";
const db = getFirestore(app);
const $ = id => document.getElementById(id);

/* ---------- Pantalla de acceso ---------- */
const vista = v => { $("cargando").hidden = v!=="cargando"; $("login").hidden = v!=="login"; $("app").hidden = v!=="app"; };
const errorTxt = e => ({
  "auth/invalid-credential":"Correo o contraseña incorrectos.", "auth/wrong-password":"Correo o contraseña incorrectos.", "auth/user-not-found":"Correo o contraseña incorrectos.",
  "auth/invalid-email":"El correo no es válido.", "auth/too-many-requests":"Demasiados intentos. Espere unos minutos e intente de nuevo.",
  "auth/network-request-failed":"Sin conexión a internet. Revise su red."
}[e && e.code] || ("No se pudo iniciar sesión: " + (e && e.message || e)));
$("login-form").addEventListener("submit", async ev=>{
  ev.preventDefault();
  const b=$("login-btn"); b.disabled=true; b.textContent="Entrando…"; $("login-err").textContent="";
  try{ await setPersistence(auth, browserLocalPersistence); await signInWithEmailAndPassword(auth, $("login-email").value.trim(), $("login-pass").value); }
  catch(e){ $("login-err").textContent=errorTxt(e); }
  finally{ b.disabled=false; b.textContent="Entrar"; }
});
$("login-olvido").addEventListener("click", async ()=>{
  const email=$("login-email").value.trim();
  if(!email){ $("login-err").textContent="Escriba su correo y vuelva a pulsar «Olvidé mi contraseña»."; return; }
  try{ await sendPasswordResetEmail(auth, email); $("login-err").textContent="Le enviamos un correo para restablecer la contraseña."; }
  catch(e){ $("login-err").textContent=errorTxt(e); }
});

/* ---------- Carga de datos y de la app ---------- */
const json = u => fetch(u, {cache:"no-store"}).then(r=>{ if(!r.ok) throw new Error(u+" ("+r.status+")"); return r.json(); });
const cargarScript = src => new Promise((ok,mal)=>{ const s=document.createElement("script"); s.src=src+"?v="+Date.now(); s.onload=ok; s.onerror=()=>mal(new Error(src)); document.body.appendChild(s); });
let iniciada=false;

async function catalogoSCAVi(){
  try{
    const d = await getDoc(doc(db, "catalogo", "scavi"));
    if(d.exists() && d.data().json) return {sc: JSON.parse(d.data().json), origen:"nube", subido: d.data().subido};
  }catch(e){ console.warn("Catálogo en la nube no disponible:", e.message); }
  try{ return {sc: await json("data/scavi_cotizador.json"), origen:"local"}; }catch(e){ return null; }
}

/* Catálogo editable (perfiles, herrajes, vidrios): un documento por categoría en catalogo/{tipo},
   campo json (lista) + rev (contador para no pisar cambios hechos en otro equipo). */
const TIPOS_CAT = ["perfiles","herrajes","vidrios"];
const ADMIN_UID = "Kv5rqr9gczRKPLcq4jMQwekbHZA3";
async function catalogoEditable(sc){
  const cat = {rev:{}, origen:"nube"};
  try{
    const ds = await Promise.all(TIPOS_CAT.map(t=>getDoc(doc(db,"catalogo",t))));
    if(ds.every(d=>d.exists() && d.data().json)){ TIPOS_CAT.forEach((t,i)=>{ cat[t]=JSON.parse(ds[i].data().json); cat.rev[t]=ds[i].data().rev||0; }); return cat; }
  }catch(e){ console.warn("Catálogo editable no disponible:", e.message); }
  // Aún no está en la nube: archivo inicial de este equipo o, si no existe, el catálogo SCAVi exportado
  try{ const d = await json("data/catalogo_inicial.local.json"); TIPOS_CAT.forEach(t=>{ cat[t]=d[t]; cat.rev[t]=0; }); cat.origen="local"; return cat; }catch(e){}
  cat.origen="scavi"; TIPOS_CAT.forEach(t=>cat.rev[t]=0);
  cat.perfiles = sc.perfiles.map(([clave,acabado,nombre,pml,prov,tramo],i)=>({id:"p"+(i+1), clave, acabado, nombre, prov, tramo:tramo||6.1, precio:Math.round(pml*(tramo||6.1)*100)/100, est:"ok", f:sc.exportado||"", hist:[]}));
  cat.herrajes = sc.herrajes.map(h=>({id:h.id, clave:h.clave, d:h.d, prov:"", pu:h.pu, ml:h.ml, m2:h.m2, est:"ok", f:sc.exportado||"", hist:[]}));
  cat.vidrios = sc.vidrios.map(v=>({id:v.id, d:v.d, tipo:v.tipo, prov:"", ancho:0, alto:0, lamina:0, m2:v.m2, est:"ok", f:sc.exportado||"", hist:[]}));
  return cat;
}

/* Recetas en la nube (fuente única): catalogo/recetas_cuprum, recetas_scavi, descuentos_vidrio, mosquiteros,
   equivalencias e historial de cambios. Si un documento aún no existe se usa el archivo del repositorio. */
const DOCS_REC = ["recetas_cuprum","recetas_scavi","descuentos_vidrio","mosquiteros","equivalencias","recetas_historial","alias_facturas"];
async function recetasNube(){
  const out = {rev:{}};
  try{
    const ds = await Promise.all(DOCS_REC.map(t=>getDoc(doc(db,"catalogo",t))));
    DOCS_REC.forEach((t,i)=>{ if(ds[i].exists() && ds[i].data().json){ out[t]=JSON.parse(ds[i].data().json); out.rev[t]=ds[i].data().rev||0; } });
  }catch(e){ console.warn("Recetas en la nube no disponibles:", e.message); }
  return out;
}

/* ---------- Cuenta del usuario: rol, taller, vigencia ---------- */
const fechaMX = d => d.toLocaleDateString("es-MX",{day:"numeric",month:"long",year:"numeric"});
function bloquear(titulo, texto){
  $("cargando").innerHTML = `<div class="login-box"><div class="login-brand">SCAVi · Cotizador</div><h1>${titulo}</h1><p>${texto}</p><button class="btn" type="button" id="salir-x">Cerrar sesión</button></div>`;
  $("salir-x").onclick=()=>signOut(auth);
}
async function perfilDe(user){
  const ref = doc(db,"usuarios",user.uid), esA = user.uid===ADMIN_UID;
  let d = null;
  try{ const s = await getDoc(ref); d = s.exists() ? s.data() : null; }catch(e){ if(!esA) throw e; }
  if(esA){
    if(!d){ d = {email:user.email, nombre:"Alejandro Solis", rol:"admin", taller:"scavi", activo:true, creado:serverTimestamp()}; try{ await setDoc(ref, d); }catch(e){ console.warn(e.message); } }
    return {...d, rol:"admin", taller:d.tallerInicio||"scavi", activo:true, vigencia:null}; // abre en su taller de trabajo (p. ej. IDACSA)
  }
  return d;
}
/* Primera vez del admin con talleres: crea el taller SCAVi y copia ahí sus proyectos anteriores */
async function prepararTallerSCAVi(user){
  const tRef = doc(db,"talleres","scavi"), t = await getDoc(tRef);
  if(t.exists() && t.data().migrado) return t.data();
  const viejos = (await getDocs(collection(db,"usuarios",user.uid,"proyectos"))).docs.map(d=>d.data());
  const folios = {};
  for(const p of viejos){
    const m = String(p.folio||"").match(/^CL-(\d{4})-(\d+)$/); if(m) folios[m[1]] = Math.max(folios[m[1]]||0, +m[2]);
    const r = doc(db,"talleres","scavi","proyectos",String(p.id));
    if(!(await getDoc(r)).exists()) await setDoc(r, {...p, rev:1, creadoPor:p.creadoPor||user.email, modPor:p.modPor||user.email});
  }
  const base = t.exists() ? t.data() : {nombre:"SCAVi", firmante:"Alejandro Solis", cargo:"Analista de Costos · SCAVi", telefono:"81 1178 5641",
    direccion:"Calle Privada Rosendo Ocaña No. 6A, Col. San Jerónimo, Nuevo León", correo:"", usarLogo:false, logo:"", creado:serverTimestamp()};
  const datos = {...base, folios:{...folios, ...(base.folios||{})}, migrado:true, migrados:viejos.length};
  await setDoc(tRef, datos);
  return datos;
}

async function iniciar(user){
  vista("cargando");
  const perfil = await perfilDe(user);
  if(!perfil){ bloquear("Cuenta sin acceso", `La cuenta ${user.email} no está dada de alta en el cotizador. Pida acceso a SCAVi.`); return; }
  const vence = perfil.vigencia && perfil.vigencia.toDate ? perfil.vigencia.toDate() : null;
  if(perfil.rol!=="admin" && !perfil.activo){ bloquear("Cuenta desactivada", "Su cuenta del cotizador está desactivada. Comuníquese con SCAVi para reactivarla."); return; }
  if(perfil.rol!=="admin" && (!vence || vence < new Date())){ bloquear("Suscripción vencida", `Su suscripción ${vence?"venció el "+fechaMX(vence):"no tiene vigencia"}. Comuníquese con SCAVi para renovarla.`); return; }
  setDoc(doc(db,"usuarios",user.uid), {ultimoAcceso:serverTimestamp()}, {merge:true}).catch(e=>console.warn("Último acceso:", e.message));
  let T = perfil.taller; // el admin puede cambiarlo para cotizar en nombre de otro taller
  let taller = null;
  try{
    if(perfil.rol==="admin"){ const sc = await prepararTallerSCAVi(user); taller = sc;
      if(T!=="scavi"){ const s = await getDoc(doc(db,"talleres",T)); if(s.exists()) taller = s.data(); else T = "scavi"; } }
    else taller = (await getDoc(doc(db,"talleres",T))).data() || null;
  }
  catch(e){ console.warn("Taller:", e.message); }
  window.PERFIL = {...perfil, uid:user.uid, email:user.email, admin:perfil.rol==="admin", vence, taller:T, datosTaller:taller||{nombre:T}};

  const [rec, eq, cat, dv, mq] = await Promise.all([json("data/recetas_cuprum.json"), json("data/equivalencias_herrajes.json"), catalogoSCAVi(), json("data/descuentos_vidrio.json").catch(()=>({recetas:{}})), json("data/mosquiteros.json").catch(()=>({hojasPorConfig:{}, kits:{}}))]);
  if(!cat){ $("cargando").innerHTML = `<div class="login-box"><h1>Falta el catálogo</h1><p>No se encontró el catálogo de recetas y precios en la nube. Abra la app una vez desde el equipo donde está el archivo del catálogo y súbalo desde el panel de Proyectos.</p><button class="btn" type="button" id="salir-x">Cerrar sesión</button></div>`;
    $("salir-x").onclick=()=>signOut(auth); return; }
  const rn = await recetasNube();
  const recBase = rn.recetas_cuprum || rec, eqB = rn.equivalencias || eq, dvB = rn.descuentos_vidrio || dv, mqB = rn.mosquiteros || mq;
  if(rn.recetas_scavi) cat.sc.recetas = rn.recetas_scavi;
  const recFinal = JSON.parse(JSON.stringify(recBase));
  recFinal.equivHerrajes = eqB.eq; recFinal.descVidrio = dvB.recetas || {}; recFinal.mosquiteros = mqB;
  const ce = await catalogoEditable(cat.sc);
  Object.assign(ce.rev, rn.rev);
  window.__DATOS = {rec:recFinal, sc:cat.sc, origenCatalogo:cat.origen, cat:ce,
    recetasOrigen: DOCS_REC.slice(0,5).every(t=>rn[t]) ? "nube" : "archivos",
    fuentes:{recetas_cuprum:recBase, equivalencias:eqB, descuentos_vidrio:dvB, mosquiteros:mqB}, historial: rn.recetas_historial || [], alias: rn.alias_facturas || {}};
  // API de la nube para proyectos.js
  window.NUBE = {
    email: user.email, uid: user.uid, admin: perfil.rol==="admin",
    // Guarda una categoría completa del catálogo; falla si alguien la cambió desde que se cargó
    guardarCat: async (tipo, lista)=>{ // también sirve para los documentos de recetas
      const ref = doc(db,"catalogo",tipo), esperada = window.__DATOS.cat.rev[tipo]||0;
      const rev = await runTransaction(db, async tx=>{
        const d = await tx.get(ref), actual = d.exists() ? (d.data().rev||0) : 0;
        if(d.exists() && actual!==esperada) throw new Error("el catálogo de "+tipo+" cambió en otro equipo; recargue la página");
        tx.set(ref, {json:JSON.stringify(lista), rev:actual+1, actualizado:serverTimestamp(), por:user.email});
        return actual+1;
      });
      window.__DATOS.cat.rev[tipo] = rev; return rev;
    },
    // Documentos sueltos sin control de versión (respaldos de actualizaciones masivas)
    leerDoc: async nombre=>{ const d = await getDoc(doc(db,"catalogo",nombre)); return d.exists() ? d.data() : null; },
    escribirDoc: async (nombre, datos)=>{ await setDoc(doc(db,"catalogo",nombre), {...datos, actualizado:serverTimestamp(), por:user.email}); },
    // Historial de actualizaciones de precios (solo admin): precios_historial/{id} y sus comprobantes
    // (fotos comprimidas o PDF partido en pedazos de < 1 MB: comprobantes/{idComprobante}_{n})
    histGuardar: async (id, datos)=>{ await setDoc(doc(db,"precios_historial",String(id)), datos, {merge:true}); },
    histListar: async ()=> (await getDocs(collection(db,"precios_historial"))).docs.map(d=>d.data()),
    compGuardar: async (id, datos)=>{ await setDoc(doc(db,"comprobantes",String(id)), datos); },
    compLeer: async id=>{ const d = await getDoc(doc(db,"comprobantes",String(id))); return d.exists() ? d.data() : null; },
    compBorrar: async id=>{ await deleteDoc(doc(db,"comprobantes",String(id))); },
    salir: ()=>signOut(auth),
    get taller(){ return T; },
    // Solo admin: trabajar los proyectos de otro taller con sus datos para las impresiones
    cambiarTaller: async id=>{
      const s = await getDoc(doc(db,"talleres",id));
      T = id; window.PERFIL.taller = id; window.PERFIL.datosTaller = s.exists() ? s.data() : {nombre:id};
      return window.PERFIL.datosTaller;
    },
    listar: async ()=> (await getDocs(collection(db,"talleres",T,"proyectos"))).docs.map(d=>d.data()),
    // Guarda con control de versión: si otro usuario lo cambió desde que se abrió, avisa (error "conflicto")
    guardar: async (p, forzar)=>{
      const ref = doc(db,"talleres",T,"proyectos",String(p.id));
      return runTransaction(db, async tx=>{
        const s = await tx.get(ref), rv = s.exists() ? (s.data().rev||0) : 0;
        if(s.exists() && !forzar && rv!==(p.rev||0)){ const e = new Error("conflicto"); e.code="conflicto"; e.otro=s.data(); throw e; }
        const nuevo = {...JSON.parse(JSON.stringify(p)), rev:rv+1, modPor:user.email, modNombre:perfil.nombre||user.email};
        if(!s.exists()) nuevo.creadoPor = user.email;
        tx.set(ref, nuevo); return nuevo;
      });
    },
    datosTaller: async id=>{ const s = await getDoc(doc(db,"talleres",id)); return s.exists() ? s.data() : null; },
    leer: async id=>{ const s = await getDoc(doc(db,"talleres",T,"proyectos",String(id))); return s.exists() ? s.data() : null; },
    borrar: async id=>{ await deleteDoc(doc(db,"talleres",T,"proyectos",String(id))); return true; },
    // Folio consecutivo compartido por el taller (CL-AAAA-NNNN)
    folio: async (y, minimo)=> runTransaction(db, async tx=>{
      const ref = doc(db,"talleres",T), s = await tx.get(ref), f = (s.exists() && s.data().folios) || {};
      const n = Math.max(f[y]||0, minimo||0) + 1;
      tx.set(ref, {folios:{...f, [y]:n}}, {merge:true}); return n;
    }),
    // ----- Administración (solo admin; las reglas lo hacen cumplir) -----
    usuarios: async ()=> (await getDocs(collection(db,"usuarios"))).docs.map(d=>({uid:d.id, ...d.data()})),
    guardarUsuario: async (uid, datos)=>{ await setDoc(doc(db,"usuarios",uid), datos, {merge:true}); },
    talleres: async ()=> (await getDocs(collection(db,"talleres"))).docs.map(d=>({id:d.id, ...d.data()})),
    guardarTaller: async (id, datos)=>{ await setDoc(doc(db,"talleres",id), datos, {merge:true}); },
    fecha: d => Timestamp.fromDate(d),
    restablecer: async email=>{ await sendPasswordResetEmail(auth, email); },
    // Crea la cuenta con una contraseña aleatoria que nadie conoce; luego se le envía al usuario el correo para poner la suya
    crearCuenta: async (email, clave)=>{
      const sec = initializeApp(firebaseConfig, "alta-"+Date.now()), a2 = getAuth(sec);
      try{
        await setPersistence(a2, inMemoryPersistence);
        let pw = clave;
        if(!pw){ const r = new Uint8Array(18); crypto.getRandomValues(r); pw = btoa(String.fromCharCode(...r))+"aA1!"; }
        const cred = await createUserWithEmailAndPassword(a2, email, pw);
        await signOut(a2); return cred.user.uid;
      } finally { await deleteApp(sec); }
    },

    subirCatalogo: async ()=>{ const sc=window.__DATOS.sc; await setDoc(doc(db,"catalogo","scavi"), {json:JSON.stringify(sc), exportado:sc.exportado||"", subido:serverTimestamp(), por:user.email}); window.__DATOS.origenCatalogo="nube"; }
  };
  vista("app");
  await cargarScript("js/imagenes.js"); await cargarScript("js/cotizador.js"); await cargarScript("js/proyectos.js"); await cargarScript("js/imprimir.js"); await cargarScript("js/catalogos.js"); await cargarScript("js/recetas.js"); await cargarScript("js/facturas.js"); await cargarScript("js/tutorial.js"); await cargarScript("js/vigencia.js");
  if(perfil.rol==="admin") await cargarScript("js/usuarios.js");
}

onAuthStateChanged(auth, async user=>{
  if(!user){ if(iniciada){ location.reload(); return; } vista("login"); setTimeout(()=>$("login-email").focus(), 50); return; }
  if(iniciada) return;
  iniciada = true;
  try{ await iniciar(user); }
  catch(e){ console.error(e); $("cargando").hidden=false; $("cargando").innerHTML=`<div class="login-box"><h1>No se pudo abrir el cotizador</h1><p>${String(e.message||e).replace(/</g,"&lt;")}</p></div>`; }
});
