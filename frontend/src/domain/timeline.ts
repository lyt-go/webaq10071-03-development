import type { EntryRow } from '@/data/types'

export const MODULE = 'timeline'
export const ENTITY = '加载序列'
export const NAME = '加载序列'
export const OPERATION_TERM = "记录序列"
export const FIELDS = ["页面路径", "起始时刻", "就绪时刻", "登记编号", "负责人", "生效版本", "附注"]
export const REQUIRED_FIELDS = ["页面路径", "起始时刻", "就绪时刻"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"记录序列": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) {
    if (!values[field]?.trim()) errors.push(field)
  }
  const pagePath = values['页面路径']?.trim()
  if (pagePath && !pagePath.startsWith('/')) {
    errors.push('页面路径必须以"/"开头')
  }
  const startTime = values['起始时刻']?.trim()
  if (startTime && isNaN(Number(startTime))) {
    errors.push('起始时刻必须为数值(毫秒)')
  }
  const readyTime = values['就绪时刻']?.trim()
  if (readyTime && isNaN(Number(readyTime))) {
    errors.push('就绪时刻必须为数值(毫秒)')
  }
  if (startTime && readyTime && Number(startTime) >= Number(readyTime)) {
    errors.push('就绪时刻必须大于起始时刻')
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

export interface TimelineStats {
  totalSequences: number
  avgLoadTime: number
  medianLoadTime: number
  p95LoadTime: number
  minLoadTime: number
  maxLoadTime: number
  fastSequences: number
  slowSequences: number
  confirmationRate: number
}

export function calculateStats(rows: EntryRow[]): TimelineStats {
  const confirmed = rows.filter((row) => row.status === '已确认')
  const loadTimes = rows
    .map((row) => {
      const start = Number(row['起始时刻'])
      const ready = Number(row['就绪时刻'])
      return isNaN(start) || isNaN(ready) ? null : ready - start
    })
    .filter((t): t is number => t !== null && t > 0)
    .sort((a, b) => a - b)

  const avg = loadTimes.length > 0 ? loadTimes.reduce((s, v) => s + v, 0) / loadTimes.length : 0
  const median = loadTimes.length > 0 ? loadTimes[Math.floor(loadTimes.length / 2)] : 0
  const p95Index = Math.ceil(loadTimes.length * 0.95) - 1
  const p95 = loadTimes.length > 0 ? loadTimes[Math.max(0, p95Index)] : 0

  return {
    totalSequences: rows.length,
    avgLoadTime: Math.round(avg),
    medianLoadTime: median,
    p95LoadTime: p95,
    minLoadTime: loadTimes[0] ?? 0,
    maxLoadTime: loadTimes[loadTimes.length - 1] ?? 0,
    fastSequences: loadTimes.filter((t) => t < 300).length,
    slowSequences: loadTimes.filter((t) => t > 3000).length,
    confirmationRate: rows.length > 0 ? Math.round((confirmed.length / rows.length) * 100) : 0,
  }
}

export function getPagePathDistribution(rows: EntryRow[]): { path: string; count: number; avgTime: number }[] {
  const map = new Map<string, { count: number; totalTime: number }>()
  for (const row of rows) {
    const path = String(row['页面路径'] ?? '未知')
    const start = Number(row['起始时刻']) || 0
    const ready = Number(row['就绪时刻']) || 0
    const loadTime = ready - start
    const existing = map.get(path) ?? { count: 0, totalTime: 0 }
    existing.count++
    if (loadTime > 0) existing.totalTime += loadTime
    map.set(path, existing)
  }
  return Array.from(map.entries())
    .map(([path, data]) => ({
      path,
      count: data.count,
      avgTime: data.count > 0 ? Math.round(data.totalTime / data.count) : 0,
    }))
    .sort((a, b) => b.count - a.count)
}

export function classifyPerformance(avgLoadTime: number): 'excellent' | 'good' | 'needs_improvement' | 'poor' {
  if (avgLoadTime < 500) return 'excellent'
  if (avgLoadTime < 1500) return 'good'
  if (avgLoadTime < 3000) return 'needs_improvement'
  return 'poor'
}