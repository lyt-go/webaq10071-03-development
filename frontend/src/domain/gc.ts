import type { EntryRow } from '@/data/types'

export const MODULE = 'gc'
export const ENTITY = '内存回收'
export const NAME = '内存回收'
export const OPERATION_TERM = "记录GC"
export const FIELDS = ["回收类型", "回收时刻", "释放体积", "登记编号", "负责人", "生效版本", "附注"]
export const REQUIRED_FIELDS = ["回收类型", "回收时刻", "释放体积"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"记录GC": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) {
    if (!values[field]?.trim()) errors.push(field)
  }
  const gcType = values['回收类型']?.trim()
  const validTypes = ['Minor GC', 'Major GC', 'Full GC', 'Scavenge', 'Mark-Sweep', 'Mark-Compact', 'Incremental GC']
  if (gcType && !validTypes.some((t) => gcType.includes(t))) {
    errors.push('回收类型不合法(支持:Minor GC/Major GC/Full GC等)')
  }
  const timeStr = values['回收时刻']?.trim()
  if (timeStr && (isNaN(Number(timeStr)) || Number(timeStr) < 0)) {
    errors.push('回收时刻必须为非负整数(毫秒)')
  }
  const memoryStr = values['释放体积']?.trim()
  if (memoryStr) {
    const num = parseFloat(memoryStr.replace(/[KMG]B/i, '').replace('B', ''))
    if (isNaN(num) || num <= 0) {
      errors.push('释放体积必须为正数(支持KB/MB/GB单位)')
    }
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

export interface GcStats {
  totalGcs: number
  totalFreedMemory: number
  avgFreedMemory: number
  maxFreedMemory: number
  minorGcCount: number
  fullGcCount: number
  fullGcRatio: number
  avgGcInterval: number
}

export function calculateStats(rows: EntryRow[]): GcStats {
  const memories = rows
    .map((row) => {
      const val = String(row['释放体积'] ?? '0')
      const num = parseFloat(val.replace(/[^0-9.]/g, ''))
      return isNaN(num) ? 0 : num
    })
    .filter((m) => m > 0)

  const minorGc = rows.filter((row) => {
    const t = String(row['回收类型'] ?? '')
    return t.includes('Minor') || t.includes('Scavenge')
  }).length
  const fullGc = rows.filter((row) => {
    const t = String(row['回收类型'] ?? '')
    return t.includes('Full') || t.includes('Major')
  }).length

  const times = rows
    .map((row) => Number(row['回收时刻']))
    .filter((t) => !isNaN(t) && t >= 0)
    .sort((a, b) => a - b)

  const intervals: number[] = []
  for (let i = 1; i < times.length; i++) {
    intervals.push(times[i] - times[i - 1])
  }

  return {
    totalGcs: rows.length,
    totalFreedMemory: memories.reduce((s, v) => s + v, 0),
    avgFreedMemory: memories.length > 0 ? Math.round(memories.reduce((s, v) => s + v, 0) / memories.length) : 0,
    maxFreedMemory: Math.max(...memories, 0),
    minorGcCount: minorGc,
    fullGcCount: fullGc,
    fullGcRatio: rows.length > 0 ? Math.round((fullGc / rows.length) * 100) : 0,
    avgGcInterval: intervals.length > 0 ? Math.round(intervals.reduce((s, v) => s + v, 0) / intervals.length) : 0,
  }
}

export function getGcTypeDistribution(rows: EntryRow[]): { type: string; count: number; totalFreed: number }[] {
  const map = new Map<string, { count: number; totalFreed: number }>()
  for (const row of rows) {
    const type = String(row['回收类型'] ?? '未知')
    const freed = parseFloat(String(row['释放体积'] ?? '0').replace(/[^0-9.]/g, '')) || 0
    const existing = map.get(type) ?? { count: 0, totalFreed: 0 }
    existing.count++
    existing.totalFreed += freed
    map.set(type, existing)
  }
  return Array.from(map.entries())
    .map(([type, data]) => ({
      type,
      count: data.count,
      totalFreed: data.totalFreed,
    }))
    .sort((a, b) => b.count - a.count)
}

export function detectGcAnomalies(rows: EntryRow[]): { type: string; time: number; freed: number; reason: string }[] {
  const anomalies: { type: string; time: number; freed: number; reason: string }[] = []
  const times = rows
    .map((row) => Number(row['回收时刻']))
    .filter((t) => !isNaN(t) && t >= 0)
    .sort((a, b) => a - b)

  for (let i = 1; i < times.length; i++) {
    const interval = times[i] - times[i - 1]
    if (interval < 50) {
      anomalies.push({
        type: '频繁GC',
        time: times[i],
        freed: 0,
        reason: `GC间隔过短(${interval}ms)`
      })
    }
  }
  return anomalies
}