import type { EntryRow } from '@/data/types'

export const MODULE = 'dns'
export const ENTITY = 'DNS解析'
export const NAME = 'DNS解析'
export const OPERATION_TERM = "记录解析"
export const FIELDS = ["解析域名", "解析耗时", "返回地址", "登记编号", "负责人", "生效版本", "附注"]
export const REQUIRED_FIELDS = ["解析域名", "解析耗时", "返回地址"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"记录解析": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) {
    if (!values[field]?.trim()) errors.push(field)
  }
  const domain = values['解析域名']?.trim()
  if (domain) {
    if (domain.startsWith('http://') || domain.startsWith('https://')) {
      errors.push('解析域名不应包含协议头')
    }
    if (!domain.includes('.')) {
      errors.push('解析域名格式无效')
    }
  }
  const costStr = values['解析耗时']?.trim()
  if (costStr && (isNaN(Number(costStr)) || Number(costStr) < 0)) {
    errors.push('解析耗时必须为非负整数(毫秒)')
  }
  const address = values['返回地址']?.trim()
  if (address && !/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(address.split(',')[0].trim())) {
    errors.push('返回地址格式应为IPv4地址')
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

export interface DnsStats {
  totalRecords: number
  avgResolveTime: number
  medianResolveTime: number
  maxResolveTime: number
  domainsResolved: number
  slowResolves: number
  timeouts: number
}

export function calculateStats(rows: EntryRow[]): DnsStats {
  const times = rows
    .map((row) => Number(row['解析耗时']))
    .filter((t) => !isNaN(t) && t >= 0)
    .sort((a, b) => a - b)

  const domains = new Set(rows.map((row) => String(row['解析域名'] ?? ''))).size

  return {
    totalRecords: rows.length,
    avgResolveTime: times.length > 0 ? Math.round(times.reduce((s, v) => s + v, 0) / times.length) : 0,
    medianResolveTime: times.length > 0 ? times[Math.floor(times.length / 2)] : 0,
    maxResolveTime: times[times.length - 1] ?? 0,
    domainsResolved: domains,
    slowResolves: times.filter((t) => t > 100).length,
    timeouts: times.filter((t) => t > 5000).length,
  }
}

export function getDomainDistribution(rows: EntryRow[]): { domain: string; count: number; avgCost: number }[] {
  const map = new Map<string, { count: number; totalCost: number }>()
  for (const row of rows) {
    const domain = String(row['解析域名'] ?? '未知')
    const cost = Number(row['解析耗时']) || 0
    const existing = map.get(domain) ?? { count: 0, totalCost: 0 }
    existing.count++
    existing.totalCost += cost
    map.set(domain, existing)
  }
  return Array.from(map.entries())
    .map(([domain, data]) => ({
      domain,
      count: data.count,
      avgCost: data.count > 0 ? Math.round(data.totalCost / data.count) : 0,
    }))
    .sort((a, b) => b.count - a.count)
}

export function detectDnsAnomalies(rows: EntryRow[]): { domain: string; cost: number; reason: string }[] {
  const anomalies: { domain: string; cost: number; reason: string }[] = []
  for (const row of rows) {
    const domain = String(row['解析域名'] ?? '')
    const cost = Number(row['解析耗时']) || 0
    if (cost > 5000) {
      anomalies.push({ domain, cost, reason: '解析超时(>5秒)' })
    } else if (cost > 500) {
      anomalies.push({ domain, cost, reason: '解析缓慢(>500ms)' })
    }
  }
  return anomalies.sort((a, b) => b.cost - a.cost)
}