# Porting guide: dxf-json (TypeScript) → UTS

Original: `/Users/cava9/WebstormProjects/dxf-json/src` (read only, never edit it).
Port: `/Users/cava9/WebstormProjects/dxf-json-uts/src`.

The port must produce **exactly the same result** as the original (same keys, values, array order) for every DXF file, and must compile with the UTS compiler (Kotlin for Android, Swift for iOS, ArkTS for HarmonyOS, JS for Web). Results are `UTSJSONObject`s.

## Layout

The port mirrors the original tree without the `parser/` level:

| original | port |
|---|---|
| `src/parser/entities/<dir>/parser.ts`, `consts.ts` | `src/entities/<dir>/parser.uts`, `consts.uts` |
| `src/parser/tables/<dir>/...` | `src/tables/<dir>/...` |
| `src/parser/objects/<dir>/...` | `src/objects/<dir>/...` |
| `src/consts/*.ts` | `src/consts/*.uts` |
| `types.ts` files | **not ported**. Put a short field list in a doc comment of the parser instead. |

Modules not ported yet are stubs that start with `// STUB: not ported yet`. Replace the **whole** stub file. The real file must not contain the string `// STUB`, because the verify tool uses that marker to decide what to compare.

## Already ported (import these, do not change them)

- `scanner/DxfArrayScanner.uts`: `ScannerGroup` (`code: number`, `value: any`) and `DxfArrayScanner` (`next()`, `peek()`, `rewind(n = 1)`, `hasNext()`, `isEOF()`, `debug`).
- `shared/parserGenerator.uts`: `DXFParserSnippet`, `SnippetParser`, `DXFParser`, `Abort`, `createParser(snippets, defaults = null, toRecordEnd = false, skippedGroupsField = null)`, `createRecordParser(snippets, defaults = null, skippedGroupsField = null)`, `assignByPath`, and the parsers `Identity`, `PointParser`, `ToBoolean`, `Trim`.
- `shared/json.uts`: `ensureObject`, `ensureArray`, `hasKey`, `toBoolean`, `deepCopy`, `setIfAbsent` (`??=`), `withoutKeys` (replaces `delete`), `integerRange(start, end)` (replaces `[...generateIntegers(a, b)]`), `ensurePoint3D`, `groupToJSON(code, value)`.
- `shared/isMatched.uts`: `isMatched(group, code, value = null)`. Pass `null` explicitly when there is no value.
- `shared/parsePoint.uts`, `shared/xdata.uts` (`XDataParserSnippets`, `parseXData`), `shared/extensions.uts` (`parseExtensions`), `shared/parseHelpers.uts` (`skipEmbeddedObject`), `shared/ensureHandle.uts`.
- `entities/shared.uts`: `CommonEntitySnippets`, `EntityParseFn`, `ShadowMode`, `createLongStringSnippet(fieldName, linesFieldName = null)`.
- `entities/attributeGroup.uts`: `createAttributeGroupSnippets(attributeSubclass, generationFlagName, horizontalJustificationName, legacy71Name = null, legacy72Name = null)`.
- `tables/shared.uts`: `CommonTableEntryParserSnippets`. `objects/shared.uts`: `CommonObjectSnippets`.
- `color/AutoCadColorIndex.uts`: `AUTO_CAD_COLOR_INDEX`, `getAcadColor`.
- Dispatchers (`entities/parser.uts`, `tables/parser.uts`, `objects/parser.uts`) already import every module by its export name. **Keep those export names.**

If you think a shared file needs a change, do not edit it. Describe the change in your final report.

## Export names

- Entities: the original class `XxxParser` becomes `export const parseXxx: EntityParseFn = (scanner: DxfArrayScanner, curr: ScannerGroup): UTSJSONObject => { ... }`. Use the name the stub already exports (for example `ArcEntityParser` → `parseArcEntity`, `LWPolylineParser` → `parseLWPolyline`). Return the entity object; the dispatcher sets `type` and the handle.
- Tables and objects: the same names as the original (`parseLayerTable: DXFParser`, `LayoutSnippets: DXFParserSnippet[]`, ...).
- Keep the other exported names of the original module (snippet arrays, helper functions, consts), so users of the original API find them.
- The UTS compiler merges the **whole library into one Kotlin file**. Private top-level names may collide; UTS renames those automatically. **Exported names must be unique across the library.** If an exported name of your module already exists elsewhere in `src/` (check with grep), prefix it and mention that in your report.

## UTS rules (each of these has broken a real compile, or will)

1. **Functions used as values** (snippet `parser`, `match`, entity parse functions, callbacks stored in arrays or maps) must be `const` lambdas with full types:
   ```ts
   export const parseFoo: SnippetParser = (curr: ScannerGroup, scanner: DxfArrayScanner, entity: UTSJSONObject): any | null => { ... }
   ```
   `function foo() {}` used as a value fails in Kotlin with `Function invocation 'foo(...)' expected`. Plain helper functions that are only *called* can stay `function`.
2. Inline snippet parsers always declare **all three parameters with types**, and the return type `any | null`. `parser(curr, _, entity) { ... }` becomes `parser: (curr: ScannerGroup, scanner: DxfArrayScanner, entity: UTSJSONObject): any | null => { ... }`. The same applies to `match: (value: any): boolean => ...`.
3. A snippet parser that returns nothing in the original must `return null`. A `null` return value is **not** stored in `name`. The original stored `undefined`, which JSON drops anyway.
4. `code` is always an array: `code: [10]`, `code: [92, 160]`.
5. Results are always created with `new UTSJSONObject()` and written with `.set(key, value)`. **Never use object literals for result data.** In the verify shim they are plain objects without `.get()` / `.set()`, and on device they are inconsistent. Read values with `.get(key)` (returns `any | null`), or `getString` / `getNumber` / `getBoolean`.
6. Containers already stored in a result: get them with `ensureObject` / `ensureArray`, or with `o.get(k) as Array<any>` / `as UTSJSONObject`. **Never** use `getArray` / `getJSON` to mutate, because they may return a converted copy.
7. Arrays: `const xs: Array<any> = []`, `const pts: UTSJSONObject[] = []`. There is no `undefined`; use `null` and nullable types (`string | null`). A nullable local can't be smart-cast after it is captured by a lambda, so copy it into a `const` first.
8. Spread is not available: `[...a, x, ...b]` becomes `a.concat([x] as DXFParserSnippet[]).concat(b)`. When an array literal of snippets is not directly assigned to a typed variable, write `([ ... ] as DXFParserSnippet[])`.
9. No destructuring, no `??=` (use `setIfAbsent`), no `for...in` (use `obj.toMap().forEach((v: any | null, k: string) => {})`), no `Object.keys/entries/assign/fromEntries`, no `delete` (use `withoutKeys`, which returns a new object), no `Symbol`, no `WeakSet` / `WeakMap`, no generators, no `switch` (use `if`/`else` chains), no optional call `f?.()`, no `!!x` (use `toBoolean(x)`), no `String(x)` (use `` `${x}` ``), no `Number(x)` (use `parseFloat` / `parseInt`), and no union-literal types like `'a' | 'b'` (use `string`).
10. Don't reassign function parameters. Copy them into locals: `let curr = start`.
11. `enum E { A = 1 }` becomes `export class E { static A: number = 1 }`. `const X = {...} as const` becomes a class with static fields, or separate `export const` values.
12. Default objects (the second argument of `createRecordParser`) must be built by a function that uses `new UTSJSONObject()`, not a literal.
13. Use `==` / `!=` for value comparisons (`===` only for object identity such as `=== Abort`). Comparing an `any` value with a number literal (`curr.value == 1`) is fine.
14. After `x instanceof UTSJSONObject` the type is already narrowed. Don't add `as UTSJSONObject` (the lint reports it).
15. `Map<number, ...>` keys are unreliable (Int vs Double). Use string keys, or arrays.
16. Two top-level `const`/`let` names that differ only in the case of the first letter (`PointParser` / `pointParser`) clash on the JVM: both become the getter `getPointParser()` ("签名冲突"). Keep top-level names distinct after capitalizing the first letter.
17. Never store the same object instance in two places of a result. `UTS.JSON.stringify` (Web) writes a repeated instance as `null`, the same as a cycle. Store a `deepCopy` instead, or replace one side with a copy when the record is done (see MULTILEADER `unshareContextData`). `npm run verify` reports this as `shared-ref`.
18. Keep a function's semantics exactly: argument order, when a value is stored, the order of keys (insertion order is part of the output), and what is left in the scanner. Port comments too, translated to English.

## Verify

```sh
cd /Users/cava9/WebstormProjects/dxf-json-uts
VERIFY_OUT=.verify/<your-agent-name> npm run -s verify -- --list=tools/corpus.local.txt fixtures --only=entities:ARC,entities:CIRCLE --examples=5
```

- Always set your own `VERIFY_OUT` (other agents run in parallel).
- `--only` takes the kinds you own (`entities:TYPE`, `tables:NAME`, `objects:NAME`; a trailing `:` matches a prefix, e.g. `tables:`).
- `tools/corpus.local.txt` lists 25 real DXF files with these counts: ENTITIES LWPOLYLINE 16150, INSERT 15550, TEXT 9080, HATCH 3277, ATTRIB 2959, SEQEND 1887, POINT 5864, CIRCLE 5812, ARC 9488, MTEXT 4483, DIMENSION 1116, ATTDEF 492, SPLINE 6967, POLYLINE 130, VERTEX 336, 3DFACE 136, ELLIPSE 1272, SOLID 301, WIPEOUT 140, REGION 5, LEADER 49, VIEWPORT 18, MLINE 2. Tables: all 9 except UCS. Objects: DICTIONARY, XRECORD, ACDBDICTIONARYWDFLT, WIPEOUTVARIABLES, SORTENTSTABLE, DIMASSOC, GROUP, LAYOUT, MLEADERSTYLE, MLINESTYLE, SCALE, DICTIONARYVAR, PLOTSETTINGS, RASTERVARIABLES, SPATIAL_FILTER.
- **Every type you port must be compared on real input.** For types with no or few corpus samples, build complete DXF files (`0 SECTION / 2 ENTITIES ... 0 ENDSEC / 0 EOF`, or the matching section) under `fixtures/<your-area>/` from the original repo's test inputs (`*.test.ts`, `*.partial_dxf`, `scripts/verify-*.ts`, `integration-test/`). Cover the edge cases those tests exercise (missing groups, repeated codes, xdata, 102 groups, embedded objects).
- "0 differences" on your kinds, with a non-zero compared count for every type you own, is the bar.
- The verify tool runs the port as TypeScript with a shim. It does **not** prove the UTS compiles, so follow the rules above strictly.

Optional lint with the real UTS language service (read-only; never run `compile` or `launch`, other agents share the HBuilderX project). Copy only **your** files into the project, then lint them:

```sh
P=/Users/cava9/Documents/HBuilderProjects/test
cp src/entities/arc/parser.uts $P/utils/dxf-json/entities/arc/parser.uts
/Applications/HBuilderX.app/Contents/MacOS/cli lsp lint --project $P --file $P/utils/dxf-json/entities/arc/parser.uts
```

## Don't

- Edit files outside your assigned directories (shared files, dispatchers, `index.uts`, README, tools).
- Edit the original repo.
- Commit (the coordinator commits).
- Change behaviour to "fix" an original bug. Port it as is, and mention it in the report.

## Final report (keep it short)

1. The files you ported.
2. The verify summary table rows for your kinds (compared count and diffs), and the fixtures you added.
3. Any deviation from the original, any shared change you need, any exported name you had to rename.
