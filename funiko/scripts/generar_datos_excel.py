# Es el ejecutable principal que llama a los otros dos que generan las BBDD de comprados y monitorizados.
# Se ejecuta asi desde la raiz: python3 funiko/scripts/generar_datos_excel.py
# (O desde dentro de funiko/scripts: python3 generar_datos_excel.py)

import os
import subprocess
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))

def ejecutar_script(nombre_archivo):
    ruta_script = os.path.join(SCRIPT_DIR, nombre_archivo)
    print(f"--- Iniciando: {nombre_archivo} ---")
    try:
        # Ejecuta el script y espera a que termine
        subprocess.run([sys.executable, ruta_script], check=True)
        print(f"--- Finalizado con éxito: {nombre_archivo} ---\n")
    except subprocess.CalledProcessError as e:
        print(f"Error al ejecutar {nombre_archivo}: {e}")
    except FileNotFoundError:
        print(f"Error: No se encontró el archivo {ruta_script}")

if __name__ == "__main__":
    # Lista de scripts a ejecutar
    scripts = [
        "exportar_comprados.py",
        "exportar_monitorizacion.py"
    ]
    
    for script in scripts:
        ejecutar_script(script)
