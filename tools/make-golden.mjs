/**
 * Builds example/static/dxf-golden/golden.json for the on-device self test:
 * [{ name, dxf, expected }] where `expected` is the ORIGINAL dxf-json result
 * (JSON-normalized, generated-handle counter reset to 0) for `dxf`.
 *
 * Inputs: fixtures/**.dxf under 24 KB, and the original repo's
 * integration-test DXF files.
 *
 * Usage: node ../dxf-json/node_modules/vite-node/vite-node.mjs tools/make-golden.mjs
 */
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'fs'
import { join, relative, resolve } from 'path'
import { pathToFileURL } from 'url'

const root = join(import.meta.dirname, '..')
const originalDir = resolve(process.env.DXF_JSON_DIR ?? join(root, '..', 'dxf-json'))
const { DxfParser } = await import(pathToFileURL(join(originalDir, 'src/parser/DxfParser.ts')).href)
const { setHandleCounter } = await import(pathToFileURL(join(originalDir, 'src/parser/shared/handleCounter.ts')).href)

const MAX_FIXTURE_BYTES = 24 * 1024

function walk(dir, out) {
  for (const name of readdirSync(dir).sort()) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) walk(full, out)
    else if (name.toLowerCase().endsWith('.dxf')) out.push(full)
  }
  return out
}

const inputs = [
  ...walk(join(root, 'fixtures'), []).filter((f) => statSync(f).size < MAX_FIXTURE_BYTES),
  ...walk(join(originalDir, 'integration-test/src'), []),
]

const cases = []
for (const file of inputs) {
  const dxf = readFileSync(file, 'utf8')
  let expected
  try {
    setHandleCounter(0)
    expected = JSON.parse(JSON.stringify(new DxfParser().parseSync(dxf)))
  } catch (e) {
    console.log(`skip ${file}: ${e.message}`)
    continue
  }
  const name = file.startsWith(root) ? relative(root, file) : `dxf-json/${relative(originalDir, file)}`
  cases.push({ name, dxf, expected })
}

const outDir = join(root, 'example/static/dxf-golden')
mkdirSync(outDir, { recursive: true })
const json = JSON.stringify(cases)
writeFileSync(join(outDir, 'golden.json'), json)
console.log(`${cases.length} cases, ${(json.length / 1024).toFixed(0)} KB -> ${relative(root, outDir)}/golden.json`)
