import type { EntryRow } from '@/data/types'

export const MODULE = 'export'
export const ENTITY = '导出报告'
export const NAME = '导出报告'
export const OPERATION_TERM = "导出报告"
export const FIELDS = ["报告格式", "覆盖日期", "生成时刻", "登记编号", "负责人", "生效版本", "附注"]
export const REQUIRED_FIELDS = ["报告格式", "覆盖日期", "生成时刻"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"导出报告": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) {
    if (!values[field]?.trim()) errors.push(field)
  }
  const format = values['报告格式']?.trim()
  const validFormats = ['CSV', 'JSON', 'PDF', 'Excel', 'HTML', 'Markdown', 'XML']
  if (format && !validFormats.some((f) => format.toUpperCase() === f)) {
    errors.push('报告格式不合法(支持:CSV/JSON/PDF/Excel/HTML)')
  }
  const date = values['覆盖日期']?.trim()
  if (date) {
    const parsed = Date.parse(date)
    if (isNaN(parsed)) {
      errors.push('覆盖日期格式无效(需为ISO日期格式，如2026-09-01)')
    }
  }
  const timeStr = values['生成时刻']?.trim()
  if (timeStr) {
    const parsed = Date.parse(timeStr)
    if (isNaN(parsed)) {
      errors.push('生成时刻格式无效(需为ISO日期格式，如2026-09-01T10:30:00)')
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

export interface ExportStats {
  totalExports: number
  csvExports: number
  jsonExports: number
  pdfExports: number
  otherExports: number
  confirmedExports: number
  recentExports: number
}

export function calculateStats(rows: EntryRow[]): ExportStats {
  const csvCount = rows.filter((row) => {
    const f = String(row['报告格式'] ?? '').toUpperCase()
    return f === 'CSV'
  }).length
  const jsonCount = rows.filter((row) => {
    const f = String(row['报告格式'] ?? '').toUpperCase()
    return f === 'JSON'
  }).length
  const pdfCount = rows.filter((row) => {
    const f = String(row['报告格式'] ?? '').toUpperCase()
    return f === 'PDF'
  }).length

  const confirmed = rows.filter((row) => row.status === '已确认').length

  const now = Date.now()
  const recent = rows.filter((row) => {
    const timeStr = String(row['生成时刻'] ?? '')
    const parsed = Date.parse(timeStr)
    return !isNaN(parsed) && (now - parsed) < 7 * 24 * 60 * 60 * 1000
  }).length

  return {
    totalExports: rows.length,
    csvExports: csvCount,
    jsonExports: jsonCount,
    pdfExports: pdfCount,
    otherExports: rows.length - csvCount - jsonCount - pdfCount,
    confirmedExports: confirmed,
    recentExports: recent,
  }
}

export function getFormatDistribution(rows: EntryRow[]): { format: string; count: number; confirmed: number }[] {
  const map = new Map<string, { count: number; confirmed: number }>()
  for (const row of rows) {
    const format = (String(row['报告格式'] ?? '未知')).toUpperCase()
    const existing = map.get(format) ?? { count: 0, confirmed: 0 }
    existing.count++
    if (row.status === '已确认') existing.confirmed++
    map.set(format, existing)
  }
  return Array.from(map.entries())
    .map(([format, data]) => ({ format, count: data.count, confirmed: data.confirmed }))
    .sort((a, b) => b.count - a.count)
}

export function getDateDistribution(rows: EntryRow[]): { date: string; count: number }[] {
  const map = new Map<string, number>()
  for (const row of rows) {
    const dateVal = String(row['覆盖日期'] ?? '')
    const date = dateVal.split('T')[0] || dateVal.split(' ')[0] || dateVal
    map.set(date, (map.get(date) ?? 0) + 1)
  }
  return Array.from(map.entries())
    .map(([date, count]) => ({ date, count }))
    .sort((a, b) => a.date.localeCompare(b.date))
}