"""Extrae las imágenes de perfiles y herrajes de los catálogos PDF de Cuprum.

Perfiles: catálogos «Solo perfiles» (dibujo de la sección con cotas, clave en negritas debajo).
Herrajes: «Índice de herrajes / perfiles» de los catálogos de Lujo (tabla CLAVE · FIGURA · DESCRIPCIÓN).

Uso:  python -I herramientas/imagenes_cuprum.py <carpeta_pdfs> <carpeta_salida>
Genera <salida>/<CLAVE>.webp e <salida>/indice.json. Autorizado por Cuprum (correo al usuario, 2026-11-30).
"""
import sys, os, re, json
import pymupdf
from PIL import Image
import numpy as np

SRC, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
PERFILES = ["Catalogo-Eurovent-Solo-Perfiles-2024-2025-V_240928-1.pdf", "Catalogo-Panorama-Solo-Perfiles-2024-2025-V_241016.pdf",
            "Catalogo-Smart-Frame-Solo-Perfiles-2024-2025-V_241209.pdf"]
EXTRA_PERFILES = ["Catalogo-Panorama-2021.pdf", "Catalogo-de-Lujo-Classic-2024-2025-V_241007.pdf", "Catalogo-de-Lujo-Premium-2024-2025-V_240928.pdf",
                  "1400---Manual-de-Armado-V_250410.pdf", "MC-450-AD-Estructural-Manual-de-Armado-V_250120.pdf", "MC-450-AD-Mecanica-Manual-de-Armado-V_241015.pdf"]
INDICES = ["Catalogo-de-Lujo-Classic-2024-2025-V_241007.pdf", "Catalogo-de-Lujo-Premium-2024-2025-V_240928.pdf"]
NOMBRE_CAT = {"Catalogo-Eurovent": "Catálogo Eurovent solo perfiles 2024-2025", "Catalogo-Panorama": "Catálogo Panorama solo perfiles 2024-2025",
              "Catalogo-Smart": "Catálogo Smart Frame solo perfiles 2024-2025", "Catalogo-de-Lujo-Classic": "Catálogo de Lujo Classic 2024-2025",
              "Catalogo-de-Lujo-Premium": "Catálogo de Lujo Premium 2024-2025", "Catalogo-Panorama-2021": "Catálogo Panorama 2021",
              "1400": "Manual de armado 1400", "MC-450-AD-Estructural": "Manual MC-450 AD Estructural", "MC-450-AD-Mecanica": "Manual MC-450 AD Mecánica"}
cat_nombre = lambda f: next(v for k, v in sorted(NOMBRE_CAT.items(), key=lambda t: -len(t[0])) if f.startswith(k))
SOLO_FALTANTES = [False]
clave_norm = lambda c: re.sub(r"[^A-Z0-9-]", "", c.upper().replace(" ", ""))
indice = {}

def guardar(page, rect, clave, datos, limpiar=True, dpi=220, lineas=False, mascara=None):
    rect = rect & page.rect
    if rect.is_empty or rect.width < 8 or rect.height < 8: return False
    pix = page.get_pixmap(dpi=dpi, clip=rect, alpha=False)
    im = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
    if True:
        a = np.asarray(im).astype(np.int16); lum = a.mean(axis=2); sat = a.max(axis=2) - a.min(axis=2)
        if limpiar: a[(lum > 150) & (sat < 40)] = 255  # quita marcas de agua grises claras (perfiles: dibujo negro)
        if mascara is not None:  # deja solo la tinta de este perfil (borra pedazos de perfiles vecinos)
            from scipy import ndimage
            m, k, r = mascara
            sub = m[max(0, int(r.y0*k)):int(r.y1*k)+1, max(0, int(r.x0*k)):int(r.x1*k)+1]
            sub = ndimage.binary_dilation(sub, iterations=3)
            mm = np.asarray(Image.fromarray((sub*255).astype(np.uint8)).resize((a.shape[1], a.shape[0]), Image.NEAREST)) > 0
            a[~mm] = 255
        if lineas:  # borra las líneas de la tabla que quedaron en las orillas del recorte
            osc = a.mean(axis=2) < 120
            for eje in (0, 1):
                frac = osc.mean(axis=eje)
                for k in np.where(frac > 0.6)[0]:
                    if eje == 0: a[:, k] = 255
                    else: a[k, :] = 255
        im = Image.fromarray(a.astype(np.uint8))
        # recorta el blanco sobrante
        g = np.asarray(im.convert("L")); ys, xs = np.where(g < 235)
        if len(xs): im = im.crop((max(0, xs.min()-8), max(0, ys.min()-8), min(im.width, xs.max()+9), min(im.height, ys.max()+9)))
    if max(im.size) > 900: im.thumbnail((900, 900), Image.LANCZOS)
    k = clave_norm(clave)
    if SOLO_FALTANTES[0] and k in indice: return False
    if k in indice and indice[k].get("tipo") == "perfil" and datos.get("tipo") != "perfil": return False  # el dibujo con cotas gana
    im.save(os.path.join(OUT, k + ".webp"), "WEBP", quality=82, method=6)
    indice[k] = {**datos, "w": im.width, "h": im.height}
    return True

# ---------- Perfiles: etiqueta (clave en negritas) con el dibujo encima ----------
def perfiles(fn):
    """Por página: la tinta se divide en piezas conectadas. Las piezas gruesas (cuerpo del perfil) se asignan a la
    clave que tienen justo debajo; las piezas delgadas (cotas, flechas, textos) al cuerpo más cercano."""
    from scipy import ndimage
    d = pymupdf.open(os.path.join(SRC, fn)); n = 0; DPI = 110; k = DPI / 72
    for pi in range(d.page_count):
        pg = d[pi]; W, H = pg.rect.width, pg.rect.height
        spans = [s for b in pg.get_text("dict")["blocks"] for l in b.get("lines", []) for s in l["spans"] if s["text"].strip()]
        etq = [s for s in spans if re.fullmatch(r"\d{4,6}(-[A-Z0-9]+)?", s["text"].strip()) and ("Bold" in s["font"] or s["flags"] & 16)]
        if not etq: continue
        R = lambda s: pymupdf.Rect(s["bbox"])
        def nombre(e):
            r = R(e); cand = [s for s in spans if s is not e and abs((R(s).x0+R(s).x1)/2 - (r.x0+r.x1)/2) < 60 and 0 < R(s).y0 - r.y1 < 14]
            return " ".join(s["text"].strip() for s in sorted(cand, key=lambda s: R(s).y0)[:2])
        pix = pg.get_pixmap(dpi=DPI, alpha=False)
        a = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, 3).astype(np.int16)
        lum = a.mean(axis=2); sat = a.max(axis=2) - a.min(axis=2)
        tinta = (lum < 140) & (sat < 60)
        tinta[:int(H*0.07*k), :] = False; tinta[int(H*0.93*k):, :] = False; tinta[:, :int(W*0.06*k)] = False; tinta[:, int(W*0.94*k):] = False
        txt = np.zeros_like(tinta)
        for s in spans:
            r = R(s); txt[max(0,int(r.y0*k)-1):int(r.y1*k)+2, max(0,int(r.x0*k)-1):int(r.x1*k)+2] = True
        lab, nl = ndimage.label(ndimage.binary_dilation(tinta, iterations=1))
        if not nl: continue
        lab = lab * tinta
        grueso = ndimage.binary_erosion(tinta & ~txt, iterations=1)
        objs = ndimage.find_objects(lab)
        cnt_g = ndimage.sum(grueso, lab, index=range(1, nl+1))
        caja = lambda sl: pymupdf.Rect(sl[1].start/k, sl[0].start/k, sl[1].stop/k, sl[0].stop/k)
        cuerpos = {c: caja(objs[c-1]) for c in range(1, nl+1) if objs[c-1] is not None and cnt_g[c-1] > 25}
        etr = [R(e) for e in etq]
        def dist(a_, b_): return max(0, max(a_.x0, b_.x0) - min(a_.x1, b_.x1)) + max(0, max(a_.y0, b_.y0) - min(a_.y1, b_.y1))
        dueño = {}
        for c, g in cuerpos.items():  # cuerpo -> clave justo debajo
            dentro = [(abs((er.x0+er.x1)/2-(g.x0+g.x1)/2)+abs((er.y0+er.y1)/2-(g.y0+g.y1)/2), i) for i, er in enumerate(etr) if g.contains(pymupdf.Point((er.x0+er.x1)/2, (er.y0+er.y1)/2))]
            if dentro: dueño[c] = min(dentro)[1]; continue  # la clave escrita dentro del dibujo
            cand = [(er.y0 - g.y1, i) for i, er in enumerate(etr) if g.x0 - 25 <= (er.x0+er.x1)/2 <= g.x1 + 25 and er.y0 >= g.y1 - 6]
            if not cand: cand = [(dist(g, er) * 1.5 + 40, i) for i, er in enumerate(etr)]
            dd, i = min(cand)
            if dd < 120: dueño[c] = i
        for c in range(1, nl+1):  # piezas delgadas -> cuerpo más cercano (o la clave, si es su texto)
            if c in dueño or objs[c-1] is None: continue
            r = caja(objs[c-1])
            enEtq = [i for i, er in enumerate(etr) if dist(r, er + (-2, -2, 2, 16)) == 0]
            if enEtq: dueño[c] = enEtq[0]; continue
            cs = [(dist(r, cuerpos[cc]), cc) for cc in cuerpos if cc in dueño]
            if cs:
                d0, cc = min(cs)
                if d0 < 28 and r.width < 260 and r.height < 260: dueño[c] = dueño[cc]
        for i, e in enumerate(etq):
            cs = [c for c, j in dueño.items() if j == i]
            if not any(c in cuerpos for c in cs): continue
            m = np.isin(lab, cs)
            ys, xs = np.where(m)
            r = pymupdf.Rect(xs.min()/k, ys.min()/k, (xs.max()+1)/k, (ys.max()+1)/k); r.include_rect(etr[i]); r = r + (-5, -5, 5, 14)
            # el texto del nombre (debajo de la clave) también entra a la máscara
            m2 = m.copy(); rr = etr[i] + (-40, -2, 40, 16); m2[max(0,int(rr.y0*k)):int(rr.y1*k)+1, max(0,int(rr.x0*k)):int(rr.x1*k)+1] |= tinta[max(0,int(rr.y0*k)):int(rr.y1*k)+1, max(0,int(rr.x0*k)):int(rr.x1*k)+1]
            if guardar(pg, r, e["text"].strip(), {"tipo": "perfil", "nombre": nombre(e), "fuente": cat_nombre(fn), "pag": pi+1}, mascara=(m2, k, r)): n += 1
    return n

# ---------- Herrajes e índices: tabla CLAVE · FIGURA · DESCRIPCIÓN ----------
def indices(fn):
    d = pymupdf.open(os.path.join(SRC, fn)); n = 0
    for pi in range(d.page_count):
        pg = d[pi]; t = pg.get_text()
        if not re.search(r"ÍNDICE DE (HERRAJES|PERFILES)|INDICE DE (HERRAJES|PERFILES)", t, re.I): continue
        spans = [s for b in pg.get_text("dict")["blocks"] for l in b.get("lines", []) for s in l["spans"] if s["text"].strip()]
        R = lambda s: pymupdf.Rect(s["bbox"]); cxm = lambda r: (r.x0 + r.x1) / 2; cym = lambda r: (r.y0 + r.y1) / 2
        heads = lambda w: [R(s) for s in spans if s["text"].strip().upper().startswith(w)]
        for fr in heads("FIGURA"):
            cs = [r for r in heads("CLAVE") if abs(r.y0 - fr.y0) < 12 and r.x1 < fr.x0]
            ds = [r for r in heads("DESCRIP") if abs(r.y0 - fr.y0) < 12 and r.x0 > fr.x1]
            if not cs or not ds: continue
            cr, dr = max(cs, key=lambda r: r.x0), min(ds, key=lambda r: r.x0)
            x0 = (cxm(cr) + cxm(fr)) / 2 + 4
            col = [s for s in spans if R(s).y0 > fr.y1 + 2 and abs(cxm(R(s)) - cxm(cr)) < (cxm(fr) - cxm(cr)) * 0.6
                   and re.search(r"\d", s["text"]) and re.fullmatch(r"[A-Z0-9][A-Z0-9 \-/]{2,}", s["text"].strip())]
            col.sort(key=lambda s: R(s).y0)
            ys = [cym(R(s)) for s in col]
            for k, s in enumerate(col):
                y0 = (ys[k-1] + ys[k]) / 2 if k else fr.y1 + 8
                y1 = (ys[k] + ys[k+1]) / 2 if k + 1 < len(ys) else ys[k] + (ys[k] - y0)
                desc_sp = [x for x in spans if R(x).x0 >= cxm(fr) and abs(cxm(R(x)) - cxm(dr)) < 140 and y0 < cym(R(x)) < y1 and R(x).y0 > fr.y1]
                x1 = min([R(x).x0 for x in desc_sp] + [(cxm(fr) + cxm(dr)) / 2]) - 4
                desc = " ".join(x["text"].strip() for x in sorted(desc_sp, key=lambda x: (round(R(x).y0), R(x).x0)))
                for clave in re.split(r"[\s/]+", s["text"].strip()):
                    if re.search(r"\d", clave) and guardar(pg, pymupdf.Rect(x0, y0 + 1, x1, y1 - 1), clave, {"tipo": "herraje", "nombre": re.sub(r"\s+", " ", desc)[:80], "fuente": cat_nombre(fn), "pag": pi + 1}, limpiar=False, dpi=260, lineas=True): n += 1
    return n

for f in PERFILES: print(f[:40], "perfiles:", perfiles(f))
for f in INDICES: print(f[:40], "índice:", indices(f))
SOLO_FALTANTES[0] = True
for f in EXTRA_PERFILES: print(f[:40], "perfiles (solo faltantes):", perfiles(f))
json.dump(indice, open(os.path.join(OUT, "indice.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=0)
print("total", len(indice))
