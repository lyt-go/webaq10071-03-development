import type { EntryRow } from '@/data/types'

export const MODULE = 'fcp'
export const ENTITY = '首次绘制'
export const NAME = '首次绘制'
export const OPERATION_TERM = "记录FCP"
export const FIELDS = ["绘制元素", "绘制时刻", "屏幕占比", "登记编号", "负责人", "生效版本", "附注"]
export const REQUIRED_FIELDS = ["绘制元素", "绘制时刻", "屏幕占比"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"记录FCP": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) {
    if (!values[field]?.trim()) errors.push(field)
  }
  const timeStr = values['绘制时刻']?.trim()
  if (timeStr && (isNaN(Number(timeStr)) || Number(timeStr) < 0)) {
    errors.push('绘制时刻必须为非负整数(毫秒)')
  }
  const ratioStr = values['屏幕占比']?.trim()
  if (ratioStr) {
    const num = Number(ratioStr.replace('%', ''))
    if (isNaN(num) || num < 0 || num > 100) {
      errors.push('屏幕占比必须为0-100的百分比值')
    }
  }
  const element = values['绘制元素']?.trim()
  if (element && element.length < 2) {
    errors.push('绘制元素名称过短')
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

export interface FcpStats {
  totalRecords: number
  avgFcpTime: number
  medianFcpTime: number
  p95FcpTime: number
  fastFcp: number
  slowFcp: number
  avgScreenRatio: number
}

export function calculateStats(rows: EntryRow[]): FcpStats {
  const fcpTimes = rows
    .map((row) => Number(row['绘制时刻']))
    .filter((t) => !isNaN(t) && t >= 0)
    .sort((a, b) => a - b)

  const ratios = rows
    .map((row) => {
      const val = String(row['屏幕占比'] ?? '0').replace('%', '')
      return Number(val) || 0
    })
    .filter((r) => r > 0)

  const p95Index = Math.ceil(fcpTimes.length * 0.95) - 1

  return {
    totalRecords: rows.length,
    avgFcpTime: fcpTimes.length > 0 ? Math.round(fcpTimes.reduce((s, v) => s + v, 0) / fcpTimes.length) : 0,
    medianFcpTime: fcpTimes.length > 0 ? fcpTimes[Math.floor(fcpTimes.length / 2)] : 0,
    p95FcpTime: fcpTimes.length > 0 ? fcpTimes[Math.max(0, p95Index)] : 0,
    fastFcp: fcpTimes.filter((t) => t < 1000).length,
    slowFcp: fcpTimes.filter((t) => t > 2500).length,
    avgScreenRatio: ratios.length > 0 ? Math.round(ratios.reduce((s, v) => s + v, 0) / ratios.length) : 0,
  }
}

export function getElementDistribution(rows: EntryRow[]): { element: string; count: number; avgFcp: number; avgRatio: number }[] {
  const map = new Map<string, { count: number; totalFcp: number; totalRatio: number }>()
  for (const row of rows) {
    const element = String(row['绘制元素'] ?? '未知')
    const fcp = Number(row['绘制时刻']) || 0
    const ratio = parseFloat(String(row['屏幕占比'] ?? '0').replace('%', '')) || 0
    const existing = map.get(element) ?? { count: 0, totalFcp: 0, totalRatio: 0 }
    existing.count++
    existing.totalFcp += fcp
    existing.totalRatio += ratio
    map.set(element, existing)
  }
  return Array.from(map.entries())
    .map(([element, data]) => ({
      element,
      count: data.count,
      avgFcp: data.count > 0 ? Math.round(data.totalFcp / data.count) : 0,
      avgRatio: data.count > 0 ? Math.round(data.totalRatio / data.count) : 0,
    }))
    .sort((a, b) => b.count - a.count)
}

export function classifyFcpPerformance(fcp: number): 'good' | 'needs_improvement' | 'poor' {
  if (fcp < 1800) return 'good'
  if (fcp < 3000) return 'needs_improvement'
  return 'poor'
}