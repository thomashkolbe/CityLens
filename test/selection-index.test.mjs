import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { acceleratedRaycast, computeBoundsTree } from 'three-mesh-bvh';
import { Viewer } from '../src/viewer.js';
import { indexTrianglesByObject } from '../src/selection-index.js';

test('indexes triangles by object without changing bucket triangle order', () => {
  const model = {
    objects: [{ index: 0 }, { index: 1 }, { index: 2 }],
    buckets: [
      { triObject: Int32Array.from([1, -1, 0, 1]) },
      { triObject: Int32Array.from([2, 0, 1]) },
    ],
  };
  indexTrianglesByObject(model);

  const { offsets, buckets, triangles } = model.triangleObjectIndex;
  assert.deepEqual([...offsets], [0, 2, 5, 6]);
  assert.deepEqual([...buckets], [0, 1, 0, 0, 1, 1]);
  assert.deepEqual([...triangles], [2, 1, 0, 3, 2, 0]);

  for (const object of [0, 1, 2]) {
    const selected = [];
    for (let i = offsets[object]; i < offsets[object + 1]; i++) {
      selected.push([buckets[i], triangles[i], model.buckets[buckets[i]].triObject[triangles[i]]]);
    }
    assert.ok(selected.every(([, , actual]) => actual === object));
  }
});

test('highlight visits only triangles belonging to the selected objects', () => {
  const model = {
    objects: [{ index: 0 }, { index: 1 }],
    buckets: [
      { triObject: Int32Array.from([0, 1, 0]), app: null },
      { triObject: Int32Array.from([1, 0]), app: null },
    ],
  };
  indexTrianglesByObject(model);
  model.group = new THREE.Group();
  const viewer = Object.create(Viewer.prototype);
  viewer.highlightGroup = new THREE.Group();
  viewer.clearHighlight = () => viewer.highlightGroup.clear();
  viewer.requestRender = () => {};
  viewer.xray = false;
  viewer.clipEnabled = false;
  viewer.planesFor = () => null;
  model.meshes = model.buckets.map((bucket, index) => {
    const positions = new Float32Array(bucket.triObject.length * 9);
    for (let t = 0; t < bucket.triObject.length; t++) positions.fill(index * 100 + t, t * 9, t * 9 + 9);
    const mesh = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(positions, 3)));
    mesh.visible = true;
    return { mesh, bucket };
  });

  const box = viewer.highlight(model, new Set([0]));
  const positions = viewer.highlightGroup.children[0].geometry.attributes.position.array;
  assert.equal(positions.length, 27);
  assert.deepEqual([...positions.slice(0, 9)], Array(9).fill(0));
  assert.deepEqual([...positions.slice(9, 18)], Array(9).fill(2));
  assert.deepEqual([...positions.slice(18)], Array(9).fill(101));
  assert.equal(box.isEmpty(), false);
  assert.equal(viewer.highlightGroup.children.length, 1);

  model.meshes[1].mesh.visible = false;
  viewer.highlight(model, new Set([0, 1]));
  const visiblePositions = viewer.highlightGroup.children[0].geometry.attributes.position.array;
  assert.equal(visiblePositions.length, 27);
  assert.ok([...visiblePositions].every((value) => value < 100));
});

test('handles objects without triangles and models without geometry', () => {
  const model = { objects: [{ index: 0 }, { index: 1 }], buckets: [{ triObject: new Int32Array() }] };
  indexTrianglesByObject(model);
  assert.deepEqual([...model.triangleObjectIndex.offsets], [0, 0, 0]);
  assert.equal(model.triangleObjectIndex.triangles.length, 0);
});

test('picks original triangles through the BVH and applies world transforms', () => {
  const positions = new Float32Array([
    -1, -1, 0, 1, -1, 0, 0, 1, 0,
    -1, -1, 2, 1, -1, 2, 0, 1, 2,
  ]);
  const model = { band: null, group: new THREE.Group() };
  model.group.position.x = 2;
  const bucket = { perm: Int32Array.from([1, 0]) };
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
  model.group.add(mesh);

  const pickGeometry = new THREE.BufferGeometry();
  pickGeometry.setAttribute('position', geometry.attributes.position);
  pickGeometry.computeBoundsTree = computeBoundsTree;
  pickGeometry.computeBoundsTree({ indirect: true });
  const pickMesh = new THREE.Mesh(pickGeometry, new THREE.MeshBasicMaterial());
  pickMesh.raycast = acceleratedRaycast;
  model.meshes = [{ mesh, pickMesh, bucket }];

  const viewer = Object.create(Viewer.prototype);
  viewer.renderer = { domElement: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }) } };
  viewer.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
  viewer.camera.position.set(2, 0, 10);
  viewer.camera.lookAt(2, 0, 0);
  viewer.camera.updateMatrixWorld(true);
  viewer.raycaster = new THREE.Raycaster();
  viewer.models = [model];
  viewer.clipEnabled = true;
  viewer.clipPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0);

  const hit = viewer.pick(50, 50);
  assert.equal(hit.bucket, bucket);
  assert.equal(hit.faceIndex, 0);
  assert.ok(hit.point.distanceTo(new THREE.Vector3(0, 0, 0)) < 1e-6);

  delete pickGeometry.boundsTree;
  const fallbackHit = viewer.pick(50, 50);
  assert.equal(fallbackHit.bucket, bucket);
  assert.equal(fallbackHit.faceIndex, hit.faceIndex);
  assert.ok(fallbackHit.point.distanceTo(hit.point) < 1e-6);
});
