"""Convierte la exportación de SCAVi (datos_scavi/*.json) a un paquete compacto para el cotizador por líneas.
Salida: datos_scavi/scavi_cotizador.json
- recetas: todas las líneas excepto Eurovent (esas salen de los manuales Cuprum); se omite LIBRE.
- perfiles/herrajes/vidrios: precios del catálogo SCAVi (también se usan para las recetas Cuprum)."""
import json, os

# Exportación cruda de SCAVi (privada, fuera del repositorio) y salida de la app
D = os.path.join(os.path.expanduser("~"), "OneDrive", "Escritorio", "web amita", "scavi", "datos_scavi")
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "scavi_cotizador.json")
ld = lambda n: json.load(open(os.path.join(D, n), encoding="utf-8"))
R, P, H, V = ld("recetas.json"), ld("perfiles.json"), ld("herrajes.json"), ld("vidrios.json")

LINEA = {"Fachada": "Fachadas", "Domo": "Domos"}
OMITIR = {"LIBRE"}
# Fijos Eurovent con bolsa/escalonado/junquillo: se toman de SCAVi (módulos, Duovent, zoclos)
EUROVENT_SCAVI = {"FIJO S-35", "FIJO S-70", "FIJO S-140"}
nz = lambda c: c if c and c != "SIEMPRE" else None


def grupo(g):
    o = {"t": g.get("tipo", "horizontal"), "n": g.get("cant", 0), "d": g.get("divisor") or 1}
    if g.get("tipo") == "fijo": o["l"] = g.get("long", 0)
    c = [x for x in (nz(g.get("condicion")), nz(g.get("condicion2")), nz(g.get("condicion3"))) if x]
    if c: o["c"] = c
    if g.get("auto") and g.get("paso"): o["auto"] = g["paso"]
    if g.get("opciones"):
        o["op"] = [[p.get("clave"), p.get("nombrePerfil", "")] for op in g["opciones"] for p in op.get("perfiles", [])]
    return o


def herraje(h):
    o = {"id": h.get("herrajeId"), "n": h.get("nombreHerraje", "")}
    for k_src, k in (("cantidad", "q"), ("metrosV", "mv"), ("metrosH", "mh"), ("m2DivAncho", "da"), ("m2DivAlto", "dh"),
                     ("porCortePzas", "pcp"), ("porCorteClave", "pcc")):
        if h.get(k_src): o[k] = h[k_src]
    for k_src, k in (("condicion", "c"), ("condCantidad", "cq"), ("condV", "cv"), ("condH", "ch"), ("condM2", "cm")):
        if nz(h.get(k_src)): o[k] = h[k_src]
    tv = (h.get("tipoVidrio") or "AMBOS").upper()
    if tv != "AMBOS": o["tv"] = tv
    return o


recetas = []
for r in R:
    if (r.get("linea", "").startswith("Eurovent") and r.get("nombre") not in EUROVENT_SCAVI) or r.get("nombre") in OMITIR: continue
    cfgs = []
    for c in r.get("configs", []):
        perf = []
        for p in c.get("perfiles", []):
            q = {"clave": str(p.get("clave", "")), "n": p.get("nombrePerfil", ""), "g": [grupo(g) for g in p.get("grupos", [])]}
            tv = (p.get("tipoVidrio") or "AMBOS").upper()
            if tv != "AMBOS": q["tv"] = tv
            if not q["g"] and (p.get("cortesV") or p.get("cortesH")):
                q["g"] = [{"t": "vertical", "n": p.get("cortesV", 0), "d": 1}, {"t": "horizontal", "n": p.get("cortesH", 0), "d": 1}]
            perf.append(q)
        cfgs.append({"tipo": c.get("tipo", ""), "dibujo": c.get("dibujo") or r.get("dibujo"), "sepV": c.get("sepV", 0), "sepH": c.get("sepH", 0),
                     "perfiles": perf, "herrajes": [herraje(h) for h in c.get("herrajes", [])]})
    recetas.append({"id": "sc-" + str(r["id"]), "nombre": r["nombre"], "linea": LINEA.get(r["linea"], r["linea"]),
                    "sep": r.get("separador", ""), "sepPrecio": r.get("separadorPrecio", 0), "configs": cfgs})

perfiles = [[str(p.get("clave", "")), (p.get("acabado") or "").strip(), p.get("nombre", ""), round(p.get("precioML") or 0, 4), p.get("proveedor", ""), p.get("longitudTramo") or 6.1]
            for p in P]
herrajes = [{"id": h.get("id"), "clave": (h.get("clave") or "").strip(), "d": h.get("descripcion", ""),
             "ml": h.get("precioML") or 0, "pu": h.get("precioUnitario") or 0, "m2": h.get("precioM2") or 0} for h in H]
vidrios = [{"id": v.get("id"), "d": v.get("descripcion", ""), "tipo": (v.get("tipo") or "SENCILLO").upper(), "m2": round(v.get("precioM2") or 0, 4)} for v in V]

out = {"exportado": "2026-11-28", "recetas": recetas, "perfiles": perfiles, "herrajes": herrajes, "vidrios": vidrios}
json.dump(out, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print("recetas", len(recetas), "configs", sum(len(r["configs"]) for r in recetas), "bytes", os.path.getsize(OUT))
for r in recetas: print(" ", r["linea"], "|", r["nombre"], "|", [c["tipo"] for c in r["configs"]][:6])
