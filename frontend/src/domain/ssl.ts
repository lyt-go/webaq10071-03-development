import type { EntryRow } from '@/data/types'

export const MODULE = 'ssl'
export const ENTITY = 'TLS握手'
export const NAME = 'TLS握手'
export const OPERATION_TERM = "记录TLS"
export const FIELDS = ["证书域名", "协议版本", "握手耗时", "登记编号", "负责人", "生效版本", "附注"]
export const REQUIRED_FIELDS = ["证书域名", "协议版本", "握手耗时"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"记录TLS": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) {
    if (!values[field]?.trim()) errors.push(field)
  }
  const domain = values['证书域名']?.trim()
  if (domain && !domain.includes('.')) {
    errors.push('证书域名格式无效')
  }
  const version = values['协议版本']?.trim()
  const validVersions = ['TLS 1.2', 'TLS 1.3', 'SSL 3.0', 'TLS 1.1', 'TLS 1.0']
  if (version && !validVersions.some((v) => version.includes(v.replace(' ', '')) || version.includes(v))) {
    errors.push('协议版本不合法(支持TLS 1.0-1.3)')
  }
  const costStr = values['握手耗时']?.trim()
  if (costStr && (isNaN(Number(costStr)) || Number(costStr) < 0)) {
    errors.push('握手耗时必须为非负整数(毫秒)')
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

export interface TlsStats {
  totalRecords: number
  avgHandshakeTime: number
  medianHandshakeTime: number
  tls12Count: number
  tls13Count: number
  tls13Ratio: number
  maxHandshakeTime: number
}

export function calculateStats(rows: EntryRow[]): TlsStats {
  const times = rows
    .map((row) => Number(row['握手耗时']))
    .filter((t) => !isNaN(t) && t >= 0)
    .sort((a, b) => a - b)

  const tls12 = rows.filter((row) => {
    const v = String(row['协议版本'] ?? '')
    return v.includes('1.2')
  }).length
  const tls13 = rows.filter((row) => {
    const v = String(row['协议版本'] ?? '')
    return v.includes('1.3')
  }).length

  return {
    totalRecords: rows.length,
    avgHandshakeTime: times.length > 0 ? Math.round(times.reduce((s, v) => s + v, 0) / times.length) : 0,
    medianHandshakeTime: times.length > 0 ? times[Math.floor(times.length / 2)] : 0,
    tls12Count: tls12,
    tls13Count: tls13,
    tls13Ratio: rows.length > 0 ? Math.round((tls13 / rows.length) * 100) : 0,
    maxHandshakeTime: times[times.length - 1] ?? 0,
  }
}

export function getProtocolDistribution(rows: EntryRow[]): { protocol: string; count: number; avgHandshake: number }[] {
  const map = new Map<string, { count: number; totalTime: number }>()
  for (const row of rows) {
    const protocol = String(row['协议版本'] ?? '未知')
    const time = Number(row['握手耗时']) || 0
    const existing = map.get(protocol) ?? { count: 0, totalTime: 0 }
    existing.count++
    existing.totalTime += time
    map.set(protocol, existing)
  }
  return Array.from(map.entries())
    .map(([protocol, data]) => ({
      protocol,
      count: data.count,
      avgHandshake: data.count > 0 ? Math.round(data.totalTime / data.count) : 0,
    }))
    .sort((a, b) => b.count - a.count)
}

export function detectTlsAnomalies(rows: EntryRow[]): { domain: string; protocol: string; cost: number; reason: string }[] {
  const anomalies: { domain: string; protocol: string; cost: number; reason: string }[] = []
  for (const row of rows) {
    const domain = String(row['证书域名'] ?? '')
    const protocol = String(row['协议版本'] ?? '')
    const cost = Number(row['握手耗时']) || 0
    if (protocol.includes('1.0') || protocol.includes('1.1')) {
      anomalies.push({ domain, protocol, cost, reason: '使用已过时的TLS版本' })
    }
    if (cost > 3000) {
      anomalies.push({ domain, protocol, cost, reason: 'TLS握手超时(>3秒)' })
    }
  }
  return anomalies.sort((a, b) => b.cost - a.cost)
}