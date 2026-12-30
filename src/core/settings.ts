/**
 * 设置存储：优先使用 localStorage，沙箱内仅将阅读偏好存入书库
 * 说明：密钥类字段仅保存在本地，不随备份包导出（安全要求）
 */
import { reactive } from 'vue'
import { getCache, setCache } from './db'
import {
  DEFAULT_READER_SETTINGS,
  DEFAULT_TRANSLATE_SETTINGS,
  DEFAULT_TTS_SETTINGS,
  DEFAULT_WEBDAV_SETTINGS,
  FONT_FAMILIES,
  FONT_SIZE_MAX,
  FONT_SIZE_MIN,
  LS_READER,
  LS_TRANSLATE,
  LS_TTS,
  LS_WEBDAV,
  PADDING_MAX,
  PADDING_MIN,
  THEMES,
} from './constants'
import type { ReaderSettings, TranslateSettings, TtsSettings, WebdavSettings } from './types'

/** 全局设置状态 */
export const settings = reactive({
  reader: { ...DEFAULT_READER_SETTINGS } as ReaderSettings,
  tts: { ...DEFAULT_TTS_SETTINGS } as TtsSettings,
  translate: { ...DEFAULT_TRANSLATE_SETTINGS } as TranslateSettings,
  webdav: { ...DEFAULT_WEBDAV_SETTINGS } as WebdavSettings,
})

/** 安全读取 JSON */
function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return fallback
    const parsed = JSON.parse(raw) as Partial<T>
    return { ...fallback, ...parsed }
  } catch {
    return fallback
  }
}

/** 安全写入 JSON */
function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch (error) {
    console.warn('[settings] 保存设置失败', error)
  }
}

let readerSaved = false
let pendingWrite = Promise.resolve()

/** 只保留阅读面板的字段，避免把额外数据带进书库，或让损坏的值破坏首屏。 */
function readerSnapshot(input?: Partial<ReaderSettings>): ReaderSettings | undefined {
  if (!input || typeof input !== 'object' || !Object.keys(DEFAULT_READER_SETTINGS).some(key => key in input)) return
  const { mode, fontSize, lineHeight, fontFamily, padding, theme, locale } = { ...DEFAULT_READER_SETTINGS, ...input }
  if (!['paged', 'double', 'scroll'].includes(mode) || !['zh-CN', 'en'].includes(locale)) return
  if (!Object.keys(THEMES).includes(theme) || !Object.keys(FONT_FAMILIES).includes(fontFamily)) return
  if (!Number.isFinite(fontSize) || fontSize < FONT_SIZE_MIN || fontSize > FONT_SIZE_MAX) return
  if (!Number.isFinite(padding) || padding < PADDING_MIN || padding > PADDING_MAX) return
  if (!Number.isFinite(lineHeight) || lineHeight < 1.2 || lineHeight > 2.6) return
  return { mode, fontSize, lineHeight, fontFamily, padding, theme, locale }
}

/** 载入全部设置 */
export async function loadSettings(): Promise<void> {
  let reader = readerSnapshot(readJson(LS_READER, {}))
  if (!reader) {
    try {
      reader = readerSnapshot(await getCache<ReaderSettings>(LS_READER))
    } catch (error) {
      console.warn('[settings] 读取书库中的阅读设置失败', error)
    }
  }
  readerSaved = Boolean(reader)
  Object.assign(settings.reader, DEFAULT_READER_SETTINGS, reader)
  Object.assign(settings.tts, readJson(LS_TTS, DEFAULT_TTS_SETTINGS))
  Object.assign(settings.translate, readJson(LS_TRANSLATE, DEFAULT_TRANSLATE_SETTINGS))
  Object.assign(settings.webdav, readJson(LS_WEBDAV, DEFAULT_WEBDAV_SETTINGS))
}

/** 开启书籍或应用宿主默认值时，均以已经保存的用户偏好为先。 */
function hasReaderSettings(): boolean {
  return readerSaved
}

/**
 * 首次运行时跟随宿主语言与深浅色
 * 已存在本地阅读设置（用户改过）时不覆盖，保证用户选择优先
 * @param appearance 宿主外观 'light' | 'dark'
 * @param locale 宿主语言
 */
export function applyHostDefaults(appearance: string, locale: 'zh-CN' | 'en'): void {
  if (hasReaderSettings()) return
  settings.reader.locale = locale
  if (appearance === 'dark') settings.reader.theme = 'dark'
}

/** 保存阅读设置 */
export function persistReader(): Promise<void> {
  const snapshot = readerSnapshot(settings.reader)
  if (!snapshot) return pendingWrite
  try {
    localStorage.setItem(LS_READER, JSON.stringify(snapshot))
    readerSaved = true
  } catch {
    // 不透明来源禁止访问 localStorage。按修改顺序写入快照，避免旧值覆盖新值。
    pendingWrite = pendingWrite.then(async () => {
      await setCache(LS_READER, snapshot)
      readerSaved = true
    }).catch(error => console.warn('[settings] 保存阅读设置失败', error))
  }
  return pendingWrite
}

/** 保存听书设置 */
export function persistTts(): void {
  writeJson(LS_TTS, settings.tts)
}

/** 保存翻译设置 */
export function persistTranslate(): void {
  writeJson(LS_TRANSLATE, settings.translate)
}

/** 保存 WebDAV 设置 */
export function persistWebdav(): void {
  writeJson(LS_WEBDAV, settings.webdav)
}

/** 恢复默认阅读设置 */
export function resetReaderSettings(): void {
  Object.assign(settings.reader, DEFAULT_READER_SETTINGS)
  persistReader()
}
