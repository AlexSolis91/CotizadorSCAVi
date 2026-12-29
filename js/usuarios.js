(function(){
/* =====================================================================
   Panel de Usuarios (solo admin): tipos de cuenta, vigencia de la suscripción,
   activar / desactivar, alta de cuentas y datos de cada taller para las impresiones.
   Las reglas de Firestore hacen cumplir los permisos; aquí solo se administran.
   ===================================================================== */
const N = window.NUBE, UI = window.UI, $ = id => document.getElementById(id), esc = window.COT.esc;
if(!N || !N.admin) return;
const TIPOS = {admin:"Admin", compartido:"Compartido (taller con varios usuarios)", normal:"Normal (taller propio, un usuario)"};
let U = [], T = [], filtro = "", cargando = false;

const aFecha = v => v && v.toDate ? v.toDate() : (v ? new Date(v) : null);
const fCorta = d => d ? d.toLocaleDateString("es-MX",{day:"numeric",month:"short",year:"numeric"}) : "—";
const fHora = d => d ? d.toLocaleString("es-MX",{dateStyle:"medium",timeStyle:"short"}) : "Nunca";
const iso = d => { const z = new Date(d.getTime()-d.getTimezoneOffset()*6e4); return z.toISOString().slice(0,10); };
const finDeDia = s => { const [y,m,d] = s.split("-").map(Number); return new Date(y, m-1, d, 23, 59, 59); };
const sumarMeses = (d, n) => { const r = new Date(d); r.setMonth(r.getMonth()+n); return r; };
const taller = id => T.find(t=>t.id===id) || {id, nombre:id};
const nomT = id => id==="scavi" ? "SCAVi (consultoría)" : (taller(id).nombre || id);
// talleres que pueden tener usuarios compartidos (todos menos SCAVi, que es solo del admin)
const opsTalleres = sel => T.filter(t=>t.id!=="scavi").sort((a,b)=>String(a.nombre||a.id).localeCompare(String(b.nombre||b.id),"es"))
  .map(t=>`<option value="${esc(t.id)}"${t.id===sel?" selected":""}>${esc(t.nombre||t.id)}</option>`).join("");
const miembros = id => U.filter(u=>u.taller===id && u.rol!=="admin").length;
function estado(u){
  if(u.rol==="admin") return {k:"ok", t:"Admin", c:"calc"};
  if(!u.activo) return {k:"off", t:"Desactivada", c:"bad"};
  const v = aFecha(u.vigencia); if(!v) return {k:"venc", t:"Sin vigencia", c:"bad"};
  const dias = VIGENCIA.dias(v); // mismos días que ve el usuario en su aviso
  if(v < new Date()) return {k:"venc", t:"Vencida", c:"bad"};
  if(dias <= 7) return {k:"pronto", t: dias<=0 ? "Vence hoy" : `Vence en ${dias} día${dias===1?"":"s"}`, c:"est"};
  return {k:"ok", t:"Activa", c:"calc"};
}

async function cargar(){
  cargando = true;
  try{ [U, T] = await Promise.all([N.usuarios(), N.talleres()]); }
  catch(e){ UI.toast("No se pudieron leer los usuarios: "+e.message, true); }
  cargando = false;
}
async function pintar(recargar){
  if(recargar || (!U.length && !cargando)){ $("v-usr").innerHTML = `<div class="cat-wrap"><p class="note">Cargando usuarios…</p></div>`; await cargar(); }
  const c = {ok:0, pronto:0, venc:0, off:0}; U.forEach(u=>{ if(u.rol!=="admin") c[estado(u).k]++; });
  const l = U.slice().sort((a,b)=>(a.rol==="admin"?-1:b.rol==="admin"?1:0) || String(a.nombre||a.email).localeCompare(String(b.nombre||b.email),"es"))
    .filter(u=>!filtro || (filtro==="pronto" ? estado(u).k==="pronto" : filtro==="venc" ? estado(u).k==="venc" : filtro==="off" ? estado(u).k==="off" : estado(u).k==="ok"));
  $("v-usr").innerHTML = `<div class="cat-wrap">
    <div class="cat-head"><h2 style="font-size:1.05rem">Usuarios del cotizador</h2>
      <span class="fila-btns"><label class="kv-l" style="grid-auto-flow:column;align-items:center;gap:6px">Al abrir el cotizador<select id="u-inicio">${["scavi"].concat(T.filter(t=>t.id!=="scavi").map(t=>t.id)).map(id=>`<option value="${esc(id)}"${id===(U.find(u=>u.rol==="admin")||{}).tallerInicio||(id==="scavi"&&!(U.find(u=>u.rol==="admin")||{}).tallerInicio)?" selected":""}>${esc(nomT(id))}</option>`).join("")}</select></label>
      <button class="btn pri" type="button" data-u="nuevo">+ Nuevo usuario</button></span></div>
    <div class="cat-resumen">
      <button type="button" class="res ok${filtro==="ok"?" on":""}" data-f="ok"><b>${c.ok}</b> activas</button>
      <button type="button" class="res est${filtro==="pronto"?" on":""}" data-f="pronto"><b>${c.pronto}</b> por vencer (7 días)</button>
      <button type="button" class="res bad${filtro==="venc"?" on":""}" data-f="venc"><b>${c.venc}</b> vencidas</button>
      <button type="button" class="res${filtro==="off"?" on":""}" data-f="off"><b>${c.off}</b> desactivadas</button>
    </div>
    <div class="cat-tabla"><table><thead><tr><th>Usuario</th><th>Tipo</th><th>Taller</th><th>Estado</th><th>Vigencia</th><th>Último acceso</th></tr></thead><tbody>
    ${l.map(u=>{ const e=estado(u); return `<tr class="crow" data-uid="${esc(u.uid)}"><td><b>${esc(u.nombre||"")}</b><div class="note">${esc(u.email||"")}</div></td>
      <td>${esc(TIPOS[u.rol]||u.rol)}</td><td>${esc(u.rol==="admin"?"Todos":nomT(u.taller))}</td><td><span class="tg ${e.c}">${esc(e.t)}</span></td>
      <td>${u.rol==="admin"?"—":fCorta(aFecha(u.vigencia))}</td><td>${fHora(aFecha(u.ultimoAcceso))}</td></tr>`; }).join("") || `<tr><td colspan="6" class="empty">Sin usuarios con este filtro.</td></tr>`}
    </tbody></table></div>
    <p class="note">Una cuenta desactivada o vencida no puede entrar ni ver nada. Los compartidos ven y editan los proyectos de su taller junto con los demás usuarios de ese taller (y con usted); los normales solo los de su propio taller. SCAVi es solo suyo.</p>
    <div class="cat-head" style="margin-top:6px"><h2 style="font-size:1.05rem">Talleres</h2><button class="btn" type="button" data-u="nuevo-taller">+ Nuevo taller</button></div>
    <div class="cat-tabla" style="flex:none"><table><thead><tr><th>Taller</th><th>Usuarios</th><th>Marca en impresiones</th><th>Logo</th></tr></thead><tbody>
    ${["scavi"].concat(T.filter(t=>t.id!=="scavi").sort((a,b)=>String(a.nombre||a.id).localeCompare(String(b.nombre||b.id),"es")).map(t=>t.id)).map(id=>{ const t=taller(id);
      return `<tr class="crow" data-taller="${esc(id)}"><td><b>${esc(nomT(id))}</b></td><td>${id==="scavi"?"Solo usted":miembros(id)||"Ninguno (cliente)"}</td><td>${id==="scavi"?"SCAVi":t.marcaSCAVi===false?"Solo datos del taller":"Datos del taller + SCAVi"}</td><td>${t.usarLogo&&t.logo?"Sí":"—"}</td></tr>`; }).join("")}
    </tbody></table></div>
  </div>`;
  const si = $("u-inicio"); if(si) si.onchange = async ()=>{ const a = U.find(u=>u.rol==="admin"); try{ await N.guardarUsuario(a.uid, {tallerInicio:si.value}); a.tallerInicio = si.value; UI.toast("Al abrir el cotizador entrará en "+nomT(si.value)); }catch(e){ UI.toast("No se guardó: "+e.message, true); } };
}

$("v-usr").addEventListener("click", e=>{
  const f = e.target.closest("[data-f]"); if(f){ filtro = filtro===f.dataset.f ? "" : f.dataset.f; pintar(); return; }
  const b = e.target.closest("[data-u]");
  if(b && b.dataset.u==="nuevo"){ alta(); return; }
  if(b && b.dataset.u==="taller"){ editarTaller(b.dataset.id); return; }
  if(b && b.dataset.u==="nuevo-taller"){ editarTaller(null); return; }
  const tt = e.target.closest("tr[data-taller]"); if(tt){ editarTaller(tt.dataset.taller); return; }
  const tr = e.target.closest("tr[data-uid]"); if(tr){ const u = U.find(x=>x.uid===tr.dataset.uid); if(u) editar(u); }
});

/* ---------- Alta de cuenta ---------- */
function alta(){
  const b = UI.modal(`<div class="mb-head"><h2>Nuevo usuario</h2><button class="btn" type="button" id="ua-cerrar">Cerrar</button></div>
    <div class="kv">
      <label class="full">Correo<input id="ua-email" type="email" maxlength="90" autocomplete="off" required></label>
      <label class="full">Nombre<input id="ua-nombre" maxlength="80" placeholder="Nombre de la persona"></label>
      <label>Tipo<select id="ua-rol"><option value="compartido">${TIPOS.compartido}</option><option value="normal" selected>${TIPOS.normal}</option></select></label>
      <label>Vigencia hasta<input id="ua-vig" type="date" value="${iso(sumarMeses(new Date(),1))}"></label>
      <label class="full" id="ua-tl">Nombre del taller<input id="ua-taller" maxlength="80" placeholder="Ej. Aluminios García"></label>
      <label class="full" id="ua-ts">Taller<select id="ua-tsel">${opsTalleres(T.find(t=>/idacsa/i.test(t.nombre||""))?.id)}</select></label>
    </div>
    <p class="note">Se crea la cuenta y le llega al usuario un correo para que <b>él mismo ponga su contraseña</b>. Nadie más la conoce.</p>
    <div class="fila-btns"><button class="btn pri" type="button" id="ua-ok">Dar de alta</button></div>`);
  const q = id => b.querySelector("#"+id);
  const tl = ()=>{ q("ua-tl").hidden = q("ua-rol").value!=="normal"; q("ua-ts").hidden = q("ua-rol").value!=="compartido"; }; tl(); q("ua-rol").onchange = tl;
  q("ua-cerrar").onclick = UI.cerrarModal;
  q("ua-ok").onclick = async ()=>{
    const email = q("ua-email").value.trim().toLowerCase(), nombre = q("ua-nombre").value.trim(), rol = q("ua-rol").value, vig = q("ua-vig").value, tn = q("ua-taller").value.trim();
    if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)){ UI.toast("Escriba un correo válido", true); return; }
    if(!vig){ UI.toast("Indique la vigencia", true); return; }
    if(rol==="normal" && !tn){ UI.toast("Escriba el nombre del taller", true); return; }
    if(rol==="compartido" && !q("ua-tsel").value){ UI.toast("Primero cree el taller con «+ Nuevo taller»", true); return; }
    if(U.some(u=>String(u.email).toLowerCase()===email)){ UI.toast("Ya existe un usuario con ese correo", true); return; }
    const btn = q("ua-ok"); btn.disabled = true; btn.textContent = "Creando…";
    try{
      const uid = await N.crearCuenta(email);
      const t = rol==="normal" ? "t-"+uid : q("ua-tsel").value;
      if(rol==="normal") await N.guardarTaller(t, {nombre:tn, firmante:nombre, cargo:"", telefono:"", direccion:"", correo:email, usarLogo:false, logo:"", folios:{}, creado:new Date().toISOString()});
      await N.guardarUsuario(uid, {email, nombre, rol, taller:t, activo:true, vigencia:N.fecha(finDeDia(vig)), creado:new Date().toISOString(), creadoPor:N.email});
      let aviso = "";
      try{ await N.restablecer(email); }catch(e){ aviso = " (no se pudo enviar el correo: "+e.message+")"; }
      UI.toast("Usuario creado"+(aviso||"; se le envió el correo para poner su contraseña"), !!aviso);
      UI.cerrarModal(); await pintar(true);
    }catch(e){
      btn.disabled = false; btn.textContent = "Dar de alta";
      UI.toast(e.code==="auth/email-already-in-use" ? "Ese correo ya tiene cuenta en Firebase pero no aparece aquí; pídame que la revise." : "No se pudo crear: "+e.message, true);
    }
  };
}

/* ---------- Editar cuenta ---------- */
function editar(u){
  const e = estado(u), adm = u.rol==="admin", v = aFecha(u.vigencia);
  const b = UI.modal(`<div class="mb-head"><h2>${esc(u.nombre||u.email)}</h2><span class="tg ${e.c}">${esc(e.t)}</span><button class="btn" type="button" id="ue-cerrar">Cerrar</button></div>
    <p class="note">${esc(u.email)} · último acceso: ${fHora(aFecha(u.ultimoAcceso))}</p>
    <fieldset class="kv" ${adm?"disabled":""}>
      <label class="full">Nombre<input id="ue-nombre" value="${esc(u.nombre||"")}" maxlength="80"></label>
      <label>Tipo<select id="ue-rol">${adm?`<option>Admin</option>`:`<option value="compartido"${u.rol==="compartido"?" selected":""}>${TIPOS.compartido}</option><option value="normal"${u.rol==="normal"?" selected":""}>${TIPOS.normal}</option>`}</select></label>
      <label>Cuenta<select id="ue-act"><option value="1"${u.activo?" selected":""}>Activa</option><option value="0"${u.activo?"":" selected"}>Desactivada</option></select></label>
      <label>Vigencia hasta<input id="ue-vig" type="date" value="${v?iso(v):""}"></label>
      ${adm?"":`<label class="full" id="ue-ts">Taller<select id="ue-tsel">${opsTalleres(u.rol==="compartido"?u.taller:"")}</select></label>`}
      <div class="full fila-btns" style="align-self:end"><button class="btn mini" type="button" data-m="1">+1 mes</button><button class="btn mini" type="button" data-m="3">+3 meses</button><button class="btn mini" type="button" data-m="6">+6 meses</button><button class="btn mini" type="button" data-m="12">+1 año</button></div>
    </fieldset>
    ${adm?`<p class="note">La cuenta de administrador no vence ni se puede desactivar.</p>`:`<p class="note">Los botones suman a partir de la vigencia actual o de hoy si ya venció. Si cambia el tipo o el taller, el usuario deja de ver los proyectos del taller anterior y ve los del nuevo; no se borra nada.</p>`}
    <div class="fila-btns">${adm?"":`<button class="btn pri" type="button" id="ue-ok">Guardar</button>`}
      <button class="btn" type="button" id="ue-taller">Datos del taller · ${esc(taller(u.taller).nombre||u.taller||"")}</button>
      ${adm?"":`<button class="btn" type="button" id="ue-reset">Enviar correo para cambiar contraseña</button>`}</div>`);
  const q = id => b.querySelector("#"+id);
  q("ue-cerrar").onclick = UI.cerrarModal;
  q("ue-taller").onclick = ()=>editarTaller(u.taller, u);
  if(adm) return;
  const ts = ()=>{ q("ue-ts").hidden = q("ue-rol").value!=="compartido"; }; ts(); q("ue-rol").onchange = ts;
  b.querySelectorAll("[data-m]").forEach(x=>x.onclick=()=>{
    const cur = q("ue-vig").value ? finDeDia(q("ue-vig").value) : new Date(), desde = cur < new Date() ? new Date() : cur;
    q("ue-vig").value = iso(sumarMeses(desde, +x.dataset.m));
  });
  q("ue-reset").onclick = async ()=>{ try{ await N.restablecer(u.email); UI.toast("Correo enviado a "+u.email); }catch(err){ UI.toast("No se pudo enviar: "+err.message, true); } };
  q("ue-ok").onclick = async ()=>{
    const rol = q("ue-rol").value, vig = q("ue-vig").value;
    if(!vig){ UI.toast("Indique la vigencia", true); return; }
    const datos = {nombre:q("ue-nombre").value.trim(), rol, activo:q("ue-act").value==="1", vigencia:N.fecha(finDeDia(vig))};
    try{
      const nuevoT = rol==="compartido" ? q("ue-tsel").value : (u.rol==="normal" ? u.taller : "t-"+u.uid);
      if(rol==="compartido" && !nuevoT){ UI.toast("Primero cree el taller con «+ Nuevo taller»", true); return; }
      if(rol!==u.rol || nuevoT!==u.taller){
        datos.taller = nuevoT;
        if(rol==="normal" && !T.some(t=>t.id===datos.taller)) await N.guardarTaller(datos.taller, {nombre:datos.nombre||u.email, firmante:datos.nombre||"", cargo:"", telefono:"", direccion:"", correo:u.email, usarLogo:false, logo:"", folios:{}, creado:new Date().toISOString()});
        if(!(await UI.confirmar(`${datos.nombre||u.email} pasará a ${TIPOS[rol]} · ${nomT(nuevoT)}. Verá y editará los proyectos de ese taller.`, "Sí, cambiar"))){ editar(u); return; }
      }
      await N.guardarUsuario(u.uid, datos);
      UI.toast("Usuario actualizado"); UI.cerrarModal(); await pintar(true);
    }catch(err){ UI.toast("No se guardó: "+err.message, true); }
  };
}

/* ---------- Datos del taller (impresiones) ---------- */
function reducirLogo(file){
  return new Promise((ok, mal)=>{
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = ()=>{ const k = Math.min(1, 480/img.width, 240/img.height), c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.width*k)); c.height = Math.max(1, Math.round(img.height*k));
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      let d = c.toDataURL("image/png"); if(d.length > 300000) d = c.toDataURL("image/jpeg", 0.85); ok(d); };
    img.onerror = ()=>{ URL.revokeObjectURL(url); mal(new Error("no es una imagen válida")); };
    img.src = url;
  });
}
function editarTaller(id, volver){
  const nuevo = !id; if(nuevo) id = "tl-"+Date.now().toString(36);
  const t = nuevo ? {id, nombre:"", marcaSCAVi:false} : taller(id), esS = id==="scavi"; let logo = t.logo || "", logoRatio = t.logoRatio || 0;
  const b = UI.modal(`<div class="mb-head"><h2>${nuevo?"Nuevo taller":"Taller · "+esc(nomT(id))}</h2><button class="btn" type="button" id="ut-cerrar">Cerrar</button></div>
    <p class="note">${esS?"Datos de su consultoría SCAVi: aparecen en la firma de las cotizaciones que usted imprime desde SCAVi.":"Estos datos aparecen en las cotizaciones e impresiones de este taller."}</p>
    <div class="kv">
      <label class="full">Nombre del taller<input id="ut-nombre" value="${esc(t.nombre||"")}" maxlength="80"></label>
      <label>Nombre de quien firma<input id="ut-firm" value="${esc(t.firmante||"")}" maxlength="60"></label>
      <label>Cargo<input id="ut-cargo" value="${esc(t.cargo||"")}" maxlength="60"></label>
      <label>Teléfono / WhatsApp<input id="ut-tel" value="${esc(t.telefono||"")}" maxlength="40"></label>
      <label>Correo<input id="ut-correo" value="${esc(t.correo||"")}" maxlength="80"></label>
      <label class="full">Dirección<input id="ut-dir" value="${esc(t.direccion||"")}" maxlength="140"></label>
      <label class="full">Términos y condiciones (cotización con utilidad)<textarea id="ut-cond" rows="7" maxlength="4000" placeholder="Si lo deja vacío, se usa la leyenda estándar de precios.">${esc(t.condiciones||"")}</textarea></label>
    </div>
    ${esS?"":`<div class="cat-sub"><b>Logo del taller</b>
      <div class="logo-prev" id="ut-prev">${logo?`<img src="${logo}" alt="Logo">`:`<span class="note">Sin logo cargado</span>`}</div>
      <div class="fila-btns"><button class="btn mini" type="button" id="ut-subir">Cargar logo…</button><button class="btn mini" type="button" id="ut-quitar"${logo?"":" disabled"}>Quitar logo</button></div>
      <label class="check"><input type="checkbox" id="ut-marca"${t.marcaSCAVi!==false?" checked":""}> Mostrar la marca SCAVi en sus impresiones (apáguela para talleres como IDACSA: salen solo con sus datos)</label>
      <label class="check"><input type="checkbox" id="ut-usar"${t.usarLogo?" checked":""}> Usar el logo del taller en sus impresiones (el de SCAVi pasa a «Cotización elaborada con SCAVi»)</label>
      <label class="kv-l">Fondo del logo en la impresión<select id="ut-fondo"><option value="blanco"${t.logoFondo!=="ninguno"?" selected":""}>Recuadro blanco (logos oscuros o con fondo blanco)</option><option value="ninguno"${t.logoFondo==="ninguno"?" selected":""}>Sin recuadro, sobre el encabezado azul (logos claros o con fondo transparente)</option></select></label>
      <input type="file" id="ut-file" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden></div>`}
    <div class="fila-btns"><button class="btn pri" type="button" id="ut-ok">Guardar</button></div>`);
  const q = x => b.querySelector("#"+x);
  q("ut-cerrar").onclick = ()=> volver ? editar(volver) : UI.cerrarModal();
  if(!esS){
    const fondoPrev = ()=>{ q("ut-prev").style.background = q("ut-fondo").value==="ninguno" ? "#0f2a3d" : "#fff"; };
    q("ut-fondo").onchange = fondoPrev; setTimeout(fondoPrev);
    const pintarLogo = ()=>{ q("ut-prev").innerHTML = logo ? `<img src="${logo}" alt="Logo">` : `<span class="note">Sin logo cargado</span>`; q("ut-quitar").disabled = !logo; };
    q("ut-subir").onclick = ()=>q("ut-file").click();
    q("ut-quitar").onclick = ()=>{ logo = ""; q("ut-usar").checked = false; pintarLogo(); };
    q("ut-file").onchange = async ()=>{ const f = q("ut-file").files[0]; if(!f) return;
      try{ logo = await reducirLogo(f); pintarLogo(); q("ut-usar").checked = true; const im = new Image(); im.onload = ()=>{ logoRatio = im.width/im.height; }; im.src = logo; }catch(err){ UI.toast("No se pudo leer el logo: "+err.message, true); } };
  }
  q("ut-ok").onclick = async ()=>{
    const datos = {nombre:q("ut-nombre").value.trim(), firmante:q("ut-firm").value.trim(), cargo:q("ut-cargo").value.trim(), telefono:q("ut-tel").value.trim(), correo:q("ut-correo").value.trim(), direccion:q("ut-dir").value.trim()};
    datos.condiciones = q("ut-cond").value.trim();
    if(!esS){ datos.logo = logo; datos.logoRatio = logo ? (logoRatio||1) : 0; datos.usarLogo = !!(logo && q("ut-usar").checked); datos.logoFondo = q("ut-fondo").value; datos.marcaSCAVi = q("ut-marca").checked; }
    if(nuevo){ datos.folios = {}; datos.creado = new Date().toISOString(); }
    if(!datos.nombre){ UI.toast("Escriba el nombre del taller", true); return; }
    try{
      await N.guardarTaller(id, datos);
      Object.assign(t, datos); if(!T.includes(t)) T.push(t);
      if(window.PERFIL && window.PERFIL.taller===id) Object.assign(window.PERFIL.datosTaller, datos);
      UI.toast("Datos del taller guardados");
      if(volver) editar(volver); else UI.cerrarModal();
      pintar();
    }catch(err){ UI.toast("No se guardó: "+err.message, true); }
  };
}

window.USUARIOS = {pintar};
})();
