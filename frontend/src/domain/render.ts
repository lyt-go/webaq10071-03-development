import type { EntryRow } from '@/data/types'

export const MODULE = 'render'
export const ENTITY = '渲染阶段'
export const NAME = '渲染阶段'
export const OPERATION_TERM = "记录渲染"
export const FIELDS = ["阶段名称", "开始时刻", "结束时刻", "登记编号", "负责人", "生效版本", "附注"]
export const REQUIRED_FIELDS = ["阶段名称", "开始时刻", "结束时刻"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"记录渲染": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) {
    if (!values[field]?.trim()) errors.push(field)
  }
  const phaseName = values['阶段名称']?.trim()
  const validPhases = ['layout', 'paint', 'composite', 'style_recalc', 'parse_html', 'reflow', 'repaint', 'layer_update']
  if (phaseName && !validPhases.some((p) => phaseName.includes(p))) {
    errors.push('阶段名称不合法(支持:layout/paint/composite等)')
  }
  const startStr = values['开始时刻']?.trim()
  if (startStr && (isNaN(Number(startStr)) || Number(startStr) < 0)) {
    errors.push('开始时刻必须为非负整数(毫秒)')
  }
  const endStr = values['结束时刻']?.trim()
  if (endStr && (isNaN(Number(endStr)) || Number(endStr) < 0)) {
    errors.push('结束时刻必须为非负整数(毫秒)')
  }
  if (startStr && endStr && Number(startStr) >= Number(endStr)) {
    errors.push('结束时刻必须大于开始时刻')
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

export interface RenderStats {
  totalPhases: number
  totalRenderTime: number
  avgPhaseDuration: number
  longestPhase: string
  longestDuration: number
  phaseCount: number
}

export function calculateStats(rows: EntryRow[]): RenderStats {
  const durations = rows.map((row) => {
    const start = Number(row['开始时刻']) || 0
    const end = Number(row['结束时刻']) || 0
    return { phase: String(row['阶段名称'] ?? ''), duration: end - start }
  }).filter((d) => d.duration > 0)

  const longest = durations.reduce((max, d) => d.duration > max.duration ? d : max, { phase: '', duration: 0 })

  return {
    totalPhases: rows.length,
    totalRenderTime: durations.reduce((s, d) => s + d.duration, 0),
    avgPhaseDuration: durations.length > 0 ? Math.round(durations.reduce((s, d) => s + d.duration, 0) / durations.length) : 0,
    longestPhase: longest.phase,
    longestDuration: longest.duration,
    phaseCount: new Set(rows.map((row) => String(row['阶段名称'] ?? ''))).size,
  }
}

export function getPhaseDistribution(rows: EntryRow[]): { phase: string; count: number; totalDuration: number; avgDuration: number }[] {
  const map = new Map<string, { count: number; totalDuration: number }>()
  for (const row of rows) {
    const phase = String(row['阶段名称'] ?? '未知')
    const start = Number(row['开始时刻']) || 0
    const end = Number(row['结束时刻']) || 0
    const duration = end - start
    const existing = map.get(phase) ?? { count: 0, totalDuration: 0 }
    existing.count++
    if (duration > 0) existing.totalDuration += duration
    map.set(phase, existing)
  }
  return Array.from(map.entries())
    .map(([phase, data]) => ({
      phase,
      count: data.count,
      totalDuration: data.totalDuration,
      avgDuration: data.count > 0 ? Math.round(data.totalDuration / data.count) : 0,
    }))
    .sort((a, b) => b.totalDuration - a.totalDuration)
}

export function buildRenderTimeline(rows: EntryRow[]): { phase: string; start: number; end: number }[] {
  return rows
    .map((row) => ({
      phase: String(row['阶段名称'] ?? ''),
      start: Number(row['开始时刻']) || 0,
      end: Number(row['结束时刻']) || 0,
    }))
    .filter((item) => item.end > item.start)
    .sort((a, b) => a.start - b.start)
}

export function detectRenderBottlenecks(rows: EntryRow[], threshold: number = 50): { phase: string; duration: number; reason: string }[] {
  return rows
    .map((row) => {
      const start = Number(row['开始时刻']) || 0
      const end = Number(row['结束时刻']) || 0
      return { phase: String(row['阶段名称'] ?? ''), duration: end - start }
    })
    .filter((d) => d.duration > threshold)
    .map((d) => ({
      phase: d.phase,
      duration: d.duration,
      reason: d.duration > 200 ? '严重瓶颈(>200ms)' : '轻微瓶颈(>50ms)',
    }))
    .sort((a, b) => b.duration - a.duration)
}