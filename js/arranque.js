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
import { getFirestore, doc, getDoc, setDoc, deleteDoc, collection, getDocs, serverTimestamp }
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

async function iniciar(user){
  vista("cargando");
  const [rec, eq, cat, dv, mq] = await Promise.all([json("data/recetas_cuprum.json"), json("data/equivalencias_herrajes.json"), catalogoSCAVi(), json("data/descuentos_vidrio.json").catch(()=>({recetas:{}})), json("data/mosquiteros.json").catch(()=>({hojasPorConfig:{}, kits:{}}))]);
  if(!cat){ $("cargando").innerHTML = `<div class="login-box"><h1>Falta el catálogo</h1><p>No se encontró el catálogo de recetas y precios en la nube. Abra la app una vez desde el equipo donde está el archivo del catálogo y súbalo desde el panel de Proyectos.</p><button class="btn" type="button" id="salir-x">Cerrar sesión</button></div>`;
    $("salir-x").onclick=()=>signOut(auth); return; }
  rec.equivHerrajes = eq.eq; rec.descVidrio = dv.recetas || {}; rec.mosquiteros = mq;
  window.__DATOS = {rec, sc:cat.sc, origenCatalogo:cat.origen};
  // API de la nube para proyectos.js
  window.NUBE = {
    email: user.email, uid: user.uid,
    salir: ()=>signOut(auth),
    listar: async ()=> (await getDocs(collection(db,"usuarios",user.uid,"proyectos"))).docs.map(d=>d.data()),
    guardar: async p=>{ await setDoc(doc(db,"usuarios",user.uid,"proyectos",String(p.id)), JSON.parse(JSON.stringify(p))); return true; },
    borrar: async id=>{ await deleteDoc(doc(db,"usuarios",user.uid,"proyectos",String(id))); return true; },
    subirCatalogo: async ()=>{ const sc=window.__DATOS.sc; await setDoc(doc(db,"catalogo","scavi"), {json:JSON.stringify(sc), exportado:sc.exportado||"", subido:serverTimestamp(), por:user.email}); window.__DATOS.origenCatalogo="nube"; }
  };
  vista("app");
  await cargarScript("js/cotizador.js"); await cargarScript("js/proyectos.js"); await cargarScript("js/imprimir.js");
}

onAuthStateChanged(auth, async user=>{
  if(!user){ if(iniciada){ location.reload(); return; } vista("login"); setTimeout(()=>$("login-email").focus(), 50); return; }
  if(iniciada) return;
  iniciada = true;
  try{ await iniciar(user); }
  catch(e){ console.error(e); $("cargando").hidden=false; $("cargando").innerHTML=`<div class="login-box"><h1>No se pudo abrir el cotizador</h1><p>${String(e.message||e).replace(/</g,"&lt;")}</p></div>`; }
});
