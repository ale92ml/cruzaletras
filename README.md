# CruzaLetras

Juego de concurso para dos (J1 y J2) en el móvil: **La canción → Dos pistas → Memoria → El rosco**.

**Jugar:** https://ale92ml.github.io/cruzaletras/

## Instalar en el móvil

1. Abre https://ale92ml.github.io/cruzaletras/ en el móvil.
   - **Android (Chrome):** pulsa el botón amarillo **"⬇ Instalar la app en el móvil"** (o menú ⋮ → *Instalar aplicación*).
   - **iPhone (Safari):** botón Compartir → **Añadir a pantalla de inicio**.
2. Abre la app desde el icono que se ha creado.
3. **Canciones (solo la primera vez):** copia `canciones.zip` al móvil (cable USB, Google Drive, AirDrop…) y dentro de la app ve a
   **⚙ Ajustes → Canciones → Cargar canciones.zip**. Se guardan en el móvil y ya no hace falta el PC ni internet.
   En iPhone, hazlo desde la app instalada (no desde Safari), porque cada una tiene su propio almacenamiento.
   Cuando termine puedes borrar el `.zip` del móvil.

Las canciones **no están en GitHub** (tienen derechos de autor): `canciones.zip` se genera en el PC y solo vive en tu móvil.

### Alternativa: jugar desde el PC por Wi-Fi
Doble clic en **`Jugar.bat`** y abre en el móvil la dirección que aparece (p. ej. `http://192.168.1.X:8080`).
La primera vez Windows puede preguntar por el firewall: marca **Redes privadas**.

## Las pruebas

| Prueba | Qué hay que hacer | Punto |
|---|---|---|
| 1 · La canción | 4 canciones al azar (15 s). Cuenta atrás de 3 s, botón gigante de STOP, escribes título o artista. Vale si **alguna palabra** coincide (sin importar tildes, con erratas pequeñas). Si fallas, la canción sigue. "No la sabemos" → se pierde el punto. | Al que elijáis (J1/J2) |
| 2 · Dos pistas | 12 palabras sencillas, contador objetivo (1–12), ✓/✗ por palabra, 90 s, 3 rondas. Al llegar al objetivo (o al no poder llegar) pide **confirmar** o **rectificar**. | Al jugador de la ronda si gana |
| 3 · Memoria | 9 tarjetas de una misma temática; se ven 10 s, luego hay que tocar dónde está cada palabra. Un fallo enseña la tarjeta 2 s y se reinicia todo. 90 s. | Al que juega si lo completa |
| Final · El rosco | Un rosco por jugador (A–Z sin K ni W; Ñ, Q, X e Y = "contiene"). 10 fáciles, 12 normales y 3 difíciles. Aciertas y sigues; fallas o pasas y le toca al otro. | Cada punto anterior = +10 s de rosco |

- Las respuestas se aceptan **con o sin tilde**, con **erratas** (b/v, h, ll/y, c/z/s, g/j, letras cambiadas…) y con **sinónimos** cuando los hay.
- Si la app se equivoca: en el rosco hay **"Dar por buena"** y al final puedes tocar cualquier letra para corregirla; en canciones hay **"Era correcta"**; el marcador se ajusta tocándolo.
- Las palabras y canciones ya jugadas no se repiten hasta que se agotan.
- **Ajustes** (⚙): nombres, tiempos, segundos extra por punto, canciones del móvil y qué carpetas de música entran.
- Añadir `?silencio` a la dirección quita todo el sonido.

## Para afinar el contenido (en el PC)

- Palabras del rosco: `tools/words/rosco_*.json` (`w` palabra, `d` definición, `lvl` 1 fácil / 2 normal / 3 difícil, `s` otras respuestas válidas).
- Dos pistas: `tools/words/pistas.json` · Memoria: `tools/words/memoria.json`.
- Después de editar: `python -I tools/build_words.py` (comprueba y copia a `app/data/`), y sube los cambios: GitHub Pages se actualiza solo y el móvil coge la versión nueva al abrir la app.
- Canciones nuevas en `E:\`: `python -I tools/make_clips.py` (solo recorta las que falten; los originales no se tocan) y luego `python -I tools/make_zip.py` para rehacer `canciones.zip`.
- La dificultad se comprobó con la lista de frecuencias de [FrequencyWords](https://github.com/hermitdave/FrequencyWords) (subtítulos en español, CC BY-SA 4.0). No está en el repo; para usar `tools/freq.py` descárgala en `tools/freq/es_50k.txt` desde `content/2018/es/es_50k.txt` de ese repositorio.
