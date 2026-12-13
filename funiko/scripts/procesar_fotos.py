#!/usr/bin/env python3
# -*- coding: utf-8 -*-

# ############################################################################
# ⚠️  ¡ATENCIÓN MUY IMPORTANTE ANTES DE EJECUTAR!                           ⚠️
# ----------------------------------------------------------------------------
#  ESTE SCRIPT DEBE EJECUTARSE **ANTES** DE METER O PASAR LAS FOTOS POR
#  LIGHTROOM.
#  Las imágenes deben ser las originales recién copiadas del móvil (para
#  conservar intactos su orden y metadatos EXIF antes de revelarlas).
# ############################################################################

import os
import re
import json
import shutil
import struct
from pathlib import Path

# ============================================================
# CONFIGURACIÓN
# ============================================================

# Directorio donde están las imágenes JPG
DIRECTORIO_IMAGENES = r"C:\Users\Nicolás\Desktop\Fotos_Funkos_Cajas\Sesion 2\Movil"

# Fichero con:
# nroFunko,nombreFunko
FICHERO_LISTADO = r"C:\Users\Nicolás\Desktop\Fotos_Funkos_Cajas\Sesion 2\lista_fotos_funkos_sesion_2.txt"

# Subdirectorio destino
DIRECTORIO_PROCESADOS = r"C:\Users\Nicolás\Desktop\Fotos_Funkos_Cajas\Sesion 2\Procesados"

SCRIPT_DIR = Path(__file__).resolve().parent
APP_DIR = SCRIPT_DIR.parent

# JSON de salida
FICHERO_JSON = APP_DIR / "BBDD" / "BBDD_imagenes_y_videos.json"

# ============================================================
# CONFIGURACIÓN FIJA
# ============================================================

VISTAS = {
    1: "Frente",
    2: "Lateral_Izquierdo",
    3: "Espalda",
    4: "Lateral_Derecho",
    5: "Frente",
    6: "Lateral_Izquierdo",
    7: "Espalda",
    8: "Lateral_Derecho",
    9: "Arriba",
    10: "Abajo",
}


def normalizar_texto(texto):
    """
    Sustituye espacios por guiones bajos y elimina
    caracteres problemáticos para nombres de fichero.
    """
    texto = texto.strip()

    caracteres_prohibidos = '<>:"/\\|?*'

    for c in caracteres_prohibidos:
        texto = texto.replace(c, "_")

    texto = texto.replace(" ", "_")

    while "__" in texto:
        texto = texto.replace("__", "_")

    return texto


def generar_clave_unica(nro_funko, nombre_funko, claves_existentes):
    """
    Genera una clave única con el formato nroFunko-nombreFunko.
    Si ya existe en la BBDD (por ejemplo, una variante o edición especial),
    añade un sufijo numérico incremental (_2, _3, ...).
    """
    nro_limpio = normalizar_texto(str(nro_funko))
    nombre_limpio = normalizar_texto(str(nombre_funko))
    clave_base = f"{nro_limpio}-{nombre_limpio}"
    clave = clave_base
    contador = 2

    while clave in claves_existentes:
        clave = f"{clave_base}_{contador}"
        contador += 1

    return clave


def cargar_listado_funko(ruta_txt):
    datos = []

    with open(ruta_txt, "r", encoding="utf-8") as f:
        for numero_linea, linea in enumerate(f, start=1):

            linea = linea.strip()

            if not linea:
                continue

            partes = linea.split(",", 1)

            if len(partes) != 2:
                raise ValueError(
                    f"Error en línea {numero_linea} del fichero "
                    f"{ruta_txt}. Formato esperado: nroFunko,nombreFunko"
                )

            nro_funko = partes[0].strip()
            nombre_funko = normalizar_texto(partes[1])

            datos.append((nro_funko, nombre_funko))

    return datos


def leer_fecha_exif(ruta_imagen):
    """
    Lee la fecha y subsegundos reales de captura desde las etiquetas EXIF del JPG
    (DateTimeOriginal / DateTimeDigitized / DateTime + SubSecTime*) sin dependencias externas.
    Devuelve (fecha_str, subsec_str) o None si no hay metadatos EXIF de fecha.
    """
    try:
        with open(ruta_imagen, "rb") as f:
            data = f.read(131072)
    except OSError:
        return None

    if not data.startswith(b"\xff\xd8"):
        return None

    pos = 2
    n = len(data)

    while pos + 4 <= n:
        if data[pos] != 0xFF:
            break
        marker = data[pos + 1]
        if marker in (0xD9, 0xDA):
            break
        if marker == 0x00 or (0xD0 <= marker <= 0xD7):
            pos += 2
            continue

        seg_len = struct.unpack(">H", data[pos + 2:pos + 4])[0]
        if seg_len < 2 or pos + 2 + seg_len > n:
            break

        seg = data[pos + 4:pos + 2 + seg_len]
        if marker == 0xE1 and seg.startswith(b"Exif\x00\x00"):
            tiff = seg[6:]
            if len(tiff) < 8:
                return None

            endian = "<" if tiff[:2] == b"II" else (">" if tiff[:2] == b"MM" else None)
            if not endian:
                return None

            ifd0_off = struct.unpack(endian + "I", tiff[4:8])[0]
            tags = {}
            visitados = set()

            def parse_ifd(off):
                if off in visitados or off + 2 > len(tiff):
                    return
                visitados.add(off)
                count = struct.unpack(endian + "H", tiff[off:off + 2])[0]
                for i in range(count):
                    e = off + 2 + i * 12
                    if e + 12 > len(tiff):
                        break
                    tag, typ, cnt, val_off = struct.unpack(endian + "HHII", tiff[e:e + 12])
                    if tag == 0x8769:
                        parse_ifd(val_off)
                    elif typ == 2 and cnt > 0:
                        if cnt <= 4:
                            raw = tiff[e + 8:e + 8 + cnt]
                        elif val_off + cnt <= len(tiff):
                            raw = tiff[val_off:val_off + cnt]
                        else:
                            raw = b""
                        tags[tag] = raw.split(b"\x00", 1)[0].decode("ascii", errors="ignore").strip()

            parse_ifd(ifd0_off)
            dt = tags.get(0x9003) or tags.get(0x9004) or tags.get(0x0132)
            if dt:
                sub = tags.get(0x9291) or tags.get(0x9292) or tags.get(0x9290) or ""
                return (dt, sub)
            return None

        pos += 2 + seg_len

    return None


def clave_orden_natural(nombre):
    partes = re.split(r"(\d+)", nombre.lower())
    return tuple((0, int(p)) if p.isdigit() else (1, p) for p in partes)


def clave_orden_imagen(fichero):
    exif = leer_fecha_exif(fichero)
    if exif:
        fecha_exif, subsec = exif
        subsec_norm = subsec.ljust(6, "0") if subsec.isdigit() else subsec
        return (0, fecha_exif, subsec_norm, clave_orden_natural(fichero.name), fichero.stat().st_mtime)
    return (1, "", "", clave_orden_natural(fichero.name), fichero.stat().st_mtime)


def obtener_imagenes_ordenadas(directorio):
    extensiones = {".jpg", ".jpeg"}

    imagenes = []

    for fichero in Path(directorio).iterdir():
        if fichero.is_file() and fichero.suffix.lower() in extensiones:
            imagenes.append(fichero)

    imagenes.sort(key=clave_orden_imagen)

    return imagenes


def cargar_json(ruta_json):
    if not os.path.exists(ruta_json):
        return []

    try:
        with open(ruta_json, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return []


def guardar_json(ruta_json, datos):
    Path(ruta_json).parent.mkdir(parents=True, exist_ok=True)
    with open(ruta_json, "w", encoding="utf-8") as f:
        json.dump(
            datos,
            f,
            indent=4,
            ensure_ascii=False
        )


def mostrar_aviso_lightroom():
    if os.name == "nt":
        os.system("")  # Habilita colores ANSI en consola de Windows
    ROJO = "\033[1;91m"
    RESET = "\033[0m"
    print(f"{ROJO}{'=' * 74}")
    print("⚠️  AVISO IMPORTANTE: EJECUTA ESTE SCRIPT ANTES DE METER LAS FOTOS EN LIGHTROOM")
    print("    (Usa siempre las fotos originales del móvil antes de editar/exportar)")
    print(f"{'=' * 74}{RESET}\n")


def main():

    mostrar_aviso_lightroom()

    directorio_imagenes = Path(DIRECTORIO_IMAGENES)
    directorio_procesados = Path(DIRECTORIO_PROCESADOS)

    directorio_procesados.mkdir(parents=True, exist_ok=True)

    listado_funkos = cargar_listado_funko(FICHERO_LISTADO)

    imagenes = obtener_imagenes_ordenadas(directorio_imagenes)

    if len(imagenes) % 10 != 0:
        raise ValueError(
            f"Se han encontrado {len(imagenes)} imágenes. "
            f"El número debe ser múltiplo de 10."
        )

    bloques_imagenes = [
        imagenes[i:i + 10]
        for i in range(0, len(imagenes), 10)
    ]

    if len(bloques_imagenes) > len(listado_funkos):
        raise ValueError(
            f"Hay {len(bloques_imagenes)} bloques de imágenes "
            f"pero solo {len(listado_funkos)} líneas en "
            f"{FICHERO_LISTADO}"
        )

    bbdd = cargar_json(FICHERO_JSON)

    claves_existentes = set()
    for entrada in bbdd:
        if entrada.get("id"):
            claves_existentes.add(entrada["id"])
        else:
            clave_existente = generar_clave_unica(
                entrada.get("nroFunko", ""),
                entrada.get("nombreFunko", ""),
                claves_existentes
            )
            entrada["id"] = clave_existente
            claves_existentes.add(clave_existente)
        if "video" not in entrada:
            entrada["video"] = "#"

    print(f"Se procesarán {len(bloques_imagenes)} Funkos ({len(imagenes)} imágenes):")
    for indice_bloque, bloque in enumerate(bloques_imagenes, start=1):
        nro_funko, nombre_funko = listado_funkos[indice_bloque - 1]
        exif_ini = leer_fecha_exif(bloque[0])
        exif_fin = leer_fecha_exif(bloque[-1])
        rango = f"{exif_ini[0]} -> {exif_fin[0]}" if (exif_ini and exif_fin) else "sin EXIF (orden por nombre)"
        print(f"  [{indice_bloque:02d}] {nro_funko} - {nombre_funko}: {bloque[0].name} .. {bloque[-1].name} ({rango})")

    respuesta = input("\n¿Continuar y renombrar/mover las imágenes? (s/N): ").strip().lower()
    if respuesta not in {"s", "si", "sí", "y", "yes"}:
        print("Operación cancelada. No se ha movido ningún archivo.")
        return

    for indice_bloque, bloque in enumerate(bloques_imagenes):

        nro_funko, nombre_funko = listado_funkos[indice_bloque]

        nombres_generados = []

        for posicion, imagen in enumerate(bloque, start=1):

            tipo = "funko" if posicion <= 4 else "caja"

            vista = VISTAS[posicion]

            nuevo_nombre = (
                f"{nro_funko}-"
                f"{posicion:02d}-"
                f"{nombre_funko}-"
                f"{tipo}-"
                f"{vista}.jpg"
            )

            destino = directorio_procesados / nuevo_nombre

            contador = 1

            while destino.exists():

                destino = (
                    directorio_procesados /
                    f"{nro_funko}-"
                    f"{posicion:02d}-"
                    f"{nombre_funko}-"
                    f"{tipo}-"
                    f"{vista}_{contador}.jpg"
                )

                contador += 1

            shutil.move(str(imagen), str(destino))

            nombres_generados.append(destino.name)

        clave_unica = generar_clave_unica(nro_funko, nombre_funko, claves_existentes)
        claves_existentes.add(clave_unica)

        entrada_json = {
            "id": clave_unica,
            "nroFunko": nro_funko,
            "nombreFunko": nombre_funko,
            "video": "#",
            "imagenes": nombres_generados
        }

        bbdd.append(entrada_json)

    guardar_json(FICHERO_JSON, bbdd)

    print("Proceso completado correctamente.")
    print(f"Imágenes procesadas: {len(imagenes)}")
    print(f"Funkos procesados: {len(bloques_imagenes)}")
    print(f"JSON actualizado: {FICHERO_JSON}")
    print()
    mostrar_aviso_lightroom()


if __name__ == "__main__":
    main()