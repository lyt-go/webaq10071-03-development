import type { EntryRow } from '@/data/types'

export const MODULE = 'tti'
export const ENTITY = '交互就绪'
export const NAME = '交互就绪'
export const OPERATION_TERM = "确认TTI"
export const FIELDS = ["就绪时刻", "长任务数", "阻塞因素", "登记编号", "负责人", "生效版本", "附注"]
export const REQUIRED_FIELDS = ["就绪时刻", "长任务数", "阻塞因素"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认TTI": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) {
    if (!values[field]?.trim()) errors.push(field)
  }
  const timeStr = values['就绪时刻']?.trim()
  if (timeStr && (isNaN(Number(timeStr)) || Number(timeStr) < 0)) {
    errors.push('就绪时刻必须为非负整数(毫秒)')
  }
  const longTaskStr = values['长任务数']?.trim()
  if (longTaskStr && (isNaN(Number(longTaskStr)) || Number(longTaskStr) < 0 || !Number.isInteger(Number(longTaskStr)))) {
    errors.push('长任务数必须为非负整数')
  }
  const blockFactor = values['阻塞因素']?.trim()
  if (blockFactor && blockFactor.length < 2) {
    errors.push('阻塞因素描述过短')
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

export interface TtiStats {
  totalRecords: number
  avgTtiTime: number
  medianTtiTime: number
  avgLongTasks: number
  totalLongTasks: number
  pagesWithLongTasks: number
  pagesWithoutLongTasks: number
}

export function calculateStats(rows: EntryRow[]): TtiStats {
  const ttiTimes = rows
    .map((row) => Number(row['就绪时刻']))
    .filter((t) => !isNaN(t) && t >= 0)
    .sort((a, b) => a - b)

  const longTasks = rows
    .map((row) => Number(row['长任务数']) || 0)
    .filter((t) => t > 0)

  return {
    totalRecords: rows.length,
    avgTtiTime: ttiTimes.length > 0 ? Math.round(ttiTimes.reduce((s, v) => s + v, 0) / ttiTimes.length) : 0,
    medianTtiTime: ttiTimes.length > 0 ? ttiTimes[Math.floor(ttiTimes.length / 2)] : 0,
    avgLongTasks: longTasks.length > 0 ? Math.round(longTasks.reduce((s, v) => s + v, 0) / longTasks.length) : 0,
    totalLongTasks: longTasks.reduce((s, v) => s + v, 0),
    pagesWithLongTasks: longTasks.length,
    pagesWithoutLongTasks: rows.length - longTasks.length,
  }
}

export function getBlockFactorDistribution(rows: EntryRow[]): { factor: string; count: number; avgTti: number }[] {
  const map = new Map<string, { count: number; totalTti: number }>()
  for (const row of rows) {
    const factor = String(row['阻塞因素'] ?? '未知')
    const tti = Number(row['就绪时刻']) || 0
    const existing = map.get(factor) ?? { count: 0, totalTti: 0 }
    existing.count++
    existing.totalTti += tti
    map.set(factor, existing)
  }
  return Array.from(map.entries())
    .map(([factor, data]) => ({
      factor,
      count: data.count,
      avgTti: data.count > 0 ? Math.round(data.totalTti / data.count) : 0,
    }))
    .sort((a, b) => b.count - a.count)
}

export function detectTtiAnomalies(rows: EntryRow[]): { tti: number; longTasks: number; reason: string }[] {
  const anomalies: { tti: number; longTasks: number; reason: string }[] = []
  for (const row of rows) {
    const tti = Number(row['就绪时刻']) || 0
    const longTasks = Number(row['长任务数']) || 0
    if (tti > 5000) {
      anomalies.push({ tti, longTasks, reason: 'TTI超时(>5秒)' })
    } else if (longTasks > 10) {
      anomalies.push({ tti, longTasks, reason: '长任务过多(>10个)' })
    }
  }
  return anomalies.sort((a, b) => b.tti - a.tti)
}

export function classifyTtiPerformance(tti: number): 'good' | 'needs_improvement' | 'poor' {
  if (tti < 3800) return 'good'
  if (tti < 7300) return 'needs_improvement'
  return 'poor'
}