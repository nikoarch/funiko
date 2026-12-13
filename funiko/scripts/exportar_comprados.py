# Es llamado por generar_datos_excel.py. Mejor usar aquel, pero si hace falta solo este se ejecuta asi: python3 funiko/scripts/exportar_comprados.py

import os
import math
import pandas as pd
import json
import random
import string
from datetime import datetime

def ofuscar_serie(serie):
    if pd.isnull(serie) or str(serie).strip() == "-":
        return serie
    
    resultado = []
    for char in str(serie):
        if char.isalpha():
            if char.isupper():
                resultado.append(random.choice(string.ascii_uppercase))
            else:
                resultado.append(random.choice(string.ascii_lowercase))
        elif char.isdigit():
            resultado.append(random.choice(string.digits))
        else:
            resultado.append(char)
    return "".join(resultado)

def json_serial(obj):
    """JSON serializer for objects not serializable by default json code"""
    if isinstance(obj, (datetime, pd.Timestamp)):
        return obj.strftime('%d/%m/%Y')
    return str(obj)

def normalizar_columnas_especiales(df):
    renombres = {}
    for col in df.columns:
        col_norm = (
            str(col).strip().lower()
            .replace('á', 'a').replace('é', 'e').replace('í', 'i')
            .replace('ó', 'o').replace('ú', 'u')
            .replace('.', '').replace(' ', '')
        )
        if col_norm == 'cartonen':
            renombres[col] = 'cartonEn'
        elif col_norm == 'blisteren':
            renombres[col] = 'blisterEn'
    if renombres:
        df = df.rename(columns=renombres)
    return df

def limpiar_valores_nulos(datos):
    limpios = []
    for fila in datos:
        nueva_fila = {}
        for k, v in fila.items():
            if v is None:
                nueva_fila[k] = None
            elif isinstance(v, float) and (math.isnan(v) or math.isinf(v)):
                nueva_fila[k] = None
            elif not isinstance(v, (list, dict)) and pd.isna(v):
                nueva_fila[k] = None
            else:
                nueva_fila[k] = v
        limpios.append(nueva_fila)
    return limpios

def excel_a_json(archivo_excel, hoja_nombre, archivo_json):
    # Leer el Excel (Fila 7 cabeceras -> header=6)
    df = pd.read_excel(archivo_excel, sheet_name=hoja_nombre, header=6)
    
    # Asegurar que franquicia sea siempre string para evitar errores de filtrado (ej. 300)
    if 'franquicia' in df.columns:
        df['franquicia'] = df['franquicia'].apply(lambda x: str(int(x)) if isinstance(x, float) and x.is_integer() else (str(x) if pd.notnull(x) else None))

    # 1. Ofuscar la columna 'nroSerie' si existe
    if 'nroSerie' in df.columns:
        df['nroSerie'] = df['nroSerie'].apply(ofuscar_serie)
    
    # --- MODIFICACIÓN: Formatear precio y gastosEnvio como "0,00€" ---
    for col in ['precio', 'gastosEnvio']:
        if col in df.columns:
            df[col] = df[col].apply(
                lambda x: f"{float(x):.2f}".replace('.', ',') + "€" if pd.notnull(x) and x != "-" else "0,00€"
            )
    
    # 4. Limpiar columnas "Unnamed" y normalizar columnas especiales ('Cartón en...', 'Blister en...')
    df = df.loc[:, ~df.columns.str.contains('^Unnamed')]
    df = normalizar_columnas_especiales(df)
    
    # 5. Formatear FECHAS a DD/MM/YYYY
    # Buscamos columnas que contengan "fecha" o que sean de tipo datetime
    for col in df.columns:
        if pd.api.types.is_datetime64_any_dtype(df[col]) or "fecha" in col.lower():
            df[col] = pd.to_datetime(df[col], errors='coerce').dt.strftime('%d/%m/%Y')

    # 6. Eliminar filas vacías y convertir NaNs a None (evitando NaN inválido en JSON)
    df = df.dropna(how='all')
    datos = df.astype(object).where(pd.notnull(df), None).to_dict(orient="records")
    datos = limpiar_valores_nulos(datos)

    os.makedirs(os.path.dirname(archivo_json), exist_ok=True)
    with open(archivo_json, 'w', encoding='utf-8') as f:
        json.dump(datos, f, ensure_ascii=False, indent=4, default=json_serial, allow_nan=False)

# Configuración de rutas (funciona ejecutado desde cualquier directorio)
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
APP_DIR = os.path.dirname(SCRIPT_DIR)
ROOT_DIR = os.path.dirname(APP_DIR)

def localizar_excel(nombre="Funkos.xlsx"):
    for carpeta in [SCRIPT_DIR, APP_DIR, os.path.join(APP_DIR, "BBDD"), ROOT_DIR]:
        ruta = os.path.join(carpeta, nombre)
        if os.path.exists(ruta):
            return ruta
    return os.path.join(SCRIPT_DIR, nombre)

excel_input = localizar_excel("Funkos.xlsx")
hoja = "COMPRADOS"
json_output = os.path.join(APP_DIR, "BBDD", "BBDD_comprados.json")

# Ejecución única
excel_a_json(excel_input, hoja, json_output)
print(f"¡Éxito! El archivo {json_output} se ha generado.")
print("- Columna 'nroSerie' ofuscada (formato original mantenido con caracteres aleatorios).")
print("- Fechas formateadas y columnas vacías eliminadas.")
print(f"¡Éxito! Archivo {json_output} generado con precios formateados (ej. '16,55€').")

