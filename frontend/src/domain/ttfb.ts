import type { EntryRow } from '@/data/types'

export const MODULE = 'ttfb'
export const ENTITY = '首字节时间'
export const NAME = '首字节时间'
export const OPERATION_TERM = "确认首字节"
export const FIELDS = ["请求URL", "TTFB毫秒", "服务响应", "登记编号", "负责人", "生效版本", "附注"]
export const REQUIRED_FIELDS = ["请求URL", "TTFB毫秒", "服务响应"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认首字节": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) {
    if (!values[field]?.trim()) errors.push(field)
  }
  const url = values['请求URL']?.trim()
  if (url && !url.startsWith('/') && !url.startsWith('http')) {
    errors.push('请求URL需以/或http开头')
  }
  const ttfbStr = values['TTFB毫秒']?.trim()
  if (ttfbStr && (isNaN(Number(ttfbStr)) || Number(ttfbStr) < 0)) {
    errors.push('TTFB毫秒必须为非负整数')
  }
  const response = values['服务响应']?.trim()
  if (response && !/^\d{3}$/.test(response)) {
    errors.push('服务响应应为3位HTTP状态码')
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

export interface TtfbStats {
  totalRequests: number
  avgTtfb: number
  medianTtfb: number
  p95Ttfb: number
  fastRequests: number
  slowRequests: number
  errorRequests: number
}

export function calculateStats(rows: EntryRow[]): TtfbStats {
  const ttfbValues = rows
    .map((row) => Number(row['TTFB毫秒']))
    .filter((t) => !isNaN(t) && t >= 0)
    .sort((a, b) => a - b)

  const p95Index = Math.ceil(ttfbValues.length * 0.95) - 1
  const errors = rows.filter((row) => {
    const resp = String(row['服务响应'] ?? '')
    const code = Number(resp)
    return code >= 400
  }).length

  return {
    totalRequests: rows.length,
    avgTtfb: ttfbValues.length > 0 ? Math.round(ttfbValues.reduce((s, v) => s + v, 0) / ttfbValues.length) : 0,
    medianTtfb: ttfbValues.length > 0 ? ttfbValues[Math.floor(ttfbValues.length / 2)] : 0,
    p95Ttfb: ttfbValues.length > 0 ? ttfbValues[Math.max(0, p95Index)] : 0,
    fastRequests: ttfbValues.filter((t) => t < 200).length,
    slowRequests: ttfbValues.filter((t) => t > 1000).length,
    errorRequests: errors,
  }
}

export function getUrlDistribution(rows: EntryRow[]): { url: string; count: number; avgTtfb: number; errorRate: number }[] {
  const map = new Map<string, { count: number; totalTtfb: number; errors: number }>()
  for (const row of rows) {
    const url = String(row['请求URL'] ?? '未知')
    const ttfb = Number(row['TTFB毫秒']) || 0
    const resp = Number(row['服务响应']) || 0
    const existing = map.get(url) ?? { count: 0, totalTtfb: 0, errors: 0 }
    existing.count++
    existing.totalTtfb += ttfb
    if (resp >= 400) existing.errors++
    map.set(url, existing)
  }
  return Array.from(map.entries())
    .map(([url, data]) => ({
      url,
      count: data.count,
      avgTtfb: data.count > 0 ? Math.round(data.totalTtfb / data.count) : 0,
      errorRate: data.count > 0 ? Math.round((data.errors / data.count) * 100) : 0,
    }))
    .sort((a, b) => b.count - a.count)
}

export function classifyTtfb(ttfb: number): 'excellent' | 'good' | 'poor' {
  if (ttfb < 200) return 'excellent'
  if (ttfb < 800) return 'good'
  return 'poor'
}