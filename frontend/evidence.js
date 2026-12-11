// 生产页面的布局偏移观察脚本：
// 每次实际浏览器导航登记一条导航记录，之后本页发生的每一次布局偏移
// （包括另开窗口申领新版复核之后才迟到的偏移）都立即归到本次导航名下。
import { registerNavigation, appendShiftEvent } from './src/data/shift-store.ts'

const params = new URLSearchParams(location.search)
const version = params.get('version') || 'v2.3.1'

// 本页的图片证据（同源慢图）：登记导航时声明，复盘视图据此展示图片证据
const evidenceImages = [...document.querySelectorAll('img')]
  .map((img) => {
    try {
      return new URL(img.src, location.href).pathname
    } catch {
      return ''
    }
  })
  .filter(Boolean)

const navigation = registerNavigation({
  url: `${location.pathname}${location.search}`,
  version,
  evidenceImages,
})

const logList = document.querySelector('#shift-log')

function logLine(text) {
  if (!logList) return
  const item = document.createElement('li')
  item.textContent = text
  logList.append(item)
}

function rectLike(rect) {
  if (!rect) return { x: 0, y: 0, width: 0, height: 0 }
  return {
    x: Math.round(rect.x * 10) / 10,
    y: Math.round(rect.y * 10) / 10,
    width: Math.round(rect.width * 10) / 10,
    height: Math.round(rect.height * 10) / 10,
  }
}

function describeNode(node) {
  if (!node || !node.tagName) return '未知节点'
  let text = node.tagName.toLowerCase()
  if (node.id) text += `#${node.id}`
  if (node.classList && node.classList.length) {
    text += `.${[...node.classList].slice(0, 2).join('.')}`
  }
  return text
}

function sourceSrc(node) {
  try {
    if (node && node.tagName === 'IMG' && node.src) {
      return new URL(node.src, location.href).pathname
    }
  } catch {
    /* 忽略取址异常 */
  }
  return undefined
}

logLine(`导航 ${navigation.id}（版本 ${navigation.version}）已登记，等待布局偏移…`)

if ('PerformanceObserver' in window) {
  const observer = new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      const sources = (entry.sources || []).map((source) => ({
        node: describeNode(source.node),
        src: sourceSrc(source.node),
        previousRect: rectLike(source.previousRect),
        currentRect: rectLike(source.currentRect),
      }))
      // 立即落盘：即使复盘窗口已经另开，迟到的偏移仍能从原导航查到
      const event = appendShiftEvent(navigation.id, {
        startTime: entry.startTime,
        value: entry.value,
        hadRecentInput: Boolean(entry.hadRecentInput),
        sources,
      })
      logLine(
        `偏移 ${event.id}：${event.startTime.toFixed(0)}ms ｜ 分值 ${event.value.toFixed(3)} ｜ ` +
          `近期输入 ${event.hadRecentInput ? '是' : '否'} ｜ 来源 ${sources.map((s) => s.node).join('、') || '未知'}`,
      )
    }
  })
  observer.observe({ type: 'layout-shift', buffered: true })
} else {
  logLine('当前浏览器不支持 PerformanceObserver，无法登记布局偏移。')
}
