(function(){
/* =====================================================================
   Aviso de vencimiento de la suscripción (cuentas que no son admin).
   Desde 7 días antes: franja amarilla que se puede cerrar por hoy.
   Últimos 2 días (y ya vencida con la app abierta): roja, sin cerrar.
   ===================================================================== */
const AVISO = 7, URGENTE = 2, P = window.PERFIL || {}, $ = id => document.getElementById(id);
const fecha = d => d.toLocaleDateString("es-MX",{day:"numeric",month:"long",year:"numeric"});
const dia = d => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())/864e5;
const dias = (v, hoy) => dia(v) - dia(hoy || new Date()); // días de calendario: 0 = vence hoy
const CLAVE = "aviso-vigencia-"+P.uid;
const marcaHoy = () => dia(new Date())+"|"+(P.vence ? +P.vence : "");
function texto(v){
  const n = dias(v);
  if(v < new Date()) return `<b>Su suscripción venció el ${fecha(v)}.</b> Comuníquese con SCAVi para renovarla. Si ya la renovó, recargue la página.`;
  const c = n<=0 ? "vence hoy" : n===1 ? "vence mañana" : `vence en ${n} días`;
  return `<b>Su suscripción ${c}</b> (${fecha(v)}). Comuníquese con SCAVi para renovarla.`;
}
function pintar(){
  const f = $("aviso-vig"), v = P.vence; if(!f || P.admin || !v) return;
  const n = dias(v), urge = n<=URGENTE;
  let cerrado = false; try{ cerrado = localStorage.getItem(CLAVE)===marcaHoy(); }catch(e){}
  f.hidden = n>AVISO || (!urge && cerrado); if(f.hidden) return;
  f.classList.toggle("urge", urge);
  const h = `<span>${texto(v)}</span>${urge ? "" : `<button class="btn mini" type="button" id="aviso-vig-x">Cerrar por hoy</button>`}`;
  if(f.dataset.h===h) return;
  f.dataset.h = h; f.innerHTML = h;
  const x = $("aviso-vig-x"); if(x) x.onclick = ()=>{ try{ localStorage.setItem(CLAVE, marcaHoy()); }catch(e){} f.hidden = true; };
}
window.VIGENCIA = {dias, pintar, nota: ()=> P.admin || !P.vence ? "" : P.vence < new Date() ? "Suscripción vencida el "+fecha(P.vence) : "Suscripción vigente hasta el "+fecha(P.vence)};
pintar();
// Si la app se queda abierta, el aviso se pone al día solo
setInterval(pintar, 10*60*1000);
document.addEventListener("visibilitychange", ()=>{ if(!document.hidden) pintar(); });
})();
