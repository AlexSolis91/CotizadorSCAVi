"""Agrega a cada receta Cuprum su variante Duovent (perfiles, herrajes y separador), tomada de las recetas SCAVi.
Separador: por perímetro de cada vidrio; precio de las recetas SCAVi (1/4" $74/ml, 1/2" $92/ml); serie 80 con 1/2" (usuario, 2026-11-29).
Se puede volver a ejecutar: reemplaza el bloque "duovent" de cada producto."""
import json, os
D = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
f = os.path.join(D, "data", "recetas_cuprum.json")
d = json.load(open(f, encoding="utf-8"))

SEP14 = {"tipo": '1/4"', "pu": 74}
SEP12 = {"tipo": '1/2"', "pu": 92}
ESC14 = {"clave": "ESC-1/4-DV", "desc": "Escuadra 1/4 DV", "scaviId": "103", "porVidrio": 4, "u": "pza"}
ESC12 = {"clave": "ESC-1/2-DV", "desc": "Escuadra 1/2 DV", "scaviId": "96", "porVidrio": 4, "u": "pza"}
SELLO = {"clave": "SELLO-DV", "desc": "Sello D.V", "scaviId": "104", "cant": "2L+4H", "u": "m", "base": "hoja"}
EP0126 = lambda cant: {"clave": "EP-0126", "desc": "Empaque cristal marco L EP-0126", "scaviId": "60", "cant": cant, "u": "m"}

J45 = {"82029": {"clave": "82030", "desc": "Junquillo Duovent S-45"}}
DV = {
    "cl-p35":  {"perfiles": {"12274": {"clave": "12277", "desc": "Marco Duovent S-35"}}, "herrajes": [], "sep": SEP14},
    "cl-b35":  {"perfiles": {"12274": {"clave": "12277", "desc": "Marco Duovent S-35"}}, "herrajes": [], "sep": SEP14},
    "cl-c70v": {"perfiles": {"12547": {"clave": "12664", "desc": "Zoclo-cabezal doble vidrio"}, "18411": {"clave": "18421", "desc": "Cerco doble vidrio"},
                             "78412": {"clave": "78422", "desc": "Traslape doble vidrio"}}, "herrajes": [], "sep": SEP14},
    "cl-c70p": {"perfiles": {"12263": {"clave": "12437", "desc": "Zoclo-cabezal doble vidrio"}, "18409": {"clave": "18419", "desc": "Cerco doble vidrio"},
                             "78410": {"clave": "78420", "desc": "Traslape doble vidrio"}}, "herrajes": [ESC14], "sep": SEP14},
    "pr-c80v": {"perfiles": {"82001": {"clave": "82004", "desc": "Cerco Duovent S-80"}}, "herrajes": [ESC12], "sep": SEP12},
    "pr-c80p": {"perfiles": {"82001": {"clave": "82004", "desc": "Cerco Duovent S-80"}}, "herrajes": [ESC12, SELLO], "sep": SEP12},
    "pr-c150": {"perfiles": {"62055": {"clave": "62056", "desc": "Cerco Duovent 24 mm S-150"}}, "herrajes": [ESC12], "sep": SEP12},
    "pr-f45":  {"perfiles": J45, "herrajes": [EP0126("4L+4H")], "sep": SEP12},
    "pr-f80":  {"perfiles": J45, "herrajes": [EP0126("4L+4H")], "sep": SEP12},
    "pr-f150": {"perfiles": {}, "herrajes": [], "sep": SEP12},
    "pr-v45i": {"perfiles": J45, "herrajes": [EP0126("2L+2H")], "sep": SEP12},
    "pr-v45e": {"perfiles": J45, "herrajes": [EP0126("2L+2H")], "sep": SEP12},
    "pr-p45ce":  {"perfiles": J45, "herrajes": [ESC12], "sep": SEP12},
    "pr-p45per": {"perfiles": J45, "herrajes": [ESC12], "sep": SEP12},
    "pr-p45z":   {"perfiles": J45, "herrajes": [ESC12], "sep": SEP12},
    "cl-pc50": {"perfiles": {"12543": {"clave": "12603", "desc": "Junquillo Duovent S-35"}}, "herrajes": [ESC14], "sep": SEP14},
    "cl-pr50": {"perfiles": {}, "herrajes": [ESC14], "sep": SEP14},
}
n = 0
for ps in d["lineas"].values():
    for p in ps:
        p.pop("duovent", None)
        if p["id"] in DV:
            p["duovent"] = DV[p["id"]]; n += 1
json.dump(d, open(f, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
sin = [p["id"] for ps in d["lineas"].values() for p in ps if "duovent" not in p]
print("con duovent:", n, "| sin datos duovent:", sin)
