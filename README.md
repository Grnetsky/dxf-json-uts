# dxf-json-uts

[dxf-json](https://github.com/dotoritos-kim/dxf-json) 的 UTS 移植版：用纯 UTS 写的 ASCII DXF 解析库，可以在 uni-app x（Android / iOS / HarmonyOS / Web）和其他 UTS 代码里直接 import。

解析结果是 `UTSJSONObject`，字段名、结构和取值都与原版 dxf-json 一致（逐字段对比验证，见下文）。

## 使用

把 `src/` 目录复制到 uni-app x 项目中，例如复制到 `utils/dxf-json/`：

```ts
import { parseDxf, DxfParser } from '@/utils/dxf-json/index.uts'

const dxf = parseDxf(text)                  // text：DXF 文件的文本内容
const entities = dxf['entities'] as UTSJSONObject[]
const header = dxf['header'] as UTSJSONObject
const layers = (dxf['tables'] as UTSJSONObject)['LAYER']

// 或者
const parser = new DxfParser(false /* debug */, 'base64' /* 缩略图格式：'base64' | 'hex' */)
const result = parser.parseSync(text)
```

读取文件可以用 `uni.getFileSystemManager().readFile({ encoding: 'utf-8' })` 或 `uni.request`，拿到文本后再解析。

结果的结构：`{ header, classes?, tables, blocks, entities, objects: { byName }, thumbnailImage?, acdsData? }`。

## 支持范围

| 部分 | 状态 |
|---|---|
| HEADER / CLASSES / TABLES（9 种表） / BLOCKS / ENTITIES / OBJECTS / THUMBNAILIMAGE / ACDSDATA | ✅ |
| 实体（48 种）：3DFACE, 3DSOLID, ACAD_PROXY_ENTITY, ACAD_TABLE, ARC, ARC_DIMENSION, ATTDEF, ATTRIB, BODY, CIRCLE, DIMENSION, ELLIPSE, HATCH, IMAGE, INSERT, LEADER, LIGHT, LINE, LWPOLYLINE, MESH, MLINE, MTEXT, MULTILEADER, OLE2FRAME, POINT, POLYLINE, RAY, REGION, SECTION, SEQEND, SHAPE, SOLID, SPLINE, SUN, 7 种 SURFACE, TEXT, TOLERANCE, TRACE, VERTEX, VIEWPORT, WIPEOUT, XLINE | ✅ |
| 对象：18 种专用解析器（DICTIONARY, LAYOUT, MLEADERSTYLE, XRECORD 等）；其他对象类型保留公共字段和原始 `groups` | ✅ |
| 常量（原版 `consts`、各模块的 enum） | ✅（改为带静态字段的类） |
| 二进制 DXF、流式解析、`parseFromUrl`、缩略图 `'buffer'` 格式 | 不移植 |

与原版的差异：
- 缩略图只支持 `'base64'` 和 `'hex'` 两种格式。
- MULTILEADER 的 `contextData.leaderSections` / `contextData.blockContent` 是副本，原版与实体共用同一个实例；JSON 内容相同。
- 非法的 HATCH 边类型抛出的是 `Error('Invalid edge type X')`，原版抛出的是偶然产生的 TypeError。

原版的一些怪异行为照原样保留了。例如 BODY / REGION / 3DSOLID 的结果里带有临时字段 `_code1text` / `_code3text`，WIPEOUT 默认值里的拼写错误 `constrast` 也没有改。

## 验证

共三层：

### 1. 和原版逐字段对比（Node）

```sh
# 需要在同级目录有原版仓库 ../dxf-json（或设置 DXF_JSON_DIR），并已在其中执行 npm ci
npm run verify -- fixtures ../dxf-json/sample            # 也可以用 --list=文件列表.txt
npm run verify -- fixtures --only=entities:HATCH,tables:  # 只对比指定类型
```

`tools/build.mjs` 会把 `.uts` 复制成 `.ts`，再用 `UTSJSONObject` shim 在 Node 中运行，然后和原版的解析结果逐字段对比，并按类型（`entities:LINE`、`tables:LAYER` 等）汇总。工具还会检查结果中有没有同一个对象实例出现两次。Web 上的 `UTS.JSON.stringify` 会把重复出现的实例写成 `null`。

当前结果：25 个真实 DXF 文件（约 25 万个实体）加 216 个 fixture，**共 241 个文件，0 差异**。`fixtures/` 里的文件来自原版的测试用例，覆盖语料中没有的类型和边界情况。

### 2. 真实编译（HBuilderX CLI）

```sh
# HBuilderX 需要处于运行状态，并已导入一个 uni-app x 项目
HBX_PROJECT=/path/to/uni-app-x-project tools/hbx-compile.sh android   # 编译成 Kotlin
HBX_PROJECT=/path/to/uni-app-x-project tools/hbx-compile.sh ios       # 编译成 Swift（需要完整的 Xcode）
```

脚本会把 `src/` 复制到项目的 `utils/dxf-json/`，把自测页复制到 `pages/dxf-test/`（需要在 `pages.json` 中注册一次），再把 golden 数据复制到 `static/dxf-golden/`。

HBuilderX 判断"文件未变化，跳过编译"时只看入口文件，改动被导入的文件后它不会重新编译。所以脚本每次都会先删除 `unpackage/.../standalone-uts-index-*` 缓存。

### 3. 设备上的自测页

`example/pages/dxf-test/dxf-test.uvue` 包含两部分：
- 29 项基础检查，同时检验各平台上数字和字符串的比较语义。
- **golden 测试**：`static/dxf-golden/golden.json` 里有 214 个 DXF 文件，以及原版对它们的解析结果（由 `tools/make-golden.mjs` 生成）。自测页在设备上解析同样的文件，再与原版结果做深比较。

页面上显示 `ALL PASS` 就表示该平台的运行时行为与原版一致。

`tools/cdp-eval.mjs` 用于调试：它在 headless Chrome 中打开 Web 开发服务器的页面，并执行一段 JS。

已验证的情况：

| 平台 | 编译 | 自测页运行 |
|---|---|---|
| Android | ✅ Kotlin 编译通过 | 未运行（缺少设备） |
| Web | ✅ | ✅ 29 项检查 + 214 个 golden 文件全部通过（Chrome） |
| iOS | 未验证（缺少 Xcode） | 未运行 |
| HarmonyOS | 未验证 | 未运行 |

## 开发

移植规范和 UTS 的限制写在 [docs/porting-guide.md](docs/porting-guide.md)。其中每条规则都对应一次真实的编译错误或运行时问题，例如：
- 作为值传递的函数必须写成 `const` lambda；
- 首字母大小写不同的两个顶层名字会在 JVM 上冲突；
- 结果对象必须用 `new UTSJSONObject()` 创建；
- 不能在两个位置存放同一个对象实例。

`index.uts` 由所有模块的导出生成。

## License

GPL-3.0，与原项目相同。
