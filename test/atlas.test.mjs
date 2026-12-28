import test from 'node:test';
import assert from 'node:assert/strict';
import { packAtlas } from '../src/atlas.js';

test('texture atlas packing reports progress across image batches', async () => {
  const previous = globalThis.document;
  globalThis.document = {
    createElement: () => ({
      getContext: () => ({ drawImage() {} }),
    }),
  };
  try {
    const progress = [];
    const bitmaps = Array.from({ length: 33 }, () => ({ width: 16, height: 16 }));
    const { pages, tiles } = await packAtlas(bitmaps, 128, (value) => progress.push(value));

    assert.equal(tiles.size, bitmaps.length);
    assert.ok(pages.length > 0);
    assert.ok(progress.length >= 2);
    assert.equal(progress.at(-1), 1);
    assert.ok(progress.every((value, i) => value > 0 && value <= 1 && (!i || value >= progress[i - 1])));
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
});
