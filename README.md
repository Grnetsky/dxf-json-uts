# dxf-json-uts

[dxf-json](https://github.com/dotoritos-kim/dxf-json) 的 UTS 移植版：纯 UTS 源码的 ASCII DXF 解析库，可以在 uni-app x（Android / iOS / HarmonyOS / Web）和其他 UTS 代码里直接 import。

解析结果是 `UTSJSONObject`，字段名和结构与原版 dxf-json 保持一致。

## 使用

把 `src/` 目录复制到 uni-app x 项目中，例如 `utils/dxf-json/`：

```ts
import { parseDxf, DxfParser } from '@/utils/dxf-json/index.uts'

const dxf = parseDxf(text)                  // text: DXF 文件的文本内容
const entities = dxf['entities'] as UTSJSONObject[]
const header = dxf['header'] as UTSJSONObject

// 或者
const parser = new DxfParser(false /* debug */)
const result = parser.parseSync(text)
```

读取文件可以用 `uni.getFileSystemManager().readFile({ encoding: 'utf-8' })` 或 `uni.request`，拿到文本后再解析。

## 进度

| 部分 | 状态 |
|---|---|
| 扫描器、parserGenerator、顶层流程 | ✅ |
| HEADER | ✅ |
| ENTITIES：LINE | ✅ |
| ENTITIES：其余 47 种 | ⏳ |
| CLASSES / TABLES / BLOCKS / OBJECTS / THUMBNAILIMAGE / ACDSDATA | ⏳ |
| 二进制 DXF、流式解析、`parseFromUrl` | 不移植 |

## 验证

```sh
# 需要旁边有原版仓库 ../dxf-json（或设置 DXF_JSON_DIR），并已在其中执行 npm ci
npm run verify -- ../dxf-json/sample
```

`tools/build.mjs` 会把 `.uts` 复制成 `.ts`，再用一个 `UTSJSONObject` shim 在 Node 中运行，与原版解析结果逐字段对比，用来保证**逻辑一致**。
**UTS 能否编译通过需要在 HBuilderX 中确认**，Node 中跑通并不能证明这一点。

## 移植规范（与原版 TS 的对应关系）

- 解析结果一律用 `new UTSJSONObject()` 创建，通过 `.set()` / `.get()` 读写，不使用对象字面量。容器用 `shared/json.uts` 中的 `ensureObject` / `ensureArray` 获取，保证修改的是已存入的那个实例。
- `DXFParserSnippet.code` 统一写成数组：`code: [10]`。
- snippet 的 `parser` 必须有完整的三个参数 `(curr: ScannerGroup, scanner: DxfArrayScanner, entity: UTSJSONObject): any | null`，箭头函数也要写全参数类型。只修改 entity、不需要返回值的 parser 返回 `null`；返回 `null` 时不会写入 `name` 对应的字段。
- 用 `Abort` 拒绝当前 group（单例对象，用 `===` 比较），对应原版的 `Symbol`。
- 数组展开 `[...a, ...b]` 改成 `a.concat(b)`，字面量数组要加 `as DXFParserSnippet[]`。
- `createRecordParser(snippets, defaults, skippedGroupsField)` 和 `createParser(snippets, defaults, toRecordEnd, skippedGroupsField)` 改用位置参数，不再接收 options 对象。默认值对象需要通过函数构造。
- `enum` 改成带 `static` 字段的类；`??=`、解构、`for...in`、`Object.*` 改成显式写法。
- 值比较统一使用 `==`。`ToBoolean(curr)` 改为 `toBoolean(curr.value)`。
- 实体解析器导出 `XxxEntityName` 和 `parseXxxEntity(scanner, curr)`，然后在 `entities/parser.uts` 中注册。
- TS 中的 `interface` 类型定义不移植（结果是 `UTSJSONObject`），字段说明写在解析器文件的注释里。

## License

GPL-3.0，与原项目相同。
