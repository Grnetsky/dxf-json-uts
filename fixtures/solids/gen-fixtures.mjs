/**
 * Builds the DXF fixtures of fixtures/solids/ from the original repo's tests.
 *
 * Each test file is copied to a temp dir with its imports pointed at the
 * original sources, `vitest` replaced by a no-op runner, and every
 * `new DxfArrayScanner(lines)` / `new DxfParser().parseSync(text)` input
 * captured. Captured inputs that are not full DXF files are wrapped in an
 * ENTITIES section. Results are written as fixtures/solids/<test>-<n>.dxf.
 *
 * Usage (from dxf-json-uts):
 *   node ../dxf-json/node_modules/vite-node/vite-node.mjs fixtures/solids/gen-fixtures.mjs
 */
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { basename, dirname, join, resolve } from 'path'
import { pathToFileURL } from 'url'
import { createHash } from 'crypto'

const here = import.meta.dirname
const orig = resolve(here, '../../../dxf-json/src/parser')

const TESTS = [
  { file: 'entities/surface/parser.test.ts', type: 'SURFACE' },
  { file: 'entities/surface/parser.adversarial.test.ts', type: 'SURFACE' },
  { file: 'entities/table/parser.test.ts', type: 'ACAD_TABLE' },
  { file: 'entities/table/parser.adversarial.test.ts', type: 'ACAD_TABLE' },
  { file: 'recordEnd.test.ts', type: null },
  { file: 'acdsData/acdsData.test.ts', type: null },
]
const MY_TYPES = /\n\s*(SURFACE|PLANESURFACE|NURBSURFACE|EXTRUDEDSURFACE|SWEPTSURFACE|REVOLVEDSURFACE|LOFTEDSURFACE|BODY|REGION|3DSOLID|ACAD_TABLE)\s*\r?\n/

const tmp = mkdtempSync(join(tmpdir(), 'solids-fixtures-'))
const captured = []
globalThis.__cap = { captured, type: null }

const vitestStub = `
const any = new Proxy(function () {}, { get: (t, k) => (k === 'then' ? undefined : any), apply: () => any })
const run = (fn, ...a) => { try { const r = fn(...a); if (r && r.catch) r.catch(() => {}) } catch {} }
export const describe = (n, fn) => run(fn)
describe.each = (xs) => (n, fn) => xs.forEach((x) => run(fn, ...(Array.isArray(x) ? x : [x])))
export const test = (n, fn) => run(fn)
test.each = (xs) => (n, fn) => xs.forEach((x) => run(fn, ...(Array.isArray(x) ? x : [x])))
test.skip = () => {}
export const it = test
export const expect = (v) => { if (typeof v === 'function') run(v); return any }
export const beforeEach = () => {}
export const afterEach = () => {}
export const vi = any
`
writeFileSync(join(tmp, 'vitest.mjs'), vitestStub)

const capCode = `
import { DxfArrayScanner as __Scanner } from ${JSON.stringify(join(orig, 'DxfArrayScanner.ts'))}
import { DxfParser as __Parser } from ${JSON.stringify(join(orig, 'DxfParser.ts'))}
const __scanner = (lines) => { globalThis.__cap.captured.push({ kind: 'lines', lines: [...lines], type: globalThis.__cap.type }); return new __Scanner(lines) }
const __parser = () => { const p = new __Parser(); const s = p.parseSync.bind(p); p.parseSync = (t) => { globalThis.__cap.captured.push({ kind: 'text', text: t }); return s(t) }; return p }
`

for (const t of TESTS) {
  const src = join(orig, t.file)
  const dir = dirname(src)
  let code = readFileSync(src, 'utf8')
  code = code
    .replace(/from 'vitest'/g, `from ${JSON.stringify(join(tmp, 'vitest.mjs'))}`)
    .replace(/from '(\.\.?\/[^']+)'/g, (m, p) => `from ${JSON.stringify(resolve(dir, p))}`)
    .replace(/new DxfArrayScanner\(/g, '__scanner(')
    .replace(/new DxfParser\(\)/g, '__parser()')
    .replace(/__dirname/g, JSON.stringify(dir))
  const out = join(tmp, basename(t.file).replace(/\.ts$/, `.${t.file.replace(/\W/g, '_')}.ts`))
  writeFileSync(out, capCode + code)
  globalThis.__cap.type = t.type
  const before = captured.length
  await import(pathToFileURL(out).href)
  await new Promise((r) => setTimeout(r, 50))
  for (let i = before; i < captured.length; i++) captured[i].test = t.file
}
rmSync(tmp, { recursive: true, force: true })

function toDxf(c) {
  if (c.kind === 'text') return c.text
  const lines = c.lines.slice()
  if (lines.some((l, i) => i % 2 === 1 && String(l).trim() === 'SECTION')) return lines.join('\n')
  if (String(lines[0]).trim() !== '0' && c.type) lines.unshift('0', c.type)
  const last = String(lines[lines.length - 1] ?? '').trim()
  if (last !== 'ENDSEC') lines.push('0', 'ENDSEC')
  return ['0', 'SECTION', '2', 'ENTITIES', ...lines, '0', 'EOF'].join('\n')
}

for (const f of readdirSync(here)) if (f.endsWith('.dxf')) rmSync(join(here, f))
const seen = new Set()
let n = 0
for (const c of captured) {
  const text = toDxf(c)
  if (!MY_TYPES.test(text)) continue
  const hash = createHash('sha1').update(text).digest('hex')
  if (seen.has(hash)) continue
  seen.add(hash)
  const name = `${c.test.replace(/^entities\//, '').replace(/[/.]/g, '_').replace(/_ts$/, '')}-${String(++n).padStart(3, '0')}.dxf`
  writeFileSync(join(here, name), text)
}
console.log(`${captured.length} captured inputs, ${n} fixtures written`)
