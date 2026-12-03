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

| Prueba | Qué hay que hacer | Premio |
|---|---|---|
| 1 · La canción | De 1 a 9 canciones al azar (se elige antes de empezar; 4 por defecto). Suenan 15 s de cada una, del 0:30 al 0:45. Cuenta atrás de 2 s, botón gigante de STOP, escribes título o artista. Vale si **alguna palabra** coincide (sin importar tildes, con erratas pequeñas). Si fallas, la canción sigue. "No la sabemos" → se pierde el punto. 1 punto al que elijáis (J1/J2) |
| 2 · Dos pistas | 12 palabras sencillas, contador objetivo (1–12), ✓/✗ por palabra, 90 s, 3 rondas. Al llegar al objetivo (o al no poder llegar) pide **confirmar** o **rectificar**. 1 punto al jugador de la ronda si gana |
| 3 · Memoria | Dos turnos: primero J1 entero y luego J2, cada uno con su temática. 9 tarjetas que se ven 10 s; luego hay que tocar dónde está cada palabra. Un fallo enseña la tarjeta 2 s y la racha vuelve a 0. 90 s por turno. | Segundos de rosco = mejor racha (5 seguidas = 5 s); las 9 = 15 s |
| Final · El rosco | Un rosco por jugador (A–Z sin K ni W; en Ñ, Q, X e Y pone "Empieza por" o "Contiene" según la palabra). 10 fáciles, 12 normales y 3 difíciles. Aciertas y sigues; fallas o pasas y le toca al otro. | En la partida completa: 150 s + 15 s por punto + los segundos de memoria. Suelto (desde el inicio): 3:30 cada uno, sin puntuación |

### Dificultad del rosco (se elige antes de empezar)

| Dificultad | Fáciles | Normales | Difíciles | Rarísimas |
|---|---|---|---|---|
| Muy fácil | 20 | 5 | – | – |
| Fácil | 15 | 10 | – | – |
| Estándar | 10 | 12 | 3 | – |
| Difícil | 8 | 7 | 10 | – |
| Tryharder | – | 8 | 15 | 2 |
| Concursante | – | 5 | 15 | 5 |
| Personalizado | lo que queráis (tienen que sumar 25) | | | |

Al acabar el rosco se ven **todas las palabras** de los dos jugadores (acertadas, falladas y sin responder) con su significado, y se puede **guardar el rosco en JSON**.
Las falladas y sin responder van a **📚 Palabras para repasar** (desde el inicio): buscar, ordenar, quitar, exportar la lista a JSON o exportar el diccionario entero del rosco.

- Las respuestas se aceptan **con o sin tilde**, con **erratas** (b/v, h, ll/y, c/z/s, g/j, letras cambiadas…) y con **sinónimos** cuando los hay.
- Si la app se equivoca: en el rosco hay **"Dar por buena"** (y esa respuesta se acepta ya siempre) y al final puedes tocar cualquier letra para corregirla; en canciones hay **"Era correcta"**; el marcador se ajusta tocándolo.
- Las palabras y canciones ya jugadas no se repiten hasta que se agotan.
- **Ajustes** (⚙): nombres, tiempos, segundos extra por punto, canciones del móvil y qué carpetas de música entran.
- Añadir `?silencio` a la dirección quita todo el sonido.

## Para afinar el contenido (en el PC)

- Palabras del rosco: `tools/words/rosco_*.json` (`w` palabra, `d` definición, `lvl` 1 fácil / 2 normal / 3 difícil / 4 rarísima, `s` otras respuestas válidas). Las difíciles y rarísimas añadidas después están en `rosco_extra_*.json`.
- Dos pistas: `tools/words/pistas.json` · Memoria: `tools/words/memoria.json`.
- Después de editar: `python -I tools/build_words.py` (comprueba y copia a `app/data/`), y sube los cambios: GitHub Pages se actualiza solo y el móvil coge la versión nueva al abrir la app.
- Canciones nuevas en `E:\`: `python -I tools/make_clips.py` (solo recorta las que falten y borra los recortes que ya no se usan; los originales no se tocan) y luego `python -I tools/make_zip.py` para rehacer `canciones.zip`. Con `--dry-run` enseña qué canciones entrarían sin recortar nada.
- Artistas de los que solo entran algunas canciones (El Último de la Fila, Camela…): `tools/songs_filter.json`.
- La dificultad se comprobó con la lista de frecuencias de [FrequencyWords](https://github.com/hermitdave/FrequencyWords) (subtítulos en español, CC BY-SA 4.0). No está en el repo; para usar `tools/freq.py` descárgala en `tools/freq/es_50k.txt` desde `content/2018/es/es_50k.txt` de ese repositorio.
