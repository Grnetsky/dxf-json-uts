/**
 * Checks that src/consts/*.uts and src/entities/consts.uts export the same
 * names and values as the original src/consts/*.ts and
 * src/parser/entities/consts.ts.
 *
 * An original enum `E { A = 1 }` must be a port class with `static A = 1`
 * (and no other static fields); other exports must be equal values (a
 * constant object is compared with the static fields of the port class).
 *
 * Usage (from dxf-json-uts):
 *   VERIFY_OUT=.verify/solids npm run -s build:verify
 *   VERIFY_OUT=.verify/solids node ../dxf-json/node_modules/vite-node/vite-node.mjs fixtures/solids/check-consts.mjs
 */
import '../../tools/uts-shim.mjs'
import { readdirSync } from 'fs'
import { join, resolve } from 'path'
import { pathToFileURL } from 'url'

const root = resolve(import.meta.dirname, '../..')
const origRoot = resolve(root, '../dxf-json/src')
const portRoot = join(root, process.env.VERIFY_OUT ?? '.verify/port')

const pairs = readdirSync(join(origRoot, 'consts'))
  .filter((f) => f.endsWith('.ts'))
  .map((f) => [join(origRoot, 'consts', f), join(portRoot, 'consts', f)])
pairs.push([join(origRoot, 'parser/entities/consts.ts'), join(portRoot, 'entities/consts.ts')])

/** Enum object of TS: drop the numeric reverse mapping. */
function enumEntries(e) {
  return Object.entries(e).filter(([k]) => !/^\d+$/.test(k) && !/^-\d+$/.test(k))
}

function staticEntries(cls) {
  return Object.getOwnPropertyNames(cls)
    .filter((k) => !['length', 'name', 'prototype'].includes(k))
    .map((k) => [k, cls[k]])
}

let failures = 0
let checked = 0
for (const [o, p] of pairs) {
  const orig = await import(pathToFileURL(o).href)
  const port = await import(pathToFileURL(p).href)
  const on = Object.keys(orig).sort()
  const pn = Object.keys(port).sort()
  if (JSON.stringify(on) !== JSON.stringify(pn)) {
    failures++
    console.log(`[names] ${o}: original ${on} / port ${pn}`)
  }
  for (const name of on) {
    const ov = orig[name]
    const pv = port[name]
    const expected = typeof ov === 'object' ? enumEntries(ov) : ov
    const actual = typeof pv === 'function' ? staticEntries(pv) : pv
    const a = JSON.stringify(expected)
    const b = JSON.stringify(actual)
    checked++
    if (a !== b) {
      failures++
      console.log(`[value] ${name}\n  original ${a}\n  port     ${b}`)
    }
  }
}
console.log(`${pairs.length} modules, ${checked} exports checked, ${failures} differences`)
process.exit(failures ? 1 : 0)
