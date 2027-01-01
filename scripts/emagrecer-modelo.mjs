/**
 * Deixa leve um .GLB gerado (Tripo): menos triângulos, mesma textura, SEM compressão (o editor de rig não abre arquivo
 * comprimido). Uso: node scripts/emagrecer-modelo.mjs <entrada.glb> <saida.glb> [triangulos=20000]
 */
import { NodeIO } from '@gltf-transform/core';
import { dedup, prune, simplify, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';

const [src, out, want = '20000'] = process.argv.slice(2);
if (!src || !out) throw new Error('uso: node scripts/emagrecer-modelo.mjs <entrada.glb> <saida.glb> [triangulos]');
const io = new NodeIO(), doc = await io.read(src);
const count = () => doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).reduce((s, p) => s + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3, 0);
await MeshoptSimplifier.ready;
const before = count();
await doc.transform(weld());
// em duas passadas: uma redução muito grande de uma vez para antes de chegar na meta
for (let i = 0; i < 3 && count() > want * 1.05; i++) await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: want / count(), error: 0.02 }));
await doc.transform(prune(), dedup());
await io.write(out, doc);
console.log(`${before} → ${count()} triângulos`);
for (const t of doc.getRoot().listTextures()) console.log('textura', t.getMimeType(), t.getSize()?.join('×'));
