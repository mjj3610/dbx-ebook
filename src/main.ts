/**
 * 应用入口
 * 顺序：初始化存储 → 载入设置 → 应用宿主默认值 → 挂载
 */
import { createApp } from 'vue'
import App from './App.vue'
import { initStorage } from './core/db'
import { initHostBridge } from './core/host'
import { applyHostDefaults, loadSettings } from './core/settings'
import './style.css'

async function bootstrap(): Promise<void> {
  // 沙箱可能需要从书库中恢复阅读偏好，先于宿主默认值和首屏挂载。
  await initStorage()
  await loadSettings()
  const host = await initHostBridge()
  if (host) applyHostDefaults(host.appearance, host.locale as 'zh-CN' | 'en')
  createApp(App).mount('#app')
}

void bootstrap()
