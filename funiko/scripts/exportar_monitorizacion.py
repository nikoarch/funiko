# Es llamado por generar_datos_excel.py. Mejor usar aquel, pero si hace falta solo este se ejecuta asi: python3 funiko/scripts/exportar_monitorizacion.py

import os
import math
import pandas as pd
import json

def format_precio_seguro(valor):
    if pd.isnull(valor) or valor == "-":
        return None
    try:
        num = float(valor)
        return f"{num:.2f}".replace('.', ',') + "€"
    except (ValueError, TypeError):
        return str(valor)

def format_fecha_segura(valor):
    if pd.isnull(valor):
        return None
    try:
        if hasattr(valor, 'strftime'):
            return valor.strftime('%d/%m/%Y')
        return pd.to_datetime(valor).strftime('%d/%m/%Y')
    except:
        return str(valor)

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
    df = pd.read_excel(archivo_excel, sheet_name=hoja_nombre, header=1)

    # --- NUEVO: Eliminar columnas "Unnamed" ---
    # Esto quita cualquier columna que no tenga título en el Excel
    df = df.loc[:, ~df.columns.str.contains('^Unnamed')]

    # Aplicar formatos seguros
    if 'franquicia' in df.columns:
        df['franquicia'] = df['franquicia'].apply(lambda x: str(int(x)) if isinstance(x, float) and x.is_integer() else (str(x) if pd.notnull(x) else None))

    for col in ['vistoA', 'minimoHistorico']:
        if col in df.columns:
            df[col] = df[col].apply(format_precio_seguro)
    
    for col in df.columns:
        if pd.api.types.is_datetime64_any_dtype(df[col]) or "fecha" in col.lower():
            df[col] = df[col].apply(format_fecha_segura)

    # Limpieza de filas vacías y conversión de NaNs a None (null en JSON)
    df = df.dropna(how='all')
    datos = df.astype(object).where(pd.notnull(df), None).to_dict(orient="records")
    datos = limpiar_valores_nulos(datos)

    os.makedirs(os.path.dirname(archivo_json), exist_ok=True)
    with open(archivo_json, 'w', encoding='utf-8') as f:
        json.dump(datos, f, ensure_ascii=False, indent=4, allow_nan=False)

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
hoja = "MONITORIZACION"
json_output = os.path.join(APP_DIR, "BBDD", "BBDD_monitorizacion.json")

# Ejecución única
excel_a_json(excel_input, hoja, json_output)
print(f"¡Éxito! El archivo {json_output} se ha generado.")
print("- Fechas formateadas y columnas vacías eliminadas.")
print(f"¡Éxito! Archivo {json_output} generado con precios formateados (ej. '16,55€').")


