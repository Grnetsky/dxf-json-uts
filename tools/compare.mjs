/**
 * Parses DXF files with the original TypeScript dxf-json (../dxf-json by
 * default, override with DXF_JSON_DIR) and with the port, and reports every
 * difference, grouped by kind (header, entities:LINE, tables:LAYER, ...).
 *
 * Modules still marked `// STUB` (see tools/registry.json) are skipped.
 *
 * Usage: npm run verify -- <file-or-folder>... [--list=files.txt]
 *          [--only=entities:ARC,tables:LAYER] [--examples=5] [--all]
 *   --only      compare only these kinds (prefix match: `entities:` = all entities)
 *   --all       also compare stub modules
 *   --list      text file with one DXF path per line
 *
 * Runs under the original repo's vite-node (needs `npm ci` in DXF_JSON_DIR).
 */
import './uts-shim.mjs'
import { existsSync, readdirSync, readFileSync, statSync } from 'fs'
import { extname, join, resolve } from 'path'
import { pathToFileURL } from 'url'

const root = join(import.meta.dirname, '..')
const args = process.argv.slice(2)
const opt = (name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3)
const maxExamples = Number(opt('examples') ?? 5)
const only = opt('only')?.split(',').filter(Boolean) ?? null
const includeStubs = args.includes('--all')
const inputs = args.filter((a) => !a.startsWith('--'))
const listFile = opt('list')
if (listFile) inputs.push(...readFileSync(listFile, 'utf8').split('\n').map((l) => l.trim()).filter(Boolean))

const originalDir = resolve(process.env.DXF_JSON_DIR ?? join(root, '..', 'dxf-json'))
const original = await import(pathToFileURL(join(originalDir, 'src/parser/DxfParser.ts')).href)
const originalHandles = await import(pathToFileURL(join(originalDir, 'src/parser/shared/handleCounter.ts')).href)
const port = await import(pathToFileURL(join(root, process.env.VERIFY_OUT ?? '.verify/port', 'index.ts')).href)

// ---- which types are ported -------------------------------------------------
const registry = JSON.parse(readFileSync(join(root, 'tools/registry.json'), 'utf8'))
const isStub = (file) => readFileSync(join(root, file), 'utf8').includes('// STUB')
const stubTypes = {}
for (const kind of ['entities', 'tables', 'objects']) {
  stubTypes[kind] = new Set(includeStubs ? [] : registry[kind].filter((e) => isStub(e.file)).map((e) => e.type))
}
const wanted = (kind) => !only || only.some((o) => kind === o || (o.endsWith(':') && kind.startsWith(o)))

// ---- diff -------------------------------------------------------------------
function collectFiles(p, out) {
  if (!existsSync(p)) return out
  if (statSync(p).isDirectory()) {
    for (const name of readdirSync(p)) collectFiles(join(p, name), out)
  } else if (extname(p).toLowerCase() === '.dxf') {
    out.push(p)
  }
  return out
}

const normalize = (v) => JSON.parse(JSON.stringify(v))
const typeOf = (v) => (Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v)

function diff(a, b, path, out) {
  if (a === b) return
  const ta = typeOf(a)
  const tb = typeOf(b)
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
  if (e && typeof e.handle === 'number') delete e.handle
  return e
}

/** Compares entity lists per type: kind `entities:TYPE`. */
function diffEntities(ea = [], eb = [], path, add) {
  const types = new Set([...ea, ...eb].map((e) => e.type))
  for (const type of types) {
    const kind = `entities:${type}`
    if (stubTypes.entities.has(type) || !wanted(kind)) continue
    const fa = ea.filter((e) => e.type === type).map(dropGeneratedHandle)
    const fb = eb.filter((e) => e.type === type).map(dropGeneratedHandle)
    const out = []
    diff(fa, fb, `${path}[${type}]`, out)
    add(kind, out, fb.length)
  }
}

function compareDxf(a, b, add) {
  for (const section of ['header', 'classes', 'thumbnailImage', 'acdsData']) {
    if (!wanted(section)) continue
    const out = []
    diff(a[section], b[section], section, out)
    add(section, out, 0)
  }

  // top-level keys the port has but the original does not (or vice versa)
  if (wanted('root')) {
    const known = new Set(['header', 'classes', 'thumbnailImage', 'acdsData', 'entities', 'blocks', 'tables', 'objects'])
    const out = []
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (!known.has(k)) diff(a[k], b[k], k, out)
    }
    add('root', out, 0)
  }

  diffEntities(a.entities, b.entities, 'entities', add)

  // blocks: metadata as `blocks`, block entities per type
  const blockNames = new Set([...Object.keys(a.blocks ?? {}), ...Object.keys(b.blocks ?? {})])
  for (const name of blockNames) {
    const ba = a.blocks?.[name]
    const bb = b.blocks?.[name]
    if (!ba || !bb) {
      if (wanted('blocks')) add('blocks', [{ path: `blocks.${name}`, original: !!ba, port: !!bb }], 0)
      continue
    }
    if (wanted('blocks')) {
      const out = []
      const { entities: _ea, ...ma } = dropGeneratedHandle(ba)
      const { entities: _eb, ...mb } = dropGeneratedHandle(bb)
      diff(ma, mb, `blocks.${name}`, out)
      if (Array.isArray(ba.entities) !== Array.isArray(bb.entities)) {
        out.push({ path: `blocks.${name}.entities`, original: typeOf(ba.entities), port: typeOf(bb.entities) })
      }
      add('blocks', out, 0)
    }
    diffEntities(ba.entities, bb.entities, `blocks.${name}.entities`, add)
  }

  // tables: table metadata always, entries only when the entry parser is ported
  const tableNames = new Set([...Object.keys(a.tables ?? {}), ...Object.keys(b.tables ?? {})])
  for (const name of tableNames) {
    const kind = `tables:${name}`
    if (!wanted(kind)) continue
    const ta = a.tables?.[name] ?? {}
    const tb = b.tables?.[name] ?? {}
    const out = []
    if (stubTypes.tables.has(name)) {
      const { entries: _a, ...ma } = ta
      const { entries: _b, ...mb } = tb
      diff(ma, mb, `tables.${name}`, out)
      if ((ta.entries ?? []).length !== (tb.entries ?? []).length) {
        out.push({ path: `tables.${name}.entries.length`, original: ta.entries?.length, port: tb.entries?.length })
      }
    } else {
      diff(ta, tb, `tables.${name}`, out)
    }
    add(kind, out, (tb.entries ?? []).length)
  }

  // objects: per object type
  const oa = a.objects?.byName ?? {}
  const ob = b.objects?.byName ?? {}
  if (wanted('objects') && ('byTree' in (a.objects ?? {}) || 'byTree' in (b.objects ?? {}))) {
    const out = []
    diff(a.objects?.byTree, b.objects?.byTree, 'objects.byTree', out)
    add('objects', out, 0)
  }
  for (const name of new Set([...Object.keys(oa), ...Object.keys(ob)])) {
    const kind = `objects:${name}`
    if (stubTypes.objects.has(name) || !wanted(kind)) continue
    const out = []
    diff(oa[name], ob[name], `objects.byName.${name}`, out)
    add(kind, out, (ob[name] ?? []).length)
  }
}

function findSharedRefs(v, path, seen, out) {
  if (v === null || typeof v !== 'object') return
  if (seen.has(v)) {
    out.push(path)
    return
  }
  seen.add(v)
  if (Array.isArray(v)) v.forEach((x, i) => findSharedRefs(x, `${path}[${i}]`, seen, out))
  else for (const k of Object.keys(v)) findSharedRefs(v[k], `${path}.${k}`, seen, out)
}

// ---- run ----------------------------------------------------------------------
const files = inputs.flatMap((p) => collectFiles(resolve(p), []))
if (!files.length) {
  console.error('Usage: npm run verify -- <file-or-folder>... [--list=files.txt] [--only=entities:ARC] [--all]')
  process.exit(2)
}

const totals = new Map() // kind -> { diffs, count, files }
let failedFiles = 0
for (const file of files) {
  const text = readFileSync(file, 'utf8')
  if (text.startsWith('AutoCAD Binary DXF')) continue
  originalHandles.setHandleCounter(0)
  port.setHandleCounter(0)

  let a
  try {
    a = normalize(new original.DxfParser().parseSync(text))
  } catch (e) {
    console.log(`SKIP ${file}: original parser failed: ${e.message}`)
    continue
  }
  let b
  let rawPort
  try {
    rawPort = port.parseDxf(text)
    b = normalize(rawPort)
  } catch (e) {
    failedFiles++
    console.log(`FAIL ${file}: port threw: ${e.stack}`)
    continue
  }

  const fileDiffs = []
  // The same object instance stored twice in the port result is written as
  // null by UTS.JSON.stringify on Web (repeated reference = cycle).
  const sharedRefs = []
  findSharedRefs(rawPort, 'dxf', new Set(), sharedRefs)
  for (const path of sharedRefs.slice(0, 20)) {
    fileDiffs.push({ kind: 'shared-ref', path, original: 'distinct object', port: 'same instance as an earlier path' })
  }
  if (sharedRefs.length) {
    const t = totals.get('shared-ref') ?? { diffs: 0, count: 0, files: 0 }
    t.diffs += sharedRefs.length
    t.files++
    totals.set('shared-ref', t)
  }
  compareDxf(a, b, (kind, out, count) => {
    const t = totals.get(kind) ?? { diffs: 0, count: 0, files: 0 }
    t.diffs += out.length
    t.count += count
    if (out.length) t.files++
    totals.set(kind, t)
    for (const d of out) fileDiffs.push({ kind, ...d })
  })

  if (fileDiffs.length) failedFiles++
  console.log(`${fileDiffs.length ? 'DIFF' : 'OK  '} ${file}${fileDiffs.length ? `  (${fileDiffs.length} differences)` : ''}`)
  const shown = new Map()
  for (const d of fileDiffs) {
    const n = shown.get(d.kind) ?? 0
    if (n >= maxExamples) continue
    shown.set(d.kind, n + 1)
    const s = (v) => (v === undefined ? 'undefined' : JSON.stringify(v)?.slice(0, 200))
    console.log(`  [${d.kind}] ${d.path}: original=${s(d.original)} port=${s(d.port)}`)
  }
}

console.log('\nkind                              compared  diffs  files-with-diffs')
for (const [kind, t] of [...totals].sort()) {
  console.log(`${kind.padEnd(34)}${String(t.count).padStart(8)}${String(t.diffs).padStart(7)}${String(t.files).padStart(8)}`)
}
const stubs = Object.entries(stubTypes).flatMap(([k, s]) => [...s].map((t) => `${k}:${t}`))
if (stubs.length) console.log(`\nskipped stubs (${stubs.length}): ${stubs.join(', ')}`)
console.log(`\n${files.length} file(s), ${failedFiles} with differences`)
process.exit(failedFiles ? 1 : 0)
