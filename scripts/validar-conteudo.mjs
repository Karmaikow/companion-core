// Confere os catálogos publicados: cada drop, habilidade e bioma citado existe? Algum valor está fora da faixa?
// Só lê (rota pública /api/catalog). Uso: npm run conteudo   ou   npm run conteudo -- http://outro-endereco
import { build } from 'esbuild';

const r = await build({ entryPoints: ['shared/rules/index.ts'], bundle: true, format: 'esm', platform: 'node', write: false });
const { DEFAULT_CREATURES, DEFAULT_ITEMS, DEFAULT_SKILLS, MATERIALS, findItem, sanitizeCreature, sanitizeItem } = await import('data:text/javascript;base64,' + Buffer.from(r.outputFiles[0].text).toString('base64'));

const base = process.argv[2] ?? 'https://companion-core-two.vercel.app';
const load = async (t) => {
  const r = await fetch(`${base}/api/catalog?t=${t}`);
  if (!r.ok) throw new Error(`catálogo ${t}: HTTP ${r.status}`);
  return r.json();
};
const [creatures, items, skills, biomes] = await Promise.all(['creatures', 'items', 'skills', 'biomes'].map(load));

const erros = [], avisos = [];
const row = (r) => ({ ...r.data, slug: r.slug, name: r.name });
const defs = creatures.map((r) => sanitizeCreature(row(r)) ?? (erros.push(`criatura "${r.slug}": formato inválido, o jogo ignora`), null)).filter(Boolean);
const catalog = items.map((r) => sanitizeItem(row(r)) ?? (erros.push(`item "${r.slug}": formato inválido, o jogo ignora`), null)).filter(Boolean);
const known = [...catalog, ...DEFAULT_ITEMS.filter((d) => !catalog.some((i) => i.slug === d.slug))];
const skillSlugs = new Set([...skills, ...DEFAULT_SKILLS].map((s) => s.slug));
const biomeSlugs = new Set(biomes.map((b) => b.slug));
const material = (n) => n in MATERIALS || Object.values(MATERIALS).some((m) => m.name.toLowerCase() === n.toLowerCase());

for (const c of defs) {
  for (const d of c.drops) if (!findItem(d.item, known) && !material(d.item)) avisos.push(`criatura "${c.slug}": o drop "${d.item}" não é um item do catálogo (vira material solto)`);
  for (const s of c.skills) if (!skillSlugs.has(s.slug)) erros.push(`criatura "${c.slug}": a habilidade "${s.slug}" não existe`);
  for (const b of c.biomes) if (!biomeSlugs.has(b.slug)) avisos.push(`criatura "${c.slug}": o bioma "${b.slug}" não está publicado`);
}
const porEfeito = new Map();
for (const s of skills) { const v = s.data?.vfx?.catalogue; if (v) porEfeito.set(v, [...(porEfeito.get(v) ?? []), s.name]); }
for (const [v, nomes] of porEfeito) if (nomes.length > 1) avisos.push(`efeito "${v}" repetido em: ${nomes.join(', ')}`);

console.log(`Publicado: ${creatures.length} criaturas (+${DEFAULT_CREATURES.length} de fábrica), ${items.length} itens, ${skills.length} habilidades, ${biomes.length} biomas`);
for (const e of erros) console.log('ERRO   ' + e);
for (const a of avisos) console.log('aviso  ' + a);
console.log(`${erros.length} erro(s), ${avisos.length} aviso(s)`);
process.exitCode = erros.length ? 1 : 0;
