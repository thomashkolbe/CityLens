/** Builds a CSR index from CityGML object index to triangle references in all buckets. */
export function indexTrianglesByObject(model) {
  const offsets = new Int32Array(model.objects.length + 1);
  let total = 0;
  for (const bucket of model.buckets) {
    for (const object of bucket.triObject) {
      if (object >= 0) {
        offsets[object + 1]++;
        total++;
      }
    }
  }
  for (let i = 1; i < offsets.length; i++) offsets[i] += offsets[i - 1];

  const buckets = new Uint32Array(total);
  const triangles = new Int32Array(total);
  const cursor = offsets.slice();
  for (let b = 0; b < model.buckets.length; b++) {
    const bucket = model.buckets[b];
    for (let t = 0; t < bucket.triObject.length; t++) {
      const object = bucket.triObject[t];
      if (object < 0) continue;
      const at = cursor[object]++;
      buckets[at] = b;
      triangles[at] = t;
    }
  }
  model.triangleObjectIndex = { offsets, buckets, triangles };
}
