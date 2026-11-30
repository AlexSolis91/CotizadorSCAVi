"""Arma el catálogo editable inicial (perfiles, herrajes, vidrios) para Firestore catalogo/{perfiles,herrajes,vidrios}.

Fuentes:
- Export crudo de SCAVi (web amita/scavi/datos_scavi): precios con su fecha → estado "ok" (confirmado).
- Claves Cuprum que usan las recetas y no tienen precio en SCAVi → se dan de alta con el precio de ejemplo
  que el cotizador usaba hasta ahora y estado "pend" (por confirmar).

Salida: data/catalogo_inicial.local.json (privado, en .gitignore). Se sube a la nube desde la app.
Uso: python herramientas/catalogo_inicial.py
"""
import json, os, re

D = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCAVI = os.path.join(os.path.dirname(D), "web amita", "scavi", "datos_scavi")
ld = lambda *p: json.load(open(os.path.join(*p), encoding="utf-8"))
P, H, V = ld(SCAVI, "perfiles.json"), ld(SCAVI, "herrajes.json"), ld(SCAVI, "vidrios.json")
CU = ld(D, "data", "recetas_cuprum.json")
EQ = ld(D, "data", "equivalencias_herrajes.json")["eq"]
MQ = ld(D, "data", "mosquiteros.json")

fecha = lambda s: (s or "")[:10] or "2026-11-28"
ACAB_FIX = {"Nergro": "Negro"}

# ---------- Perfiles: una fila por clave + acabado; precio = por tramo, sin IVA ----------
perfiles = []
for p in P:
    tramo = p.get("longitudTramo") or 6.1
    precio = p.get("precioSinIva")
    if not precio and p.get("precioML"): precio = p["precioML"] * tramo
    ac = (p.get("acabado") or "").strip()
    perfiles.append({"id": "p" + str(p.get("id")), "clave": str(p.get("clave", "")).strip(), "acabado": ACAB_FIX.get(ac, ac),
                     "nombre": (p.get("nombre") or "").strip(), "prov": (p.get("proveedor") or "").strip(), "tramo": tramo,
                     "precio": round(precio or 0, 2), "est": "ok", "f": fecha(p.get("fecha")), "hist": []})

# Claves Cuprum de las recetas (cortes, adaptadores, kits de mosquitero) sin precio en SCAVi
usadas = {}
def walk(o):
    if isinstance(o, dict):
        if "clave" in o and ("corte" in o or "pzs" in o) and "u" not in o: usadas.setdefault(str(o["clave"]), o.get("desc") or "")
        for v in o.values(): walk(v)
    elif isinstance(o, list):
        for v in o: walk(v)
walk(CU["lineas"])
for kit in MQ["kits"].values():
    for t in kit.values():
        for k in ("perfilesHoja", "perfilesCancel"):
            for x in t.get(k, []): usadas.setdefault(str(x["clave"]), x.get("desc", ""))
        for x in t.get("cambios", []): usadas.setdefault(str(x["a"]), x.get("desc", ""))
conPrecio = {x["clave"] for x in perfiles}
def hash_js(s):  # mismo hash que cotizador.js para conservar el precio de ejemplo
    x = 0
    for c in s: x = (x * 31 + ord(c)) & 0xFFFFFFFF
    return x
n = max(int(re.sub(r"\D", "", x["id"]) or 0) for x in perfiles)
pend_p = 0
for clave, desc in sorted(usadas.items()):
    if clave in conPrecio: continue
    pml = 58 + hash_js(clave) % 90
    for ac in ["Negro", "Blanco", "Gris Europa", "Chocolate", "Hueso"]:
        n += 1; pend_p += 1
        perfiles.append({"id": "p" + str(n), "clave": clave, "acabado": ac, "nombre": (desc or clave).upper(), "prov": "CUPRUM",
                         "tramo": 6.1, "precio": round(pml * 6.1, 2), "est": "pend", "f": "2026-11-30", "hist": [],
                         "nota": "Precio de ejemplo: cargar el precio real de Cuprum"})

# ---------- Herrajes ----------
herrajes = [{"id": h.get("id"), "clave": (h.get("clave") or "").strip(), "d": (h.get("descripcion") or "").strip(),
             "prov": (h.get("proveedor") or "").strip(), "pu": h.get("precioUnitario") or 0, "ml": h.get("precioML") or 0,
             "m2": h.get("precioM2") or 0, "est": "ok", "f": fecha(h.get("fecha")), "hist": []} for h in H]
def precio_ej(desc):
    d = desc.lower()
    tabla = [["multipunto",1450],["cerradura",650],["chapa",620],["manilla",520],["operador",380],["carretilla 2",210],["carretilla",95],["brazo",160],["cierre",165],["broche",150],["bisagra",120],["tensor",140],["gancho",85],["contra",45],["flecha",40],["enganche",48],["candado",38],["jaladera",110],["uñero",35],["cortavient",18],["tapa",9],["escuadra",6],["calza",3],["pasador",95],["soporte",55],["tapón",2.5],["taquete",1.5],["pija",1.2],["silicón",98],["felpa",7],["empaque",9],["vinil",8],["epdm",11],["cola de rata",6]]
    for k, v in tabla:
        if k in d: return v
    return 25
hc = {}
for l in CU["lineas"].values():
    for p in l:
        for h in p.get("herrajes", []):
            hc.setdefault(h["clave"], h)
nid = max(h["id"] for h in herrajes)
pend_h = 0
for clave, h in sorted(hc.items()):
    if clave in EQ: continue
    nid += 1; pend_h += 1
    pr = precio_ej(h["desc"])
    herrajes.append({"id": nid, "clave": clave, "d": h["desc"].upper(), "prov": "CUPRUM", "pu": 0 if h["u"] == "m" else pr,
                     "ml": pr if h["u"] == "m" else 0, "m2": 0, "est": "pend", "f": "2026-11-30", "hist": [],
                     "nota": "Precio de ejemplo: cargar el precio real" + (" (por cartucho)" if h["u"] == "cartucho" else "")})

# ---------- Vidrios: precio por lámina y medida de la lámina ----------
vidrios = []
for v in V:
    an, al, lam = v.get("ancho") or 0, v.get("alto") or 0, v.get("precioLamina") or 0
    vidrios.append({"id": v.get("id"), "d": (v.get("descripcion") or "").strip(), "tipo": (v.get("tipo") or "SENCILLO").upper(),
                    "prov": (v.get("proveedor") or "").strip(), "ancho": an, "alto": al, "lamina": round(lam, 2),
                    "m2": round(lam / (an * al), 4) if lam and an and al else round(v.get("precioM2") or 0, 4),
                    "est": "ok", "f": fecha(v.get("fecha")), "hist": []})

out = {"perfiles": perfiles, "herrajes": herrajes, "vidrios": vidrios}
dst = os.path.join(D, "data", "catalogo_inicial.local.json")
json.dump(out, open(dst, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print(f"perfiles {len(perfiles)} ({pend_p} por confirmar), herrajes {len(herrajes)} ({pend_h} por confirmar), vidrios {len(vidrios)}")
print("tamaño", os.path.getsize(dst), "→", dst)
