import express from 'express';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT) || 3000;
const dataUrl = process.env.DATA_URL || '';
const dataShape = process.env.DATA_SHAPE || '';

const app = express();
app.use(express.static(path.join(here, 'site')));

/* Find the first array in a nested payload: { feed: { entry: [...] } }. */
function findArray(value, depth = 0) {
  if (Array.isArray(value)) return value;
  if (depth >= 4 || !value || typeof value !== 'object') return null;
  for (const child of Object.values(value)) {
    const found = findArray(child, depth + 1);
    if (found) return found;
  }
  return null;
}

/* Apple's entries -> flat rows the pages can render. */
function shapeItunes(entries) {
  return entries.map((entry) => ({
    track: entry['im:name']?.label ?? '',
    artist: entry['im:artist']?.label ?? '',
    album: entry['im:collection']?.['im:name']?.label ?? '',
    genre: entry.category?.attributes?.label ?? '',
    price: entry['im:price']?.label ?? '',
    released: entry['im:releaseDate']?.label?.slice(0, 10) ?? '',
    artwork: entry['im:image']?.at(-1)?.label ?? '',
    link: entry.link?.[0]?.attributes?.href ?? '',
  }));
}

function shape(payload) {
  if (!dataShape) return payload;
  const rows = Array.isArray(payload) ? payload : (findArray(payload) ?? []);
  return dataShape === 'itunes' ? shapeItunes(rows) : rows;
}

async function loadData() {
  if (dataUrl) {
    const res = await fetch(dataUrl, { signal: AbortSignal.timeout(10_000) }); // HTTP request to the feed
    if (!res.ok) throw new Error(`upstream answered ${res.status}`);            // 4xx/5xx
    return res.json();                                                          // parse the response body
  }
  const raw = await readFile(path.join(here, 'site', 'data.json'), 'utf8');     // read the local file
  return JSON.parse(raw);                                                       // parse the file
}

app.get('/api/data', async (req, res) => {
  try {
    res.json(shape(await loadData()));               // load, reshape, send
  } catch (err) {
    res.status(500).json({ error: err.message });    // send the error as JSON
  }
});

app.listen(port, () => {
  console.log(`http://localhost:${port}  (table: /table.html, gallery: /gallery.html)`);
  console.log(dataUrl ? `data source: ${dataUrl}` : 'data source: site/data.json');
});
