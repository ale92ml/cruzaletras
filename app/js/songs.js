// De dónde salen las canciones:
//   1) "local": guardadas en este móvil (IndexedDB), importadas una vez desde canciones.zip
//   2) "server": servidas por el PC (Jugar.bat) en data/songs.json + clips/
const DB_NAME = 'cruzaletras-canciones';
const META = 'meta';
const CLIPS = 'clips';

let dbPromise = null;
function db() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains(META)) d.createObjectStore(META);
        if (!d.objectStoreNames.contains(CLIPS)) d.createObjectStore(CLIPS);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => { dbPromise = null; reject(req.error); };
    });
  }
  return dbPromise;
}

function reqP(req) {
  return new Promise((resolve, reject) => { req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });
}
function txDone(tx) {
  return new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error || new Error('Transacción abortada')); });
}

async function getLocalCatalog() {
  try {
    const d = await db();
    return (await reqP(d.transaction(META).objectStore(META).get('catalog'))) || null;
  } catch {
    return null;
  }
}

let catalogPromise = null;
/** Devuelve { source: 'local'|'server', songs: [...] } o null si no hay canciones. */
export function loadCatalog() {
  if (!catalogPromise) {
    catalogPromise = (async () => {
      const local = await getLocalCatalog();
      if (local && local.songs && local.songs.length) return { source: 'local', songs: local.songs };
      try {
        const r = await fetch('data/songs.json', { cache: 'no-cache' });
        if (r.ok) {
          const j = await r.json();
          if (j.songs && j.songs.length) return { source: 'server', songs: j.songs };
        }
      } catch { /* sin PC */ }
      return null;
    })();
  }
  return catalogPromise;
}

/** URL reproducible para una canción. Si es local, crea una URL de objeto (hay que liberarla con revoke()). */
export async function clipURL(source, song) {
  if (source === 'server') return `clips/${song.id}.mp3`;
  const d = await db();
  const blob = await reqP(d.transaction(CLIPS).objectStore(CLIPS).get(song.id));
  if (!blob) throw new Error('Canción no encontrada en el móvil');
  return URL.createObjectURL(blob);
}
export function revoke(url) { if (url && url.startsWith('blob:')) URL.revokeObjectURL(url); }

export async function clearLocal() {
  const d = await db();
  const tx = d.transaction([META, CLIPS], 'readwrite');
  tx.objectStore(META).clear();
  tx.objectStore(CLIPS).clear();
  await txDone(tx);
  catalogPromise = null;
}

export async function localCount() {
  const c = await getLocalCatalog();
  return c && c.songs ? c.songs.length : 0;
}

// ---------------- Importar canciones.zip ----------------
// Lector de ZIP mínimo que lee trozo a trozo (no carga el archivo entero en memoria).

const u16 = (v, o) => v.getUint16(o, true);
const u32 = (v, o) => v.getUint32(o, true);
async function view(file, start, end) { return new DataView(await file.slice(start, end).arrayBuffer()); }

async function readEntries(file) {
  const tailLen = Math.min(file.size, 65557);
  const tail = await view(file, file.size - tailLen, file.size);
  let eocd = -1;
  for (let i = tail.byteLength - 22; i >= 0; i--) {
    if (u32(tail, i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Esto no parece un archivo .zip');
  const count = u16(tail, eocd + 10);
  const cdSize = u32(tail, eocd + 12);
  const cdOffset = u32(tail, eocd + 16);
  const cd = await view(file, cdOffset, cdOffset + cdSize);
  const dec = new TextDecoder();
  const entries = [];
  let p = 0;
  for (let i = 0; i < count && p + 46 <= cd.byteLength; i++) {
    if (u32(cd, p) !== 0x02014b50) throw new Error('ZIP dañado');
    const method = u16(cd, p + 10);
    const compSize = u32(cd, p + 20);
    const nameLen = u16(cd, p + 28);
    const extraLen = u16(cd, p + 30);
    const commentLen = u16(cd, p + 32);
    const localOffset = u32(cd, p + 42);
    const name = dec.decode(new Uint8Array(cd.buffer, cd.byteOffset + p + 46, nameLen)).replace(/\\/g, '/');
    entries.push({ name, method, compSize, localOffset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

async function entryBlob(file, e, type) {
  const lh = await view(file, e.localOffset, e.localOffset + 30);
  if (u32(lh, 0) !== 0x04034b50) throw new Error(`ZIP dañado en ${e.name}`);
  const start = e.localOffset + 30 + u16(lh, 26) + u16(lh, 28);
  const raw = file.slice(start, start + e.compSize);
  if (e.method === 0) return new Blob([raw], { type });
  if (e.method === 8 && 'DecompressionStream' in window) {
    const stream = raw.stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Blob([await new Response(stream).arrayBuffer()], { type });
  }
  throw new Error('Este .zip usa una compresión que el navegador no entiende');
}

/**
 * Importa canciones.zip (songs.json + clips/<id>.mp3) a este móvil.
 * onProgress(hechas, total)
 */
export async function importZip(file, onProgress = () => {}) {
  const entries = await readEntries(file);
  const catEntry = entries.find((e) => /(^|\/)songs\.json$/i.test(e.name));
  if (!catEntry) throw new Error('El .zip no tiene songs.json. Usa el canciones.zip que genera tools/make_zip.py');
  const catalog = JSON.parse(await (await entryBlob(file, catEntry, 'application/json')).text());
  const byId = new Map(entries.filter((e) => /\.mp3$/i.test(e.name)).map((e) => [e.name.split('/').pop().replace(/\.mp3$/i, ''), e]));
  const songs = (catalog.songs || []).filter((s) => byId.has(s.id));
  if (!songs.length) throw new Error('No hay canciones dentro del .zip');

  try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch { /* */ }
  await clearLocal();
  const d = await db();
  const BATCH = 40;
  for (let i = 0; i < songs.length; i += BATCH) {
    const chunk = songs.slice(i, i + BATCH);
    const blobs = [];
    for (const s of chunk) blobs.push(await entryBlob(file, byId.get(s.id), 'audio/mpeg'));
    const tx = d.transaction(CLIPS, 'readwrite');
    chunk.forEach((s, k) => tx.objectStore(CLIPS).put(blobs[k], s.id));
    await txDone(tx);
    onProgress(Math.min(i + BATCH, songs.length), songs.length);
  }
  const tx = d.transaction(META, 'readwrite');
  tx.objectStore(META).put({ songs: songs.map(({ id, t, a, c }) => ({ id, t, a, c })), importedAt: Date.now() }, 'catalog');
  await txDone(tx);
  catalogPromise = null;
  return songs.length;
}
