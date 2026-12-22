/**
 * Copies src/**\/*.uts to .verify/port/**\/*.ts (import paths rewritten) so
 * Node can run the port with --experimental-transform-types.
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'fs'
import { dirname, join, relative } from 'path'
import { fileURLToPath } from 'url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const srcDir = join(root, 'src')
// VERIFY_OUT: separate output per concurrent run (default .verify/port)
const outDir = join(root, process.env.VERIFY_OUT ?? '.verify/port')

rmSync(outDir, { recursive: true, force: true })

function walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) {
      walk(full)
    } else if (name.endsWith('.uts')) {
      const rel = relative(srcDir, full).replace(/\.uts$/, '.ts')
      const target = join(outDir, rel)
      mkdirSync(dirname(target), { recursive: true })
      const code = readFileSync(full, 'utf8').replace(/(from\s+['"][^'"]+)\.uts(['"])/g, '$1.ts$2')
      writeFileSync(target, code)
    }
  }
}

walk(srcDir)
writeFileSync(join(root, '.verify', 'package.json'), '{ "type": "module" }\n')
console.log(`built ${relative(root, outDir)}`)
