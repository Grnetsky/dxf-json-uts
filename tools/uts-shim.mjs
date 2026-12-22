/**
 * Minimal UTSJSONObject shim so the ported .uts sources (copied to .ts by
 * build.mjs) run in Node. Test harness only: it does NOT prove that the code
 * compiles with the UTS compiler (Kotlin/Swift/ArkTS); use HBuilderX for that.
 *
 * In UTS an untyped object literal is a UTSJSONObject; here it is a plain
 * object without these methods. So the port must create result objects with
 * `new UTSJSONObject()` (never a literal), which also keeps the generated
 * Kotlin/Swift predictable.
 */
const methods = {
  get(key) {
    return Object.prototype.hasOwnProperty.call(this, key) ? this[key] : null
  },
  set(key, value) {
    Object.defineProperty(this, key, { value, writable: true, enumerable: true, configurable: true })
  },
  getString(key) {
    const v = this.get(key)
    return typeof v === 'string' ? v : null
  },
  getNumber(key) {
    const v = this.get(key)
    return typeof v === 'number' ? v : null
  },
  getBoolean(key) {
    const v = this.get(key)
    return typeof v === 'boolean' ? v : null
  },
  getJSON(key) {
    const v = this.get(key)
    return v instanceof UTSJSONObject ? v : null
  },
  getArray(key) {
    const v = this.get(key)
    return Array.isArray(v) ? v : null
  },
  toMap() {
    return new Map(Object.entries(this))
  },
}

class UTSJSONObject {
}

for (const [name, fn] of Object.entries(methods)) {
  Object.defineProperty(UTSJSONObject.prototype, name, { value: fn, writable: true, configurable: true, enumerable: false })
}

globalThis.UTSJSONObject = UTSJSONObject
