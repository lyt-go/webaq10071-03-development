import { createRouter, createWebHistory } from 'vue-router'

import Overview from '@/views/Overview.vue'
import ShiftReviewView from '@/views/ShiftReviewView.vue'
import WorkbenchView from '@/views/WorkbenchView.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'overview', component: Overview },
    { path: '/shift-review', name: 'shift-review', component: ShiftReviewView },
    { path: '/:moduleKey', name: 'module', component: WorkbenchView, props: true },
  ],
})

export default router
