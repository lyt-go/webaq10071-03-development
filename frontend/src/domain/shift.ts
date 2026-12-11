import type {
  ReviewRequest,
  ShiftEvent,
  ShiftNavigation,
} from '@/data/shift-store'

// 布局偏移复盘的判定规则：与视图无关，便于两个页面（复盘视图、阈值监控）共用。

/** 发布复核达标线：已采用的非近期输入偏移累计超过该分值即不达标。 */
export const CLS_PASS_THRESHOLD = 0.1

export type ReviewVerdict = '达标' | '不达标' | '待核'

export interface ReviewEvaluation {
  verdict: ReviewVerdict
  /** 已采用的非近期输入偏移累计分值 */
  score: number
  adoptedEvents: ShiftEvent[]
  pendingCount: number
}

export function roundScore(value: number): number {
  return Math.round(value * 1000) / 1000
}

export function formatScore(value: number): string {
  return value.toFixed(3)
}

export function navigationForEvent(
  event: ShiftEvent,
  navigations: ShiftNavigation[],
): ShiftNavigation | undefined {
  return navigations.find((nav) => nav.id === event.navigationId)
}

/** 证据是否有资格被该申领直接采用：出处导航的版本须与申领版本一致。 */
export function isQualifiedEvidence(
  event: ShiftEvent,
  navigations: ShiftNavigation[],
  request: ReviewRequest,
): boolean {
  const navigation = navigationForEvent(event, navigations)
  return Boolean(navigation) && navigation!.version === request.version
}

/** 该事件可由原申领直接采用，还是仍需另行办理原版复核。 */
export function adoptionHint(
  event: ShiftEvent,
  navigations: ShiftNavigation[],
  request: ReviewRequest,
): '可直接采用' | '需另行办理原版复核' {
  return isQualifiedEvidence(event, navigations, request) ? '可直接采用' : '需另行办理原版复核'
}

/** 非近期输入偏移的累计分值（近期输入引发的偏移不计入）。 */
export function nonRecentInputScore(events: ShiftEvent[]): number {
  return roundScore(
    events.filter((event) => !event.hadRecentInput).reduce((sum, event) => sum + event.value, 0),
  )
}

/**
 * 评估一次复核申领：
 * - 已签出的按签出时定格的意见回看；
 * - 已采用的非近期输入偏移累计超过 0.1 分 → 不达标；
 * - 尚有未采用证据或待核事件 → 待核（待核的事件不能被当作已达标）。
 */
export function evaluateReview(
  request: ReviewRequest,
  allEvents: ShiftEvent[],
  _navigations: ShiftNavigation[],
): ReviewEvaluation {
  if (request.status === '已签出' && request.opinion) {
    return {
      verdict: request.opinion.verdict,
      score: request.opinion.score,
      adoptedEvents: request.opinion.adoptedEvents,
      pendingCount: 0,
    }
  }
  const adoptedEvents = allEvents.filter((event) => request.adoptedEventIds.includes(event.id))
  const score = nonRecentInputScore(adoptedEvents)
  const pendingCount = adoptedEvents.filter((event) => event.status === '待核').length
  let verdict: ReviewVerdict
  if (score > CLS_PASS_THRESHOLD) {
    verdict = '不达标'
  } else if (adoptedEvents.length === 0 || pendingCount > 0) {
    verdict = '待核'
  } else {
    verdict = '达标'
  }
  return { verdict, score, adoptedEvents, pendingCount }
}

export function verdictTagClass(verdict: ReviewVerdict): string {
  if (verdict === '达标') return 'pass-tag'
  if (verdict === '不达标') return 'fail-tag'
  return 'warn-tag'
}

export function formatEpoch(ts: number): string {
  if (!ts) return '—'
  return new Date(ts).toLocaleString('zh-CN', { hour12: false })
}
