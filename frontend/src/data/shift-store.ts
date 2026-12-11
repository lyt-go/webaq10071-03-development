// 布局偏移复盘：实际浏览器导航、偏移事件、复核申领的本地持久化。
// 与 load-timeline:entries 分开存放；每次读取都直接走 localStorage，
// 这样另开窗口登记的导航/申领、旧窗口迟到的偏移，刷新后都能查到。

export type ShiftRect = {
  x: number
  y: number
  width: number
  height: number
}

/** 受影响区域：偏移来源节点及其前后位置。 */
export type ShiftSource = {
  node: string
  src?: string
  previousRect: ShiftRect
  currentRect: ShiftRect
}

/** 一次布局偏移事件，归属某次实际浏览器导航。 */
export type ShiftEvent = {
  id: string
  navigationId: string
  /** 偏移发生时刻：相对导航起始的毫秒数 */
  startTime: number
  /** 偏移分值 */
  value: number
  /** 是否近期输入引发的偏移（近期输入不计入达标累计） */
  hadRecentInput: boolean
  sources: ShiftSource[]
  /** 核对状态：待核的事件不能被当作已达标 */
  status: '待核' | '已核'
  recordedAt: number
}

/** 一次实际浏览器导航（被复核的生产页面加载）。 */
export type ShiftNavigation = {
  id: string
  url: string
  /** 原版出处：该导航归属的生效版本 */
  version: string
  startedAt: number
  label: string
  /** 该导航页面的图片证据（同源慢图），由生产页面登记时声明 */
  evidenceImages: string[]
}

/** 签出意见：内容按签出时定格，之后回看仍以这份为准。 */
export type ReviewOpinion = {
  verdict: '达标' | '不达标'
  score: number
  adoptedEventIds: string[]
  adoptedEvents: ShiftEvent[]
  signedAt: number
  note: string
}

/** 一次复核申领。同一版本可多次申领。 */
export type ReviewRequest = {
  id: string
  /** 申领复核的生效版本 */
  version: string
  createdAt: number
  status: '待核' | '已签出'
  adoptedEventIds: string[]
  opinion?: ReviewOpinion
}

const NAV_KEY = 'load-timeline:shift-navigations'
const EVENT_KEY = 'load-timeline:shift-events'
const REVIEW_KEY = 'load-timeline:shift-reviews'
const SELECT_KEY = 'load-timeline:shift-selected-navigation'

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

const SEED_NAV_1_START = Date.parse('2026-12-01T02:00:00.000Z')
const SEED_NAV_2_START = Date.parse('2026-12-02T02:00:00.000Z')

const SEED_EVENTS: ShiftEvent[] = [
  {
    id: 'SHIFT-0001',
    navigationId: 'NAV-0001',
    startTime: 2048,
    value: 0.046,
    hadRecentInput: false,
    status: '已核',
    recordedAt: SEED_NAV_1_START + 2050,
    sources: [
      {
        node: 'img#evidence-img',
        src: '/slow-image.svg',
        previousRect: { x: 24, y: 156, width: 1152, height: 0 },
        currentRect: { x: 24, y: 156, width: 1152, height: 288 },
      },
    ],
  },
  {
    id: 'SHIFT-0002',
    navigationId: 'NAV-0001',
    startTime: 2052,
    value: 0.031,
    hadRecentInput: false,
    status: '已核',
    recordedAt: SEED_NAV_1_START + 2054,
    sources: [
      {
        node: 'table.data-table',
        previousRect: { x: 24, y: 180, width: 1152, height: 320 },
        currentRect: { x: 24, y: 468, width: 1152, height: 320 },
      },
    ],
  },
  {
    id: 'SHIFT-0003',
    navigationId: 'NAV-0002',
    startTime: 1980,
    value: 0.12,
    hadRecentInput: false,
    status: '待核',
    recordedAt: SEED_NAV_2_START + 1982,
    sources: [
      {
        node: 'img#evidence-img',
        src: '/slow-image.svg',
        previousRect: { x: 24, y: 156, width: 1152, height: 0 },
        currentRect: { x: 24, y: 156, width: 1152, height: 288 },
      },
    ],
  },
]

const SEED_NAVIGATIONS: ShiftNavigation[] = [
  {
    id: 'NAV-0001',
    url: '/evidence.html?version=v2.3.1',
    version: 'v2.3.1',
    startedAt: SEED_NAV_1_START,
    label: '原版观察',
    evidenceImages: ['/slow-image.svg'],
  },
  {
    id: 'NAV-0002',
    url: '/evidence.html?version=v2.4.0',
    version: 'v2.4.0',
    startedAt: SEED_NAV_2_START,
    label: '新版观察',
    evidenceImages: ['/slow-image.svg'],
  },
]

const SEED_REVIEWS: ReviewRequest[] = [
  {
    id: 'REV-0001',
    version: 'v2.3.1',
    createdAt: SEED_NAV_1_START + 3600_000,
    status: '已签出',
    adoptedEventIds: ['SHIFT-0001', 'SHIFT-0002'],
    opinion: {
      verdict: '达标',
      score: 0.077,
      adoptedEventIds: ['SHIFT-0001', 'SHIFT-0002'],
      adoptedEvents: clone(SEED_EVENTS.filter((event) => event.navigationId === 'NAV-0001')),
      signedAt: SEED_NAV_1_START + 7200_000,
      note: '原版首次复核签出：已采用 2 条偏移证据，非近期输入累计 0.077 分，未超过 0.1 分。',
    },
  },
]

function readList<T>(key: string, seed: T[]): T[] {
  if (typeof window === 'undefined' || !window.localStorage) {
    return clone(seed)
  }
  const raw = window.localStorage.getItem(key)
  if (!raw) {
    window.localStorage.setItem(key, JSON.stringify(seed))
    return clone(seed)
  }
  try {
    const parsed = JSON.parse(raw) as T[]
    return Array.isArray(parsed) ? parsed : clone(seed)
  } catch {
    window.localStorage.setItem(key, JSON.stringify(seed))
    return clone(seed)
  }
}

function writeList<T>(key: string, rows: T[]): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return
  }
  window.localStorage.setItem(key, JSON.stringify(rows))
}

function nextId(prefix: string, existing: string[]): string {
  const serial = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`.toUpperCase()
  let candidate = `${prefix}-${serial}`
  while (existing.includes(candidate)) {
    candidate = `${prefix}-${serial}X`
  }
  return candidate
}

// ========== 实际浏览器导航 ==========

export function listNavigations(): ShiftNavigation[] {
  return readList(NAV_KEY, SEED_NAVIGATIONS)
}

export function getNavigation(id: string): ShiftNavigation | undefined {
  return listNavigations().find((nav) => nav.id === id)
}

export function registerNavigation(input: {
  url: string
  version: string
  evidenceImages?: string[]
}): ShiftNavigation {
  const navigations = listNavigations()
  const navigation: ShiftNavigation = {
    id: nextId('NAV', navigations.map((nav) => nav.id)),
    url: input.url,
    version: input.version.trim() || '未标注版本',
    startedAt: Date.now(),
    label: `观察 ${new Date().toLocaleString('zh-CN', { hour12: false })}`,
    evidenceImages: input.evidenceImages ?? [],
  }
  writeList(NAV_KEY, [...navigations, navigation])
  return navigation
}

// ========== 布局偏移事件 ==========

export function listShiftEvents(navigationId?: string): ShiftEvent[] {
  const events = readList(EVENT_KEY, SEED_EVENTS)
  if (!navigationId) {
    return events
  }
  return events.filter((event) => event.navigationId === navigationId)
}

export function appendShiftEvent(
  navigationId: string,
  input: {
    startTime: number
    value: number
    hadRecentInput: boolean
    sources: ShiftSource[]
  },
): ShiftEvent {
  const events = readList(EVENT_KEY, SEED_EVENTS)
  const event: ShiftEvent = {
    id: nextId('SHIFT', events.map((row) => row.id)),
    navigationId,
    startTime: Math.round(input.startTime * 1000) / 1000,
    value: Math.round(input.value * 100000) / 100000,
    hadRecentInput: input.hadRecentInput,
    sources: input.sources,
    // 新捕获的偏移一律先登记为待核，核对后才算数
    status: '待核',
    recordedAt: Date.now(),
  }
  // 立即落盘：旧窗口迟到的偏移仍归到原导航名下，之后从原导航能查到
  writeList(EVENT_KEY, [...events, event])
  return event
}

export function verifyShiftEvent(id: string): boolean {
  const events = readList(EVENT_KEY, SEED_EVENTS)
  const index = events.findIndex((event) => event.id === id)
  if (index < 0) {
    return false
  }
  const next = [...events]
  next[index] = { ...next[index], status: '已核' }
  writeList(EVENT_KEY, next)
  return true
}

// ========== 复核申领 ==========

export function listReviewRequests(): ReviewRequest[] {
  return readList(REVIEW_KEY, SEED_REVIEWS)
}

export function getReviewRequest(id: string): ReviewRequest | undefined {
  return listReviewRequests().find((request) => request.id === id)
}

/** 申领一次复核。同一版本已有签出意见时仍可再次申领。 */
export function createReviewRequest(version: string): ReviewRequest {
  const requests = listReviewRequests()
  const request: ReviewRequest = {
    id: nextId('REV', requests.map((row) => row.id)),
    version: version.trim() || '未标注版本',
    createdAt: Date.now(),
    status: '待核',
    adoptedEventIds: [],
  }
  writeList(REVIEW_KEY, [...requests, request])
  return request
}

export type ShiftActionResult = { ok: boolean; message: string }

/**
 * 采用一条偏移证据。只有证据出处导航的版本与申领版本一致才可直接采用；
 * 新版不得采用来自原版导航的偏移，需另行办理原版复核。
 */
export function adoptShiftEvent(requestId: string, eventId: string): ShiftActionResult {
  const requests = listReviewRequests()
  const request = requests.find((row) => row.id === requestId)
  if (!request) {
    return { ok: false, message: `没有找到复核申领 ${requestId}` }
  }
  if (request.status === '已签出') {
    return { ok: false, message: '该复核已签出，意见按签出时的内容定格，不能再改动' }
  }
  const event = listShiftEvents().find((row) => row.id === eventId)
  if (!event) {
    return { ok: false, message: `没有找到偏移事件 ${eventId}` }
  }
  const navigation = getNavigation(event.navigationId)
  if (!navigation || navigation.version !== request.version) {
    return {
      ok: false,
      message: `该偏移来自版本「${navigation?.version ?? '未知'}」的导航，与本次申领版本「${request.version}」不一致，需另行办理原版复核`,
    }
  }
  if (request.adoptedEventIds.includes(eventId)) {
    return { ok: true, message: '该偏移已在采用清单里' }
  }
  const next = requests.map((row) =>
    row.id === requestId ? { ...row, adoptedEventIds: [...row.adoptedEventIds, eventId] } : row,
  )
  writeList(REVIEW_KEY, next)
  return { ok: true, message: `已采用偏移证据 ${eventId}` }
}

/** 签出复核意见：定格判定、累计分值与所采用证据的当下内容。 */
export function checkoutReviewRequest(
  requestId: string,
  evaluation: { verdict: '达标' | '不达标' | '待核'; score: number; adoptedEvents: ShiftEvent[] },
): ShiftActionResult {
  const requests = listReviewRequests()
  const request = requests.find((row) => row.id === requestId)
  if (!request) {
    return { ok: false, message: `没有找到复核申领 ${requestId}` }
  }
  if (request.status === '已签出') {
    return { ok: false, message: '该复核已签出，不能重复签出' }
  }
  if (evaluation.verdict === '待核') {
    return { ok: false, message: '仍有待核的偏移事件，待核的事件不能被当作已达标，请先完成核对' }
  }
  const opinion: ReviewOpinion = {
    verdict: evaluation.verdict,
    score: evaluation.score,
    adoptedEventIds: [...request.adoptedEventIds],
    adoptedEvents: clone(evaluation.adoptedEvents),
    signedAt: Date.now(),
    note: `发布复核签出｜判定：${evaluation.verdict}｜采用证据 ${evaluation.adoptedEvents.length} 条｜非近期输入累计 ${evaluation.score} 分`,
  }
  const next = requests.map((row) =>
    row.id === requestId ? { ...row, status: '已签出' as const, opinion } : row,
  )
  writeList(REVIEW_KEY, next)
  return { ok: true, message: `复核 ${requestId} 已签出，判定「${evaluation.verdict}」` }
}

// ========== 跨页共享的选中观察 ==========

export function getSelectedNavigationId(): string {
  if (typeof window === 'undefined' || !window.localStorage) {
    return ''
  }
  return window.localStorage.getItem(SELECT_KEY) ?? ''
}

export function setSelectedNavigationId(id: string): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return
  }
  window.localStorage.setItem(SELECT_KEY, id)
}

// ========== 重置 ==========

export function resetShiftData(): void {
  writeList(NAV_KEY, SEED_NAVIGATIONS)
  writeList(EVENT_KEY, SEED_EVENTS)
  writeList(REVIEW_KEY, SEED_REVIEWS)
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.removeItem(SELECT_KEY)
  }
}
