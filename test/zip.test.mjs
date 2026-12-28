import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { readZipEntries, archiveTextureSource } from '../src/zip-archive.js';
import { GML_EXT, IMAGE_EXT, joinPath, dirOf } from '../src/file-paths.js';

test('ZIP entries preserve subfolders and read GML and textures on demand', async () => {
  const zip = new JSZip();
  zip.file('models/building.gml', '<CityModel />');
  zip.file('models/nested/texture.png', new Uint8Array([1, 2, 3]));
  zip.file('appearance/other.jpg', new Uint8Array([4, 5]));
  zip.file('notes.txt', 'not a supported input');
  zip.file('empty/', '');
  const data = await zip.generateAsync({ type: 'uint8array' });

  const archiveProgress = [];
  const entries = await readZipEntries(new File([data], 'test.zip'), (value) => archiveProgress.push(value));
  assert.equal(archiveProgress[0], 0);
  assert.equal(archiveProgress.at(-1), 1);
  assert.deepEqual(entries.map((entry) => entry.path), [
    'models/building.gml',
    'models/nested/texture.png',
    'appearance/other.jpg',
  ]);
  const entryProgress = [];
  assert.equal(await entries[0].file.text((value) => entryProgress.push(value)), '<CityModel />');
  assert.equal(entryProgress.at(-1), 1);
  assert.equal(joinPath(dirOf('models/building.gml'), '../appearance/other.jpg'), 'appearance/other.jpg');
  assert.equal(joinPath('models/nested/', 'texture.png'), 'models/nested/texture.png');

  const blob = await entries[1].load();
  assert.ok(blob instanceof Blob);
  assert.deepEqual([...new Uint8Array(await blob.arrayBuffer())], [1, 2, 3]);
});

test('ZIP reader rejects archives without supported files', async () => {
  const zip = new JSZip();
  zip.file('readme.txt', 'nothing to view');
  const data = await zip.generateAsync({ type: 'uint8array' });
  const file = new File([data], 'test.zip');
  await assert.rejects(readZipEntries(file), /contains no supported CityGML or texture files/);
});

test('archive textures resolve relative to each model without mixing folders', async () => {
  const zip = new JSZip();
  zip.file('models/building.gml', '<CityModel />');
  zip.file('models/textures/shared.png', new Uint8Array([1]));
  zip.file('other/textures/shared.png', new Uint8Array([2]));
  const entries = await readZipEntries(new File([await zip.generateAsync({ type: 'uint8array' })], 'test.zip'));
  const resolve = archiveTextureSource(entries, 'models/building.gml');

  assert.equal(joinPath(dirOf('models/building.gml'), '../appearance/other.jpg'), 'appearance/other.jpg');
  assert.deepEqual([...new Uint8Array(await (await resolve('textures/shared.png').file()).arrayBuffer())], [1]);
  assert.deepEqual([...new Uint8Array(await (await resolve('../other/textures/shared.png').file()).arrayBuffer())], [2]);
  assert.equal(resolve('https://example.com/texture.png').url, 'https://example.com/texture.png');
  assert.equal(resolve('missing.png'), null);
});
