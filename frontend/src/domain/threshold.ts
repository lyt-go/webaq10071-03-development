import type { EntryRow } from '@/data/types'

export const MODULE = 'threshold'
export const ENTITY = '阈值监控'
export const NAME = '阈值监控'
export const OPERATION_TERM = "确认阈值"
export const FIELDS = ["指标名称", "预设阈值", "达标判定", "登记编号", "负责人", "生效版本", "附注"]
export const REQUIRED_FIELDS = ["指标名称", "预设阈值", "达标判定"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认阈值": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) {
    if (!values[field]?.trim()) errors.push(field)
  }
  const metricName = values['指标名称']?.trim()
  const validMetrics = ['FCP', 'LCP', 'FID', 'TTFB', 'TTI', 'CLS', 'TBT', 'SpeedIndex', 'NDP']
  if (metricName && !validMetrics.some((m) => metricName.includes(m))) {
    errors.push('指标名称不合法(支持:FCP/LCP/FID/TTFB/TTI等Web Vitals)')
  }
  const thresholdStr = values['预设阈值']?.trim()
  if (thresholdStr && (isNaN(Number(thresholdStr)) || Number(thresholdStr) <= 0)) {
    errors.push('预设阈值必须为正数')
  }
  const pass = values['达标判定']?.trim()
  if (pass && !['达标', '未达标', '通过', '不通过', 'pass', 'fail'].includes(pass)) {
    errors.push('达标判定必须为 达标/未达标')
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

export interface ThresholdStats {
  totalMetrics: number
  passCount: number
  failCount: number
  passRate: number
  uniqueMetrics: number
  avgThresholdValue: number
}

export function calculateStats(rows: EntryRow[]): ThresholdStats {
  const passed = rows.filter((row) => {
    const v = String(row['达标判定'] ?? '')
    return v === '达标' || v === '通过' || v === 'pass'
  }).length

  const thresholds = rows
    .map((row) => Number(row['预设阈值']))
    .filter((t) => !isNaN(t) && t > 0)

  return {
    totalMetrics: rows.length,
    passCount: passed,
    failCount: rows.length - passed,
    passRate: rows.length > 0 ? Math.round((passed / rows.length) * 100) : 0,
    uniqueMetrics: new Set(rows.map((row) => String(row['指标名称'] ?? ''))).size,
    avgThresholdValue: thresholds.length > 0 ? Math.round(thresholds.reduce((s, v) => s + v, 0) / thresholds.length) : 0,
  }
}

export function getMetricThresholds(rows: EntryRow[]): { metric: string; threshold: number; passed: number; failed: number }[] {
  const map = new Map<string, { threshold: number; passed: number; failed: number }>()
  for (const row of rows) {
    const metric = String(row['指标名称'] ?? '未知')
    const threshold = Number(row['预设阈值']) || 0
    const isPassed = ['达标', '通过', 'pass'].includes(String(row['达标判定'] ?? '').trim())
    const existing = map.get(metric) ?? { threshold: 0, passed: 0, failed: 0 }
    if (threshold > existing.threshold) existing.threshold = threshold
    if (isPassed) existing.passed++
    else existing.failed++
    map.set(metric, existing)
  }
  return Array.from(map.entries())
    .map(([metric, data]) => ({
      metric,
      threshold: data.threshold,
      passed: data.passed,
      failed: data.failed,
    }))
    .sort((a, b) => b.failed - a.failed)
}

export function detectThresholdViolations(rows: EntryRow[]): { metric: string; threshold: number; reason: string }[] {
  return rows
    .filter((row) => {
      const v = String(row['达标判定'] ?? '')
      return v === '未达标' || v === '不通过' || v === 'fail'
    })
    .map((row) => ({
      metric: String(row['指标名称'] ?? ''),
      threshold: Number(row['预设阈值']) || 0,
      reason: `${String(row['指标名称'] ?? '')}未达到阈值${Number(row['预设阈值']) || 0}`,
    }))
    .sort((a, b) => b.threshold - a.threshold)
}

export function calculateHealthScore(rows: EntryRow[]): number {
  const stats = calculateStats(rows)
  if (stats.totalMetrics === 0) return 100
  return stats.passRate
}

export function webVitalsThresholds(): Record<string, { good: number; poor: number; unit: string }> {
  return {
    LCP: { good: 2500, poor: 4000, unit: 'ms' },
    FID: { good: 100, poor: 300, unit: 'ms' },
    FCP: { good: 1800, poor: 3000, unit: 'ms' },
    TTFB: { good: 800, poor: 1800, unit: 'ms' },
    TTI: { good: 3800, poor: 7300, unit: 'ms' },
    CLS: { good: 0.1, poor: 0.25, unit: 'score' },
    TBT: { good: 200, poor: 600, unit: 'ms' },
  }
}