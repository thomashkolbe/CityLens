export const GML_EXT = /\.(gml|xml|citygml)$/i;
export const IMAGE_EXT = /\.(png|jpe?g|gif|webp|bmp|avif|tiff?)$/i;
export const ZIP_EXT = /\.zip$/i;

/** Resolve a URI against a directory path, folding '.' and '..'. */
export function joinPath(dir, uri) {
  let u = uri.replace(/\\/g, '/');
  try { u = decodeURIComponent(u); } catch { /* a literal '%': keep as written */ }
  const parts = [];
  for (const seg of (u.startsWith('/') ? u : dir + u).split('/')) {
    if (seg === '..') parts.pop();
    else if (seg && seg !== '.') parts.push(seg);
  }
  return parts.join('/');
}

export const dirOf = (path) => path.slice(0, path.lastIndexOf('/') + 1);
export const isAbsoluteUrl = (uri) => /^(https?:|data:|blob:)/i.test(uri);
