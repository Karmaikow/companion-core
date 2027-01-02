/**
 * Prepara um .GLB de estrutura (Tripo) para o mapa: gira, centra em x e z, põe o pé em y = 0, reduz os triângulos e deixa a
 * textura em WebP de 1024 px. Uso: node scripts/preparar-estrutura.mjs <entrada.glb> <saida.glb> [triangulos=5000] [graus=0]
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, flatten, prune, simplify, textureCompress, transformMesh, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const [src, out, want = '5000', deg = '0'] = process.argv.slice(2);
if (!src || !out) throw new Error('uso: node scripts/preparar-estrutura.mjs <entrada.glb> <saida.glb> [triangulos] [graus]');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS), doc = await io.read(src);
const prims = () => doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives());
const count = () => prims().reduce((s, p) => s + p.getIndices().getCount() / 3, 0);
await MeshoptSimplifier.ready;
await doc.transform(flatten(), weld());
for (let i = 0; i < 3 && count() > want * 1.05; i++) await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: want / count(), error: 0.02 }));
const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
const nodes = doc.getRoot().listNodes().filter((n) => n.getMesh());
for (const n of nodes) { transformMesh(n.getMesh(), n.getMatrix()); transformMesh(n.getMesh(), [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); n.setMatrix([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); }
const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
for (const p of prims()) { const A = p.getAttribute('POSITION'), m = A.getMin([]), M = A.getMax([]); for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], m[i]); hi[i] = Math.max(hi[i], M[i]); } }
for (const n of nodes) transformMesh(n.getMesh(), [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -(lo[0] + hi[0]) / 2, -lo[1], -(lo[2] + hi[2]) / 2, 1]);
await doc.transform(textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: 82 }), prune(), dedup());
await io.write(out, doc);
const h = hi[1] - lo[1];
console.log(out.split(/[\\/]/).pop(), Math.round(count()) + ' tri', 'largura/altura ' + ((hi[0] - lo[0]) / h).toFixed(2), 'fundo/altura ' + ((hi[2] - lo[2]) / h).toFixed(2));
