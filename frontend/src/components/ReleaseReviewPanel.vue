<template>
  <section class="release-review" data-testid="release-review-panel">
    <header class="release-review-head">
      <div>
        <h3>发布复核（阈值监控）</h3>
        <p class="page-desc">
          用有资格的带原版出处的偏移证据确认是否达标：已采用的非近期输入偏移累计超过 0.1 分即不达标；待核的事件不能被当作已达标。
        </p>
      </div>
      <button class="btn" type="button" data-testid="panel-refresh" @click="reload">刷新复核数据</button>
    </header>

    <div v-if="observation" class="observation" data-testid="selected-observation">
      <h4>已选中的原版观察</h4>
      <p class="observation-line">
        导航 {{ observation.id }} ｜ 版本 {{ observation.version }} ｜ {{ observation.url }} ｜
        开始时刻 {{ formatEpoch(observation.startedAt) }}
      </p>
      <table class="data-table">
        <thead>
          <tr>
            <th>证据编号</th>
            <th>发生时刻</th>
            <th>偏移分值</th>
            <th>近期输入</th>
            <th>状态</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="event in observationEvents" :key="event.id" :data-testid="`panel-event-${event.id}`">
            <td>{{ event.id }}</td>
            <td>{{ event.startTime }}ms</td>
            <td>{{ formatScore(event.value) }}</td>
            <td>{{ event.hadRecentInput ? '是' : '否' }}</td>
            <td>
              <span :class="event.status === '已核' ? 'pass-tag' : 'warn-tag'">{{ event.status }}</span>
            </td>
            <td>
              <button
                v-if="event.status === '待核'"
                class="link"
                type="button"
                :data-testid="`panel-verify-${event.id}`"
                @click="verify(event.id)"
              >
                核对
              </button>
              <span v-else>已核对</span>
            </td>
          </tr>
          <tr v-if="!observationEvents.length">
            <td colspan="6" class="empty-state">该导航尚未记录到布局偏移。</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else class="empty-state" data-testid="no-observation">
      尚未选中原版观察，请先在「布局偏移复盘」视图选择一次实际浏览器导航。
    </p>

    <h4 class="requests-title">复核申领</h4>
    <table class="data-table">
      <thead>
        <tr>
          <th>复核编号</th>
          <th>生效版本</th>
          <th>状态</th>
          <th>非近期输入累计</th>
          <th>达标判定</th>
          <th>操作</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="request in requests" :key="request.id" :data-testid="`panel-request-${request.id}`">
          <td>{{ request.id }}</td>
          <td>{{ request.version }}</td>
          <td>{{ request.status }}</td>
          <td>{{ formatScore(evaluationOf(request).score) }} 分</td>
          <td>
            <span
              :class="verdictTagClass(evaluationOf(request).verdict)"
              :data-testid="`panel-verdict-${request.id}`"
            >
              {{ evaluationOf(request).verdict }}
            </span>
          </td>
          <td>
            <button
              class="link"
              type="button"
              :data-testid="`report-${request.id}`"
              @click="generateReport(request)"
            >
              生成阈值检查报告
            </button>
          </td>
        </tr>
        <tr v-if="!requests.length">
          <td colspan="6" class="empty-state">暂无复核申领，可先在「布局偏移复盘」视图申领复核。</td>
        </tr>
      </tbody>
    </table>

    <p v-if="message" class="panel-message" data-testid="panel-message">{{ message }}</p>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

import { createEntry } from '@/api/local-service'
import {
  getNavigation,
  getSelectedNavigationId,
  listReviewRequests,
  listShiftEvents,
  listNavigations,
  verifyShiftEvent,
  type ReviewRequest,
  type ShiftEvent,
  type ShiftNavigation,
} from '@/data/shift-store'
import {
  CLS_PASS_THRESHOLD,
  evaluateReview,
  formatEpoch,
  formatScore,
  verdictTagClass,
} from '@/domain/shift'

const emit = defineEmits<{ changed: [] }>()

const navigations = ref<ShiftNavigation[]>([])
const events = ref<ShiftEvent[]>([])
const requests = ref<ReviewRequest[]>([])
const selectedId = ref('')
const message = ref('')

const observation = computed(() => navigations.value.find((nav) => nav.id === selectedId.value) ?? null)

const observationEvents = computed(() => {
  if (!observation.value) return []
  return events.value
    .filter((event) => event.navigationId === observation.value!.id)
    .sort((a, b) => a.startTime - b.startTime)
})

function evaluationOf(request: ReviewRequest) {
  return evaluateReview(request, events.value, navigations.value)
}

function verify(id: string) {
  message.value = ''
  if (!verifyShiftEvent(id)) {
    message.value = `没有找到偏移事件 ${id}`
    return
  }
  reload()
}

/** 把复核判定留成一条阈值监控记录，附注里带上导航与复核编号，和实际时序关联。 */
function generateReport(request: ReviewRequest) {
  message.value = ''
  const evaluation = evaluationOf(request)
  if (evaluation.verdict === '待核') {
    message.value = `复核 ${request.id} 仍有待核事件，待核的事件不能被当作已达标，请先完成核对`
    return
  }
  const times = evaluation.adoptedEvents.map((event) => event.startTime)
  const minTime = times.length ? Math.min(...times) : 0
  const maxTime = times.length ? Math.max(...times) : 0
  const navIds = [...new Set(evaluation.adoptedEvents.map((event) => event.navigationId))].join('、') || '无'
  const note = [
    `发布复核 ${request.id}`,
    `出处导航 ${navIds}`,
    `实际时序 ${minTime}~${maxTime}ms`,
    `非近期输入累计 ${formatScore(evaluation.score)} 分`,
  ].join(' ｜ ')
  const result = createEntry('threshold', {
    指标名称: 'CLS',
    预设阈值: String(CLS_PASS_THRESHOLD),
    达标判定: evaluation.verdict === '达标' ? '达标' : '未达标',
    登记编号: `THRE-${request.id}`,
    负责人: '发布复核',
    生效版本: request.version,
    附注: note,
  })
  if (!result.ok) {
    message.value = result.message
    return
  }
  message.value = `已生成阈值检查报告（复核 ${request.id}，判定「${evaluation.verdict}」），见下方阈值监控清单`
  emit('changed')
}

function reload() {
  navigations.value = listNavigations()
  events.value = listShiftEvents()
  requests.value = listReviewRequests()
  selectedId.value = getSelectedNavigationId()
  if (selectedId.value && !getNavigation(selectedId.value)) {
    selectedId.value = ''
  }
}

function onStorage(event: StorageEvent) {
  if (event.key && event.key.startsWith('load-timeline:shift-')) {
    reload()
  }
}

onMounted(() => {
  reload()
  window.addEventListener('storage', onStorage)
})

onBeforeUnmount(() => {
  window.removeEventListener('storage', onStorage)
})
</script>

<style scoped>
.release-review {
  background: #fff;
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 12px 16px;
  margin-bottom: 12px;
}
.release-review-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
}
.release-review h3 {
  margin: 0 0 4px;
  font-size: 15px;
}
.release-review h4 {
  margin: 12px 0 8px;
  font-size: 13px;
}
.observation-line {
  margin: 4px 0 8px;
  font-size: 13px;
}
.requests-title {
  border-top: 1px dashed var(--border);
  padding-top: 12px;
}
.panel-message {
  margin: 10px 0 0;
  font-size: 13px;
  color: #163e32;
}
</style>
