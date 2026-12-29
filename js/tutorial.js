(function(){
/* =====================================================================
   Video tutorial: botón «Tutorial» de la barra (todos los usuarios).
   El video usa datos y precios inventados porque este sitio es público.
   Al cambiar el video, actualice VIDEO y los segundos de cada parte.
   ===================================================================== */
const UI = window.UI, VIDEO = "video/tutorial-1.mp4", PORTADA = "video/tutorial-1.jpg";
const PARTES = [["Crear un proyecto",6.5],["Configurar y agregar una partida",39.6],["Cancel combinado",103.1],["Cotización y PDF para el cliente",161.7],["Lista de material",203.4]];
const mmss = s => Math.floor(s/60)+":"+String(Math.floor(s%60)).padStart(2,"0");
function abrir(){
  const b = UI.modal(`<div class="mb-head"><h2>Cómo usar el cotizador</h2><button class="btn" type="button" id="tu-cerrar">Cerrar</button></div>
    <video id="tu-video" src="${VIDEO}" poster="${PORTADA}" controls playsinline preload="metadata"></video>
    <div class="tu-partes" role="group" aria-label="Partes del video">${PARTES.map(([t,s],i)=>`<button class="btn mini" type="button" data-seg="${s}">${i+1}. ${t} <small>${mmss(s)}</small></button>`).join("")}</div>
    <p class="note">Toque una parte para ir directo a ese tema. El video no tiene audio y sus precios son de ejemplo.</p>`, true);
  b.classList.add("tutorial");
  const v = b.querySelector("#tu-video");
  b.querySelector("#tu-cerrar").onclick = UI.cerrarModal;
  b.addEventListener("click", e=>{ const p = e.target.closest("[data-seg]"); if(!p) return; v.currentTime = +p.dataset.seg; const r = v.play(); if(r) r.catch(()=>{}); });
  v.addEventListener("timeupdate", ()=>{ let k = -1; PARTES.forEach((p,i)=>{ if(v.currentTime >= p[1]-0.05) k = i; }); b.querySelectorAll("[data-seg]").forEach((x,i)=>x.classList.toggle("pri", i===k)); });
  v.addEventListener("error", ()=>UI.toast("No se pudo cargar el video. Revise su conexión e intente de nuevo.", true));
}
document.getElementById("btn-tutorial").addEventListener("click", abrir);
})();
