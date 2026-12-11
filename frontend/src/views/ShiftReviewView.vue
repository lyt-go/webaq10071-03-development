<template>
  <section class="page shift-review" data-testid="shift-review-view">
    <header class="page-head">
      <div>
        <h2>布局偏移复盘</h2>
        <p class="page-desc">
          按实际浏览器导航复盘布局偏移，核对偏移发生时刻和受影响的区域，为发布复核提供带原版出处的偏移证据。
        </p>
      </div>
      <div class="page-actions">
        <input
          v-model="evidenceVersion"
          class="version-input"
          data-testid="evidence-version-input"
          placeholder="生效版本，如 v2.4.0"
        />
        <button class="btn primary" data-testid="open-evidence-page" type="button" @click="openEvidencePage">
          打开生产页面
        </button>
        <button class="btn" data-testid="refresh-review" type="button" @click="reload">刷新</button>
        <button class="btn ghost" data-testid="reset-review" type="button" @click="resetData">重置复盘数据</button>
      </div>
    </header>

    <div class="review-grid">
      <aside class="nav-panel">
        <h3>实际浏览器导航</h3>
        <ul v-if="navigations.length" class="nav-list-panel">
          <li v-for="nav in navigations" :key="nav.id">
            <button
              type="button"
              class="nav-card"
              :class="{ active: nav.id === selectedNavigationId }"
              :data-testid="`select-nav-${nav.id}`"
              @click="selectNavigation(nav.id)"
            >
              <span class="nav-card-head">
                <strong>{{ nav.label || nav.id }}</strong>
                <span class="version-tag">{{ nav.version }}</span>
              </span>
              <span class="nav-card-meta">{{ nav.id }} ｜ {{ nav.url }}</span>
              <span class="nav-card-meta">
                开始 {{ formatEpoch(nav.startedAt) }} ｜ 偏移 {{ eventsOf(nav.id).length }} 条 ｜
                非近期输入累计 {{ formatScore(scoreOf(nav.id)) }} 分
              </span>
            </button>
          </li>
        </ul>
        <p v-else class="empty-state">暂无导航记录，可先打开生产页面产生一次实际浏览器导航。</p>
      </aside>

      <div v-if="selectedNavigation" class="detail-panel" data-testid="navigation-detail">
        <h3>
          导航 {{ selectedNavigation.id }}
          <span class="version-tag">{{ selectedNavigation.version }}</span>
        </h3>
        <p class="page-desc">
          原版出处：{{ selectedNavigation.version }} ｜ {{ selectedNavigation.url }} ｜
          开始时刻 {{ formatEpoch(selectedNavigation.startedAt) }}
        </p>

        <div v-if="evidenceImages.length" class="evidence-panel">
          <h4>图片证据</h4>
          <figure v-for="src in evidenceImages" :key="src" class="evidence-figure">
            <span class="evidence-image-box" data-testid="evidence-image-box">
              <img :src="src" alt="同源慢图证据" data-testid="evidence-image" width="1200" height="300" />
            </span>
            <figcaption>{{ src }}（同源慢图，已按 1200×300 预留位置，展示证据不再引起新偏移）</figcaption>
          </figure>
        </div>

        <div v-if="selectedEvents.length" class="shift-timeline" data-testid="shift-timeline">
          <span
            v-for="event in selectedEvents"
            :key="event.id"
            class="shift-marker"
            :class="{ pending: event.status === '待核' }"
            :style="{ left: markerLeft(event) }"
            :title="`${event.id} ｜ ${event.startTime}ms ｜ ${formatScore(event.value)} 分`"
          >
            <em>{{ event.startTime }}ms</em>
          </span>
        </div>

        <div class="table-scroll-y">
          <table class="data-table">
            <thead>
              <tr>
                <th>发生时刻</th>
                <th>偏移分值</th>
                <th>近期输入</th>
                <th>受影响区域</th>
                <th>状态</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="event in selectedEvents" :key="event.id" :data-testid="`shift-event-${event.id}`">
                <td>{{ event.startTime }}ms</td>
                <td>{{ formatScore(event.value) }}</td>
                <td>{{ event.hadRecentInput ? '是' : '否' }}</td>
                <td>
                  <div v-for="(source, index) in event.sources" :key="index" class="source-line">
                    {{ source.node }}：{{ rectText(source.previousRect) }} → {{ rectText(source.currentRect) }}
                  </div>
                  <span v-if="!event.sources.length">—</span>
                </td>
                <td>
                  <span :class="event.status === '已核' ? 'pass-tag' : 'warn-tag'">{{ event.status }}</span>
                </td>
                <td>
                  <button
                    v-if="event.status === '待核'"
                    class="link"
                    type="button"
                    :data-testid="`verify-${event.id}`"
                    @click="verify(event.id)"
                  >
                    核对
                  </button>
                  <span v-else>已核对</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-if="!selectedEvents.length" class="empty-state">该导航尚未记录到布局偏移。</p>
      </div>
      <div v-else class="detail-panel">
        <p class="empty-state">请选择左侧一次实际浏览器导航，查看它的布局偏移。</p>
      </div>
    </div>

    <section class="review-requests">
      <header class="requests-head">
        <div>
          <h3>发布复核</h3>
          <p class="page-desc">
            用有资格的带原版出处的偏移证据确认是否达标：已采用的非近期输入偏移累计超过 0.1 分即不达标；待核的事件不能被当作已达标。
          </p>
        </div>
        <div class="page-actions">
          <input
            v-model="claimVersion"
            class="version-input"
            data-testid="claim-version-input"
            placeholder="申领版本"
          />
          <button class="btn primary" data-testid="claim-review" type="button" @click="claimReview">申领复核</button>
        </div>
      </header>

      <table class="data-table">
        <thead>
          <tr>
            <th>复核编号</th>
            <th>生效版本</th>
            <th>申领时刻</th>
            <th>状态</th>
            <th>已采用</th>
            <th>非近期输入累计</th>
            <th>达标判定</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="request in requests" :key="request.id" :data-testid="`review-request-${request.id}`">
            <td>{{ request.id }}</td>
            <td>{{ request.version }}</td>
            <td>{{ formatEpoch(request.createdAt) }}</td>
            <td>{{ request.status }}</td>
            <td>{{ evaluationOf(request).adoptedEvents.length }} 条</td>
            <td>{{ formatScore(evaluationOf(request).score) }} 分</td>
            <td>
              <span :class="verdictTagClass(evaluationOf(request).verdict)" :data-testid="`verdict-${request.id}`">
                {{ evaluationOf(request).verdict }}
              </span>
            </td>
            <td class="row-actions">
              <button class="link" type="button" :data-testid="`inspect-${request.id}`" @click="inspectRequest(request.id)">
                查看
              </button>
              <button
                v-if="request.status === '待核'"
                class="link"
                type="button"
                :data-testid="`checkout-${request.id}`"
                @click="checkout(request.id)"
              >
                签出
              </button>
            </td>
          </tr>
          <tr v-if="!requests.length">
            <td colspan="8" class="empty-state">暂无复核申领，可先按版本申领一次复核。</td>
          </tr>
        </tbody>
      </table>

      <div v-if="inspectedRequest" class="request-detail" :data-testid="`request-detail-${inspectedRequest.id}`">
        <template v-if="inspectedRequest.status === '已签出' && inspectedRequest.opinion">
          <h4>签出意见（按签出时的内容回看）</h4>
          <p class="opinion-line">
            判定「{{ inspectedRequest.opinion.verdict }}」 ｜ 非近期输入累计
            {{ formatScore(inspectedRequest.opinion.score) }} 分 ｜ 签出于
            {{ formatEpoch(inspectedRequest.opinion.signedAt) }}
          </p>
          <p class="page-desc">{{ inspectedRequest.opinion.note }}</p>
          <table class="data-table">
            <thead>
              <tr>
                <th>证据编号</th>
                <th>出处导航</th>
                <th>发生时刻</th>
                <th>偏移分值</th>
                <th>近期输入</th>
                <th>签出时状态</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="event in inspectedRequest.opinion.adoptedEvents" :key="event.id">
                <td>{{ event.id }}</td>
                <td>{{ event.navigationId }}</td>
                <td>{{ event.startTime }}ms</td>
                <td>{{ formatScore(event.value) }}</td>
                <td>{{ event.hadRecentInput ? '是' : '否' }}</td>
                <td>{{ event.status }}</td>
              </tr>
            </tbody>
          </table>
        </template>
        <template v-else>
          <h4>候选偏移证据（当前申领版本：{{ inspectedRequest.version }}）</h4>
          <p class="page-desc">
            按原版出处核对资格：与申领版本一致的可直接采用；来自其他版本导航的偏移，新版不得采用，需另行办理原版复核。
          </p>
          <table class="data-table">
            <thead>
              <tr>
                <th>证据编号</th>
                <th>出处导航</th>
                <th>发生时刻</th>
                <th>偏移分值</th>
                <th>近期输入</th>
                <th>状态</th>
                <th>资格</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="event in allEvents" :key="event.id" :data-testid="`candidate-${inspectedRequest.id}-${event.id}`">
                <td>{{ event.id }}</td>
                <td>{{ event.navigationId }}（{{ versionOfEvent(event) }}）</td>
                <td>{{ event.startTime }}ms</td>
                <td>{{ formatScore(event.value) }}</td>
                <td>{{ event.hadRecentInput ? '是' : '否' }}</td>
                <td>{{ event.status }}</td>
                <td>
                  <span
                    :class="isQualified(event) ? 'pass-tag' : 'warn-tag'"
                    :data-testid="`hint-${inspectedRequest.id}-${event.id}`"
                  >
                    {{ hintOf(event) }}
                  </span>
                </td>
                <td>
                  <button
                    v-if="canAdopt(event)"
                    class="link"
                    type="button"
                    :data-testid="`adopt-${inspectedRequest.id}-${event.id}`"
                    @click="adopt(event.id)"
                  >
                    采用
                  </button>
                  <span v-else-if="inspectedRequest.adoptedEventIds.includes(event.id)">已采用</span>
                  <span v-else>—</span>
                </td>
              </tr>
            </tbody>
          </table>
        </template>
      </div>
    </section>

    <footer class="page-foot">
      <span>共 {{ navigations.length }} 次导航 ｜ {{ allEvents.length }} 条偏移事件 ｜ {{ requests.length }} 次复核申领</span>
      <span v-if="errorMessage" class="error-text" data-testid="review-error">{{ errorMessage }}</span>
    </footer>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'

import {
  adoptShiftEvent,
  checkoutReviewRequest,
  createReviewRequest,
  getSelectedNavigationId,
  listNavigations,
  listReviewRequests,
  listShiftEvents,
  resetShiftData,
  setSelectedNavigationId,
  verifyShiftEvent,
  type ReviewRequest,
  type ShiftEvent,
  type ShiftNavigation,
  type ShiftRect,
} from '@/data/shift-store'
import {
  adoptionHint,
  evaluateReview,
  formatEpoch,
  formatScore,
  isQualifiedEvidence,
  nonRecentInputScore,
  verdictTagClass,
} from '@/domain/shift'

// 数据全部同步读自 localStorage，首帧即是完整布局：
// 复盘视图展示图片证据时，自身新增的布局偏移累计不超过 0.02 分。
const navigations = ref<ShiftNavigation[]>(listNavigations())
const allEvents = ref<ShiftEvent[]>(listShiftEvents())
const requests = ref<ReviewRequest[]>(listReviewRequests())
const errorMessage = ref('')
const evidenceVersion = ref('v2.4.0')
const claimVersion = ref('')
const inspectedRequestId = ref('')

const selectedNavigationId = ref('')

const selectedNavigation = computed(
  () => navigations.value.find((nav) => nav.id === selectedNavigationId.value) ?? null,
)

const selectedEvents = computed(() => {
  if (!selectedNavigation.value) return []
  return allEvents.value
    .filter((event) => event.navigationId === selectedNavigation.value!.id)
    .sort((a, b) => a.startTime - b.startTime)
})

/** 选中导航里的图片证据（同源慢图），去重后展示。 */
const evidenceImages = computed(() => {
  const srcs = new Set<string>(selectedNavigation.value?.evidenceImages ?? [])
  for (const event of selectedEvents.value) {
    for (const source of event.sources) {
      if (source.src) srcs.add(source.src)
    }
  }
  return [...srcs]
})

const timelineMax = computed(() =>
  selectedEvents.value.reduce((max, event) => Math.max(max, event.startTime), 0),
)

const inspectedRequest = computed(
  () => requests.value.find((request) => request.id === inspectedRequestId.value) ?? null,
)

function eventsOf(navigationId: string): ShiftEvent[] {
  return allEvents.value.filter((event) => event.navigationId === navigationId)
}

function scoreOf(navigationId: string): number {
  return nonRecentInputScore(eventsOf(navigationId))
}

function evaluationOf(request: ReviewRequest) {
  return evaluateReview(request, allEvents.value, navigations.value)
}

function markerLeft(event: ShiftEvent): string {
  const max = timelineMax.value || 1
  const ratio = Math.min(0.98, Math.max(0.02, event.startTime / max))
  return `${(ratio * 100).toFixed(1)}%`
}

function rectText(rect: ShiftRect): string {
  return `(${rect.x}, ${rect.y}, ${rect.width}×${rect.height})`
}

function selectNavigation(id: string) {
  selectedNavigationId.value = id
  // 选中的原版观察跨页共享，阈值监控页能核对同一次观察
  setSelectedNavigationId(id)
}

function versionOfEvent(event: ShiftEvent): string {
  return navigations.value.find((nav) => nav.id === event.navigationId)?.version ?? '未知'
}

function isQualified(event: ShiftEvent): boolean {
  if (!inspectedRequest.value) return false
  return isQualifiedEvidence(event, navigations.value, inspectedRequest.value)
}

function hintOf(event: ShiftEvent): string {
  if (!inspectedRequest.value) return ''
  return adoptionHint(event, navigations.value, inspectedRequest.value)
}

function canAdopt(event: ShiftEvent): boolean {
  const request = inspectedRequest.value
  if (!request || request.status !== '待核') return false
  if (request.adoptedEventIds.includes(event.id)) return false
  return isQualified(event)
}

function openEvidencePage() {
  const version = evidenceVersion.value.trim() || 'v2.3.1'
  // 实际浏览器导航：另开窗口加载生产页面，慢图返回前后的偏移都记到这次导航名下
  window.open(`/evidence.html?version=${encodeURIComponent(version)}`, '_blank')
}

function verify(id: string) {
  errorMessage.value = ''
  if (!verifyShiftEvent(id)) {
    errorMessage.value = `没有找到偏移事件 ${id}`
    return
  }
  reload()
}

function claimReview() {
  errorMessage.value = ''
  const version = claimVersion.value.trim() || selectedNavigation.value?.version || '未标注版本'
  const request = createReviewRequest(version)
  reload()
  inspectedRequestId.value = request.id
}

function adopt(eventId: string) {
  errorMessage.value = ''
  const request = inspectedRequest.value
  if (!request) return
  const result = adoptShiftEvent(request.id, eventId)
  if (!result.ok) {
    errorMessage.value = result.message
    return
  }
  reload()
}

function checkout(id: string) {
  errorMessage.value = ''
  const request = requests.value.find((row) => row.id === id)
  if (!request) {
    errorMessage.value = `没有找到复核申领 ${id}`
    return
  }
  const result = checkoutReviewRequest(id, evaluateReview(request, allEvents.value, navigations.value))
  if (!result.ok) {
    errorMessage.value = result.message
    return
  }
  reload()
}

function inspectRequest(id: string) {
  inspectedRequestId.value = inspectedRequestId.value === id ? '' : id
}

function resetData() {
  if (confirm('确定要重置布局偏移复盘数据为初始示例吗？')) {
    resetShiftData()
    inspectedRequestId.value = ''
    reload()
  }
}

function reload() {
  navigations.value = listNavigations()
  allEvents.value = listShiftEvents()
  requests.value = listReviewRequests()
  if (!navigations.value.some((nav) => nav.id === selectedNavigationId.value)) {
    selectedNavigationId.value = getSelectedNavigationId() || navigations.value[0]?.id || ''
  }
}

// 初始选中：上次跨页共享的选中观察，否则第一条导航
selectedNavigationId.value = getSelectedNavigationId() || navigations.value[0]?.id || ''
claimVersion.value = selectedNavigation.value?.version ?? ''
</script>

<style scoped>
.shift-review .version-input {
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 6px 10px;
  font-size: 13px;
  width: 150px;
}
.review-grid {
  display: grid;
  grid-template-columns: 320px minmax(0, 1fr);
  gap: 16px;
  align-items: start;
  margin-bottom: 16px;
}
.nav-panel,
.detail-panel,
.review-requests {
  background: #fff;
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 12px 16px;
}
.nav-panel h3,
.detail-panel h3,
.review-requests h3 {
  margin: 0 0 8px;
  font-size: 15px;
}
.nav-list-panel {
  list-style: none;
  margin: 0;
  padding: 0;
  max-height: 320px;
  overflow: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.nav-card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 100%;
  text-align: left;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: #fff;
  padding: 8px 10px;
  cursor: pointer;
  font-size: 12px;
}
.nav-card.active {
  border-color: var(--brand);
  box-shadow: 0 0 0 1px var(--brand);
}
.nav-card-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}
.nav-card-meta {
  color: var(--muted);
}
.version-tag {
  background: #eef2f7;
  border-radius: 999px;
  padding: 2px 10px;
  font-size: 11px;
  color: #163e32;
  white-space: nowrap;
}
.evidence-panel {
  margin: 8px 0 12px;
}
.evidence-panel h4 {
  margin: 0 0 8px;
  font-size: 13px;
}
.evidence-figure {
  margin: 0 0 8px;
}
/* 关键：图片证据的位置在图片返回前就按 1200×300 预留好，展示证据不再引入新的布局偏移 */
.evidence-image-box {
  display: block;
  position: relative;
  width: 100%;
  max-width: 960px;
  aspect-ratio: 4 / 1;
  background: #eef2f7;
  border: 1px solid var(--border);
  border-radius: 8px;
  overflow: hidden;
}
.evidence-image-box img {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.evidence-figure figcaption {
  color: var(--muted);
  font-size: 12px;
  margin-top: 4px;
}
.shift-timeline {
  position: relative;
  height: 46px;
  background: #f8faf9;
  border: 1px solid var(--border);
  border-radius: 8px;
  margin: 8px 0 12px;
  overflow: hidden;
}
.shift-marker {
  position: absolute;
  top: 8px;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--brand);
  transform: translateX(-50%);
}
.shift-marker.pending {
  background: #d97706;
}
.shift-marker em {
  position: absolute;
  top: 12px;
  left: 50%;
  transform: translateX(-50%);
  font-style: normal;
  font-size: 10px;
  color: var(--muted);
  white-space: nowrap;
}
.table-scroll-y {
  max-height: 320px;
  overflow: auto;
}
.source-line {
  font-size: 12px;
  color: var(--muted);
}
.review-requests {
  margin-bottom: 12px;
}
.requests-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
  margin-bottom: 10px;
}
.request-detail {
  margin-top: 12px;
  border-top: 1px dashed var(--border);
  padding-top: 12px;
}
.request-detail h4 {
  margin: 0 0 8px;
  font-size: 13px;
}
.opinion-line {
  margin: 4px 0;
  font-weight: 600;
}
@media (max-width: 1100px) {
  .review-grid {
    grid-template-columns: 1fr;
  }
}
</style>
