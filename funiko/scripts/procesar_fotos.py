#!/usr/bin/env python3
# -*- coding: utf-8 -*-

import os
import json
import shutil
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


def obtener_imagenes_ordenadas(directorio):
    extensiones = {".jpg", ".jpeg"}

    imagenes = []

    for fichero in Path(directorio).iterdir():
        if fichero.is_file() and fichero.suffix.lower() in extensiones:
            imagenes.append(fichero)

    imagenes.sort(key=lambda x: x.stat().st_mtime)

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


def main():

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
                    f"{posicion}-"
                    f"{nro_funko}-"
                    f"{nombre_funko}_"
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


if __name__ == "__main__":
    main()