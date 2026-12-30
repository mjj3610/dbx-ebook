// node --test scripts/reader-settings.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import { reactive } from 'vue'

// 每次重建模块状态，只有模拟的 library.json 和浏览器存储能跨会话保留。
async function openReader(disk, storage) {
  const dbxPlugin = {
    async invoke(method, params) {
      if (method === 'ping') return { ok: true }
      if (method === 'library/read') return { exists: !!disk.json, json: disk.json }
      if (method === 'library/write') {
        if (disk.readOnly) throw new Error('read only')
        disk.json = params.json
        return {}
      }
      throw new Error(method)
    },
  }
  const modules = new Map([['vue', { reactive }]])
  function load(id) {
    if (modules.has(id)) return modules.get(id)
    const file = new URL('../src/core/' + id + '.ts', import.meta.url)
    const code = ts.transpileModule(readFileSync(file, 'utf8'), {
      compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
    }).outputText
    const exports = {}
    modules.set(id, exports)
    runInNewContext(code, {
      exports, require: load, window: { dbxPlugin },
      get localStorage() {
        if (!storage) throw new DOMException('opaque origin', 'SecurityError')
        return storage
      },
    })
    return exports
  }
  const db = load('./db')
  const prefs = load('./settings')
  await db.initStorage()
  await prefs.loadSettings()
  prefs.applyHostDefaults('dark', 'en')
  return { ...prefs, db }
}

test('文件书库的 KV 读写可以跨重启往返', async () => {
  const disk = {}
  const first = await openReader(disk)
  await first.db.setCache('test', 'round-trip')
  const second = await openReader(disk)
  assert.equal(await second.db.getCache('test'), 'round-trip')
  assert.equal(await second.db.getCache('missing'), undefined)
})

test('沙箱首次跟随宿主，重启后保留阅读偏好，不向书库写入其他配置', async () => {
  const disk = {}
  const first = await openReader(disk)
  assert.equal(first.settings.reader.theme, 'dark')
  assert.equal(first.settings.reader.locale, 'en')
  assert.equal(disk.json, undefined)
  Object.assign(first.settings.reader, { fontSize: 25, theme: 'sepia', locale: 'zh-CN' })
  first.settings.translate.apiKey = 'test-only'
  first.settings.reader.unknown = 'unexpected'
  await first.persistReader()
  const second = await openReader(disk)
  assert.equal(second.settings.reader.fontSize, 25)
  assert.equal(second.settings.reader.theme, 'sepia')
  assert.equal(second.settings.reader.locale, 'zh-CN')
  assert.doesNotMatch(disk.json, /test-only|unexpected|translate|webdav|tts/i)
})

test('损坏的书库设置不影响首次跟随宿主，连续修改保留最后一次', async () => {
  const disk = {}
  const first = await openReader(disk)
  await first.db.setCache('dbx-ebook:reader-settings', { lineHeight: 'bad' })
  const next = await openReader(disk)
  assert.equal(next.settings.reader.theme, 'dark')
  assert.equal(typeof next.settings.reader.lineHeight, 'number')
  next.settings.reader.fontSize = 26
  const earlier = next.persistReader()
  next.settings.reader.fontSize = 27
  await Promise.all([earlier, next.persistReader()])
  assert.equal((await openReader(disk)).settings.reader.fontSize, 27)
})

test('浏览器继续使用 localStorage，不改书库', async () => {
  const disk = {}
  const data = new Map()
  const storage = { getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) }
  const first = await openReader(disk, storage)
  first.settings.reader.fontSize = 23
  await first.persistReader()
  assert.equal(disk.json, undefined)
  // 同时存在来自沙箱的旧偏好时，浏览器仍以自己的设置为准。
  disk.json = JSON.stringify({ kv: [{ key: 'dbx-ebook:reader-settings', value: { fontSize: 29 } }] })
  const second = await openReader(disk, storage)
  assert.equal(second.settings.reader.fontSize, 23)
})

test('一次书库写入失败后，后续修改仍可保存', async () => {
  const disk = { readOnly: true }
  const first = await openReader(disk)
  first.settings.reader.fontSize = 21
  await first.persistReader()
  assert.equal(disk.json, undefined)
  disk.readOnly = false
  first.settings.reader.fontSize = 22
  await first.persistReader()
  assert.equal((await openReader(disk)).settings.reader.fontSize, 22)
})
