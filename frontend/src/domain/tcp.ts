import type { EntryRow } from '@/data/types'

export const MODULE = 'tcp'
export const ENTITY = 'TCP连接'
export const NAME = 'TCP连接'
export const OPERATION_TERM = "记录连接"
export const FIELDS = ["目标地址", "握手耗时", "复用标记", "登记编号", "负责人", "生效版本", "附注"]
export const REQUIRED_FIELDS = ["目标地址", "握手耗时", "复用标记"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"记录连接": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) {
    if (!values[field]?.trim()) errors.push(field)
  }
  const addr = values['目标地址']?.trim()
  if (addr && !addr.includes(':')) {
    errors.push('目标地址需包含端口号(格式: host:port)')
  }
  const costStr = values['握手耗时']?.trim()
  if (costStr && (isNaN(Number(costStr)) || Number(costStr) < 0)) {
    errors.push('握手耗时必须为非负整数(毫秒)')
  }
  const reused = values['复用标记']?.trim()
  if (reused && !['是', '否', 'true', 'false'].includes(reused)) {
    errors.push('复用标记必须为 是/否')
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

export interface TcpStats {
  totalConnections: number
  avgHandshakeTime: number
  medianHandshakeTime: number
  reusedConnections: number
  newConnections: number
  reuseRate: number
  maxHandshakeTime: number
}

export function calculateStats(rows: EntryRow[]): TcpStats {
  const times = rows
    .map((row) => Number(row['握手耗时']))
    .filter((t) => !isNaN(t) && t >= 0)
    .sort((a, b) => a - b)

  const reused = rows.filter((row) => {
    const val = String(row['复用标记'] ?? '')
    return val === '是' || val === 'true'
  }).length

  return {
    totalConnections: rows.length,
    avgHandshakeTime: times.length > 0 ? Math.round(times.reduce((s, v) => s + v, 0) / times.length) : 0,
    medianHandshakeTime: times.length > 0 ? times[Math.floor(times.length / 2)] : 0,
    reusedConnections: reused,
    newConnections: rows.length - reused,
    reuseRate: rows.length > 0 ? Math.round((reused / rows.length) * 100) : 0,
    maxHandshakeTime: times[times.length - 1] ?? 0,
  }
}

export function getHostConnectionMap(rows: EntryRow[]): { host: string; connections: number; avgHandshake: number }[] {
  const map = new Map<string, { count: number; totalTime: number }>()
  for (const row of rows) {
    const addr = String(row['目标地址'] ?? '')
    const host = addr.split(':')[0] || addr
    const time = Number(row['握手耗时']) || 0
    const existing = map.get(host) ?? { count: 0, totalTime: 0 }
    existing.count++
    existing.totalTime += time
    map.set(host, existing)
  }
  return Array.from(map.entries())
    .map(([host, data]) => ({
      host,
      connections: data.count,
      avgHandshake: data.count > 0 ? Math.round(data.totalTime / data.count) : 0,
    }))
    .sort((a, b) => b.connections - a.connections)
}

export function classifyTcpPerformance(avgHandshake: number): 'fast' | 'normal' | 'slow' {
  if (avgHandshake < 50) return 'fast'
  if (avgHandshake < 200) return 'normal'
  return 'slow'
}