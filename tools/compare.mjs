/**
 * Parses DXF files with the original TypeScript dxf-json (../dxf-json by
 * default, override with DXF_JSON_DIR) and with the port, and reports every
 * difference in the parts the port supports.
 *
 * Usage: npm run verify -- <file-or-folder>... [--examples=10]
 *
 * Runs under the original repo's vite-node (needs `npm ci` in DXF_JSON_DIR).
 */
import './uts-shim.mjs'
import { readdirSync, readFileSync, statSync } from 'fs'
import { extname, join, resolve } from 'path'
import { pathToFileURL } from 'url'

const args = process.argv.slice(2)
const inputs = args.filter((a) => !a.startsWith('--'))
const maxExamples = Number(args.find((a) => a.startsWith('--examples='))?.split('=')[1] ?? 10)
const originalDir = resolve(process.env.DXF_JSON_DIR ?? join(import.meta.dirname, '..', '..', 'dxf-json'))

const original = await import(pathToFileURL(join(originalDir, 'src/parser/DxfParser.ts')).href)
const originalHandles = await import(pathToFileURL(join(originalDir, 'src/parser/shared/handleCounter.ts')).href)
const port = await import(pathToFileURL(join(import.meta.dirname, '..', '.verify/port/index.ts')).href)

/** Sections compared as a whole; entities are compared per supported type. */
const SECTIONS = ['header']

function collectFiles(p, out) {
  if (statSync(p).isDirectory()) {
    for (const name of readdirSync(p)) collectFiles(join(p, name), out)
  } else if (extname(p).toLowerCase() === '.dxf') {
    out.push(p)
  }
  return out
}

function normalize(v) {
  return JSON.parse(JSON.stringify(v))
}

function diff(a, b, path, out) {
  if (a === b) return
  const ta = Array.isArray(a) ? 'array' : a === null ? 'null' : typeof a
  const tb = Array.isArray(b) ? 'array' : b === null ? 'null' : typeof b
  if (ta !== tb || (ta !== 'object' && ta !== 'array')) {
    out.push({ path, original: a, port: b })
    return
  }
  const keys = new Set([...Object.keys(a), ...Object.keys(b)])
  for (const k of keys) {
    if (!(k in a)) out.push({ path: `${path}.${k}`, original: undefined, port: b[k] })
    else if (!(k in b)) out.push({ path: `${path}.${k}`, original: a[k], port: undefined })
    else diff(a[k], b[k], `${path}.${k}`, out)
  }
}

/** Generated (numeric) handles depend on the global counter; don't compare them. */
function dropGeneratedHandle(e) {
  if (typeof e.handle === 'number') delete e.handle
  return e
}

const files = inputs.flatMap((p) => collectFiles(resolve(p), []))
if (!files.length) {
  console.error('Usage: npm run verify -- <file-or-folder>...')
  process.exit(2)
}

let totalDiffs = 0
let totalEntities = 0
for (const file of files) {
  const text = readFileSync(file, 'utf8')
  originalHandles.setHandleCounter(0)
  port.setHandleCounter(0)
  const a = normalize(new original.DxfParser().parseSync(text))
  const b = normalize(port.parseDxf(text))

  const diffs = []
  for (const s of SECTIONS) diff(a[s], b[s], s, diffs)

  const supported = new Set(b.entities.map((e) => e.type))
  const ea = a.entities.filter((e) => supported.has(e.type)).map(dropGeneratedHandle)
  const eb = b.entities.map(dropGeneratedHandle)
  diff(ea, eb, 'entities', diffs)
  totalEntities += eb.length

  totalDiffs += diffs.length
  console.log(`${diffs.length ? 'DIFF' : 'OK  '} ${file}  (entities compared: ${eb.length}, types: ${[...supported].join(',') || '-'})`)
  for (const d of diffs.slice(0, maxExamples)) {
    console.log(`  ${d.path}: original=${JSON.stringify(d.original)} port=${JSON.stringify(d.port)}`)
  }
  if (diffs.length > maxExamples) console.log(`  ... ${diffs.length - maxExamples} more`)
}
console.log(`\n${files.length} file(s), ${totalEntities} entities, ${totalDiffs} difference(s)`)
process.exit(totalDiffs ? 1 : 0)
