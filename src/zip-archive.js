import JSZip from 'jszip';
import { GML_EXT, IMAGE_EXT, joinPath, dirOf, isAbsoluteUrl } from './file-paths.js';

/**
 * Read supported ZIP entries with their archive paths and lazy readers. Image
 * entries are not decompressed until the caller asks for them.
 */
async function readFileBytes(file, onProgress) {
  if (!file.stream) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    onProgress(1);
    return bytes;
  }
  const reader = file.stream().getReader();
  const chunks = [];
  let loaded = 0;
  onProgress(0);
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.byteLength;
    if (file.size > 0) onProgress(Math.min(loaded / file.size, 1));
  }
  const bytes = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  onProgress(1);
  return bytes;
}

export async function readZipEntries(file, onProgress = () => {}) {
  const zip = await JSZip.loadAsync(await readFileBytes(file, onProgress));
  const entries = [];

  for (const entry of Object.values(zip.files)) {
    if (entry.dir) continue;
    const path = entry.name.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!GML_EXT.test(path) && !IMAGE_EXT.test(path)) continue;
    entries.push({
      path,
      file: {
        name: path.split('/').pop(),
        text: (progress = () => {}) => entry.async('string', ({ percent }) => progress(percent / 100)),
      },
      load: (progress = () => {}) =>
        entry.async('uint8array', ({ percent }) => progress(percent / 100)).then((data) => new Blob([data])),
    });
  }

  if (!entries.length) throw new Error('The ZIP archive contains no supported CityGML or texture files.');
  return entries;
}

/** Resolve texture URIs within one archive, relative to a model's path. */
export function archiveTextureSource(entries, modelPath) {
  const byPath = new Map();
  const byName = new Map();
  for (const entry of entries) {
    if (!IMAGE_EXT.test(entry.file.name)) continue;
    const key = entry.path.toLowerCase();
    byPath.set(key, entry);
    const name = key.split('/').pop();
    if (!byName.has(name)) byName.set(name, entry);
  }
  return (uri) => {
    if (isAbsoluteUrl(uri)) return { url: uri };
    const rel = joinPath(dirOf(modelPath), uri).toLowerCase();
    const entry = byPath.get(rel) || byName.get(rel.split('/').pop());
    return entry ? { file: entry.load } : null;
  };
}
