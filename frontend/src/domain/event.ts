import type { EntryRow } from '@/data/types'

export const MODULE = 'event'
export const ENTITY = '事件处理'
export const NAME = '事件处理'
export const OPERATION_TERM = "记录事件"
export const FIELDS = ["事件类型", "捕获时间", "处理耗时", "登记编号", "负责人", "生效版本", "附注"]
export const REQUIRED_FIELDS = ["事件类型", "捕获时间", "处理耗时"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"记录事件": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) {
    if (!values[field]?.trim()) errors.push(field)
  }
  const eventType = values['事件类型']?.trim()
  const validEvents = ['click', 'keydown', 'keyup', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'touchstart', 'touchend', 'input', 'scroll', 'wheel', 'focus', 'blur', 'resize']
  if (eventType && !validEvents.includes(eventType)) {
    errors.push('事件类型不合法，请使用标准Web事件类型')
  }
  const timeStr = values['捕获时间']?.trim()
  if (timeStr) {
    const parsed = Date.parse(timeStr)
    if (isNaN(parsed)) {
      errors.push('捕获时间格式无效(需为ISO日期格式，如2026-09-01)')
    }
  }
  const costStr = values['处理耗时']?.trim()
  if (costStr && (isNaN(Number(costStr)) || Number(costStr) < 0)) {
    errors.push('处理耗时必须为非负整数(毫秒)')
  }
  return errors
}

export function actionTarget(action: string): string | undefined {
  return ACTION_RULES[action]
}

export function domainSnapshot(rows: EntryRow[]) {
  return {
    module: MODULE,
    entity: ENTITY,
    artifact: `${ENTITY}状态记录`,
    count: rows.length,
    abnormal: rows.filter((row) => row.abnormal).length,
    byStatus: Object.fromEntries(
      STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length]),
    ),
  }
}

export interface EventStats {
  totalEvents: number
  avgProcessTime: number
  medianProcessTime: number
  p95ProcessTime: number
  maxProcessTime: number
  totalProcessTime: number
  uniqueEventTypes: number
}

export function calculateStats(rows: EntryRow[]): EventStats {
  const times = rows
    .map((row) => Number(row['处理耗时']))
    .filter((t) => !isNaN(t) && t >= 0)
    .sort((a, b) => a - b)

  const p95Index = Math.ceil(times.length * 0.95) - 1

  return {
    totalEvents: rows.length,
    avgProcessTime: times.length > 0 ? Math.round(times.reduce((s, v) => s + v, 0) / times.length) : 0,
    medianProcessTime: times.length > 0 ? times[Math.floor(times.length / 2)] : 0,
    p95ProcessTime: times.length > 0 ? times[Math.max(0, p95Index)] : 0,
    maxProcessTime: times[times.length - 1] ?? 0,
    totalProcessTime: times.reduce((s, v) => s + v, 0),
    uniqueEventTypes: new Set(rows.map((row) => String(row['事件类型'] ?? ''))).size,
  }
}

export function getEventTypeDistribution(rows: EntryRow[]): { eventType: string; count: number ;avgProcessTime: number; ratio: number }[] {
  const map = new Map<string, { count: number; totalTime: number }>()
  for (const row of rows) {
    const eventType = String(row['事件类型'] ?? '未知')
    const time = Number(row['处理耗时']) || 0
    const existing = map.get(eventType) ?? { count: 0, totalTime: 0 }
    existing.count++
    existing.totalTime += time
    map.set(eventType, existing)
  }
  return Array.from(map.entries())
    .map(([eventType, data]) => ({
      eventType,
      count: data.count,
      avgProcessTime: data.count > 0 ? Math.round(data.totalTime / data.count) : 0,
      ratio: rows.length > 0 ? Math.round((data.count / rows.length) * 100) : 0,
    }))
    .sort((a, b) => b.count - a.count)
}

export function getTimeDistribution(rows: EntryRow[]): { date: string; count: number; avgTime: number }[] {
  const map = new Map<string, { count: number; totalTime: number }>()
  for (const row of rows) {
    const captureTime = String(row['捕获时间'] ?? '')
    const date = captureTime.split('T')[0] || captureTime.split(' ')[0] || captureTime
    const time = Number(row['处理耗时']) || 0
    const existing = map.get(date) ?? { count: 0, totalTime: 0 }
    existing.count++
    existing.totalTime += time
    map.set(date, existing)
  }
  return Array.from(map.entries())
    .map(([date, data]) => ({
      date,
      count: data.count,
      avgTime: data.count > 0 ? Math.round(data.totalTime / data.count) : 0,
    }))
    .sort((a, b) => a.date.localeCompare(b.date))
}

export function detectEventAnomalies(rows: EntryRow[], threshold: number = 50): { eventType: string; captureTime: string ;processTime: number; reason: string }[] {
  return rows
    .filter((row) => {
      const t = Number(row['处理耗时'])
      return !isNaN(t) && t > threshold
    })
    .map((row) => ({
      eventType: String(row['事件类型'] ?? ''),
      captureTime: String(row['捕获时间'] ?? ''),
      processTime: Number(row['处理耗时']),
      reason: Number(row['处理耗时']) > 300 ? '长任务事件(>300ms)' : '慢事件(>50ms)',
    }))
    .sort((a, b) => b.processTime - a.processTime)
}

export function classifyEventPerformance(avgProcessTime: number): 'good' | 'needs_improvement' | 'poor' {
  if (avgProcessTime < 16) return 'good'
  if (avgProcessTime < 50) return 'needs_improvement'
  return 'poor'
}