/* =====================================================================
   Arranque: Firebase (proyecto cotizador-scavi), inicio de sesión y datos.
   · Recetas Cuprum: archivo público data/recetas_cuprum.json
   · Recetas y precios SCAVi: Firestore catalogo/scavi (solo con sesión).
     Si aún no está en la nube y existe data/scavi_cotizador.json (solo en
     este equipo), se usa ese archivo y se ofrece subirlo.
   · Proyectos: Firestore usuarios/{uid}/proyectos/{id}
   ===================================================================== */
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut, sendPasswordResetEmail, setPersistence, browserLocalPersistence }
  from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, deleteDoc, collection, getDocs, serverTimestamp, runTransaction }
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

async function iniciar(user){
  vista("cargando");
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
    email: user.email, uid: user.uid, admin: user.uid===ADMIN_UID,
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
    salir: ()=>signOut(auth),
    listar: async ()=> (await getDocs(collection(db,"usuarios",user.uid,"proyectos"))).docs.map(d=>d.data()),
    guardar: async p=>{ await setDoc(doc(db,"usuarios",user.uid,"proyectos",String(p.id)), JSON.parse(JSON.stringify(p))); return true; },
    borrar: async id=>{ await deleteDoc(doc(db,"usuarios",user.uid,"proyectos",String(id))); return true; },
    subirCatalogo: async ()=>{ const sc=window.__DATOS.sc; await setDoc(doc(db,"catalogo","scavi"), {json:JSON.stringify(sc), exportado:sc.exportado||"", subido:serverTimestamp(), por:user.email}); window.__DATOS.origenCatalogo="nube"; }
  };
  vista("app");
  await cargarScript("js/cotizador.js"); await cargarScript("js/proyectos.js"); await cargarScript("js/imprimir.js"); await cargarScript("js/catalogos.js"); await cargarScript("js/recetas.js"); await cargarScript("js/facturas.js");
}

onAuthStateChanged(auth, async user=>{
  if(!user){ if(iniciada){ location.reload(); return; } vista("login"); setTimeout(()=>$("login-email").focus(), 50); return; }
  if(iniciada) return;
  iniciada = true;
  try{ await iniciar(user); }
  catch(e){ console.error(e); $("cargando").hidden=false; $("cargando").innerHTML=`<div class="login-box"><h1>No se pudo abrir el cotizador</h1><p>${String(e.message||e).replace(/</g,"&lt;")}</p></div>`; }
});
