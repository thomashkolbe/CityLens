import JSZip from 'jszip';
import { GML_EXT, IMAGE_EXT, joinPath, dirOf, isAbsoluteUrl } from './file-paths.js';

/**
 * Read supported ZIP entries with their archive paths and lazy readers. Image
 * entries are not decompressed until the caller asks for them.
 */
export async function readZipEntries(file) {
  const zip = await JSZip.loadAsync(file);
  const entries = [];

  for (const entry of Object.values(zip.files)) {
    if (entry.dir) continue;
    const path = entry.name.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!GML_EXT.test(path) && !IMAGE_EXT.test(path)) continue;
    entries.push({
      path,
      file: {
        name: path.split('/').pop(),
        text: () => entry.async('string'),
      },
      load: () => entry.async('uint8array').then((data) => new Blob([data])),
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
