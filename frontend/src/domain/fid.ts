import type { EntryRow } from '@/data/types'

export const MODULE = 'fid'
export const ENTITY = '首次输入'
export const NAME = '首次输入'
export const OPERATION_TERM = "记录FID"
export const FIELDS = ["事件类型", "输入延迟", "处理耗时", "登记编号", "负责人", "生效版本", "附注"]
export const REQUIRED_FIELDS = ["事件类型", "输入延迟", "处理耗时"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"记录FID": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) {
    if (!values[field]?.trim()) errors.push(field)
  }
  const delayStr = values['输入延迟']?.trim()
  if (delayStr && (isNaN(Number(delayStr)) || Number(delayStr) < 0)) {
    errors.push('输入延迟必须为非负整数(毫秒)')
  }
  const processStr = values['处理耗时']?.trim()
  if (processStr && (isNaN(Number(processStr)) || Number(processStr) < 0)) {
    errors.push('处理耗时必须为非负整数(毫秒)')
  }
  const eventType = values['事件类型']?.trim()
  const validEvents = ['click', 'keydown', 'keyup', 'mousedown', 'pointerdown', 'touchstart', 'input', 'scroll', 'wheel', 'focusin']
  if (eventType && !validEvents.includes(eventType)) {
    errors.push('事件类型不支持，请使用标准Web事件类型')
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

export interface FidStats {
  totalRecords: number
  avgInputDelay: number
  medianInputDelay: number
  p95InputDelay: number
  avgProcessTime: number
  totalEndToEnd: number
  fastResponses: number
  slowResponses: number
}

export function calculateStats(rows: EntryRow[]): FidStats {
  const delays = rows
    .map((row) => Number(row['输入延迟']))
    .filter((t) => !isNaN(t) && t >= 0)
    .sort((a, b) => a - b)
  const processTimes = rows
    .map((row) => Number(row['处理耗时']))
    .filter((t) => !isNaN(t) && t >= 0)

  const p95Index = Math.ceil(delays.length * 0.95) - 1

  return {
    totalRecords: rows.length,
    avgInputDelay: delays.length > 0 ? Math.round(delays.reduce((s, v) => s + v, 0) / delays.length) : 0,
    medianInputDelay: delays.length > 0 ? delays[Math.floor(delays.length / 2)] : 0,
    p95InputDelay: delays.length > 0 ? delays[Math.max(0, p95Index)] : 0,
    avgProcessTime: processTimes.length > 0 ? Math.round(processTimes.reduce((s, v) => s + v, 0) / processTimes.length) : 0,
    totalEndToEnd: Math.round(
      delays.reduce((s, v, i) => s + v + (processTimes[i] ?? 0), 0),
    ),
    fastResponses: delays.filter((t) => t < 100).length,
    slowResponses: delays.filter((t) => t > 300).length,
  }
}

export function getEventTypeDistribution(rows: EntryRow[]): { eventType: string; count: number; avgDelay: number; avgProcess: number }[] {
  const map = new Map<string, { count: number; totalDelay: number; totalProcess: number }>()
  for (const row of rows) {
    const eventType = String(row['事件类型'] ?? '未知')
    const delay = Number(row['输入延迟']) || 0
    const process = Number(row['处理耗时']) || 0
    const existing = map.get(eventType) ?? { count: 0, totalDelay: 0, totalProcess: 0 }
    existing.count++
    existing.totalDelay += delay
    existing.totalProcess += process
    map.set(eventType, existing)
  }
  return Array.from(map.entries())
    .map(([eventType, data]) => ({
      eventType,
      count: data.count,
      avgDelay: data.count > 0 ? Math.round(data.totalDelay / data.count) : 0,
      avgProcess: data.count > 0 ? Math.round(data.totalProcess / data.count) : 0,
    }))
    .sort((a, b) => b.count - a.count)
}

export function classifyFidPerformance(inputDelay: number): 'good' | 'needs_improvement' | 'poor' {
  if (inputDelay < 100) return 'good'
  if (inputDelay < 300) return 'needs_improvement'
  return 'poor'
}