import type { EntryRow } from '@/data/types'

export const MODULE = 'priority'
export const ENTITY = '加载优先级'
export const NAME = '加载优先级'
export const OPERATION_TERM = "确认优先级"
export const FIELDS = ["资源路径", "请求优先级", "获取次序", "登记编号", "负责人", "生效版本", "附注"]
export const REQUIRED_FIELDS = ["资源路径", "请求优先级", "获取次序"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认优先级": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) {
    if (!values[field]?.trim()) errors.push(field)
  }
  const priority = values['请求优先级']?.trim()
  const validPriorities = ['Highest', 'High', 'Medium', 'Low', 'Lowest', 'VeryHigh', 'Idle']
  if (priority && !validPriorities.some((p) => priority.includes(p))) {
    errors.push('请求优先级不合法(支持:Highest/High/Medium/Low/Lowest)')
  }
  const orderStr = values['获取次序']?.trim()
  if (orderStr && (isNaN(Number(orderStr)) || Number(orderStr) < 1 || !Number.isInteger(Number(orderStr)))) {
    errors.push('获取次序必须为正整数(>=1)')
  }
  const path = values['资源路径']?.trim()
  if (path && path.length < 2) {
    errors.push('资源路径过短')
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

export interface PriorityStats {
  totalRecords: number
  criticalCount: number
  normalCount: number
  lowCount: number
  criticalRatio: number
  avgFetchOrder: number
}

export function calculateStats(rows: EntryRow[]): PriorityStats {
  const critical = rows.filter((row) => {
    const p = String(row['请求优先级'] ?? '')
    return p.includes('Highest') || p.includes('High') || p.includes('VeryHigh')
  }).length

  const low = rows.filter((row) => {
    const p = String(row['请求优先级'] ?? '')
    return p.includes('Low') || p.includes('Lowest') || p.includes('Idle')
  }).length

  const orders = rows
    .map((row) => Number(row['获取次序']))
    .filter((o) => !isNaN(o) && o > 0)

  return {
    totalRecords: rows.length,
    criticalCount: critical,
    normalCount: rows.length - critical - low,
    lowCount: low,
    criticalRatio: rows.length > 0 ? Math.round((critical / rows.length) * 100) : 0,
    avgFetchOrder: orders.length > 0 ? Math.round(orders.reduce((s, v) => s + v, 0) / orders.length) : 0,
  }
}

export function getPriorityDistribution(rows: EntryRow[]): { priority: string; count: number; avgOrder: number }[] {
  const map = new Map<string, { count: number; totalOrder: number }>()
  for (const row of rows) {
    const priority = String(row['请求优先级'] ?? '未知')
    const order = Number(row['获取次序']) || 0
    const existing = map.get(priority) ?? { count: 0, totalOrder: 0 }
    existing.count++
    existing.totalOrder += order
    map.set(priority, existing)
  }
  return Array.from(map.entries())
    .map(([priority, data]) => ({
      priority,
      count: data.count,
      avgOrder: data.count > 0 ? Math.round(data.totalOrder / data.count) : 0,
    }))
    .sort((a, b) => b.count - a.count)
}

export function detectPriorityIssues(rows: EntryRow[]): { path: string; priority: string; order: number; reason: string }[] {
  const issues: { path: string; priority: string; order: number; reason: string }[] = []
  for (const row of rows) {
    const path = String(row['资源路径'] ?? '')
    const priority = String(row['请求优先级'] ?? '')
    const order = Number(row['获取次序']) || 0
    if (path.includes('.css') || path.includes('.js')) {
      if (priority.includes('Low') || priority.includes('Lowest')) {
        issues.push({ path, priority, order, reason: '关键资源优先级过低' })
      }
    }
  }
  return issues.sort((a, b) => a.order - b.order)
}

export function normalizePriorityLevel(priority: string): number {
  const levels: Record<string, number> = {
    'Highest': 5, 'VeryHigh': 4, 'High': 4, 'Medium': 3, 'Low': 2, 'Lowest': 1, 'Idle': 0,
  }
  for (const [key, val] of Object.entries(levels)) {
    if (priority.includes(key)) return val
  }
  return 2
}