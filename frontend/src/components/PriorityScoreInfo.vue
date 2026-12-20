<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, useId } from 'vue';

const tooltipId = `priority-score-tooltip-${useId()}`;
const TOOLTIP_WIDTH = 320;
const VIEWPORT_MARGIN = 8;
const OPEN_DELAY_MS = 90;
const CLOSE_DELAY_MS = 90;

const visible = ref(false);
const pinned = ref(false);
const triggerRef = ref<HTMLButtonElement | null>(null);
const tooltipRef = ref<HTMLDivElement | null>(null);
const position = ref({ top: 0, left: 0 });
let openTimer: number | null = null;
let closeTimer: number | null = null;
let listening = false;

function clearTimers(): void {
  if (openTimer !== null) {
    window.clearTimeout(openTimer);
    openTimer = null;
  }
  if (closeTimer !== null) {
    window.clearTimeout(closeTimer);
    closeTimer = null;
  }
}

function computePosition(): { top: number; left: number } {
  const trigger = triggerRef.value;
  if (!trigger) return { top: 0, left: 0 };
  const rect = trigger.getBoundingClientRect();
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const width = tooltipRef.value?.offsetWidth || Math.min(TOOLTIP_WIDTH, viewportWidth - 16);
  const height = tooltipRef.value?.offsetHeight || 168;
  const left = Math.min(
    Math.max(VIEWPORT_MARGIN, rect.right - width),
    Math.max(VIEWPORT_MARGIN, viewportWidth - width - VIEWPORT_MARGIN),
  );
  let top = rect.bottom + 10;
  if (top + height > viewportHeight - VIEWPORT_MARGIN) {
    top = Math.max(VIEWPORT_MARGIN, rect.top - height - 10);
  }
  return { top, left };
}

function updatePosition(): void {
  if (!visible.value) return;
  position.value = computePosition();
}

function handleOutsidePointerDown(event: PointerEvent): void {
  const target = event.target as Node | null;
  if (!target) return;
  if (triggerRef.value?.contains(target) || tooltipRef.value?.contains(target)) return;
  hide();
}

function attachListeners(): void {
  if (listening) return;
  listening = true;
  window.addEventListener('resize', updatePosition);
  window.addEventListener('scroll', updatePosition, true);
  document.addEventListener('pointerdown', handleOutsidePointerDown, true);
}

function detachListeners(): void {
  if (!listening) return;
  listening = false;
  window.removeEventListener('resize', updatePosition);
  window.removeEventListener('scroll', updatePosition, true);
  document.removeEventListener('pointerdown', handleOutsidePointerDown, true);
}

async function show(pin = false): Promise<void> {
  clearTimers();
  if (pin) pinned.value = true;
  if (visible.value) {
    updatePosition();
    return;
  }
  position.value = computePosition();
  visible.value = true;
  attachListeners();
  await nextTick();
  updatePosition();
}

function hide(): void {
  clearTimers();
  pinned.value = false;
  visible.value = false;
  detachListeners();
}

function handleMouseEnter(): void {
  clearTimers();
  openTimer = window.setTimeout(() => {
    openTimer = null;
    if (!visible.value) void show();
  }, OPEN_DELAY_MS);
}

function handleMouseLeave(): void {
  clearTimers();
  if (pinned.value) return;
  closeTimer = window.setTimeout(() => {
    closeTimer = null;
    if (!pinned.value) {
      visible.value = false;
      detachListeners();
    }
  }, CLOSE_DELAY_MS);
}

function handleFocus(): void {
  void show();
}

function handleBlur(): void {
  hide();
}

function handleClick(): void {
  if (visible.value && pinned.value) {
    hide();
    return;
  }
  void show(true);
}

function handleKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && visible.value) {
    event.preventDefault();
    event.stopPropagation();
    hide();
  }
}

onBeforeUnmount(() => {
  clearTimers();
  detachListeners();
});
</script>

<template>
  <button
    ref="triggerRef"
    type="button"
    class="priority-info-trigger"
    :class="{ 'is-active': visible }"
    aria-label="How priority is scored"
    :aria-describedby="visible ? tooltipId : undefined"
    @mouseenter="handleMouseEnter"
    @mouseleave="handleMouseLeave"
    @focus="handleFocus"
    @blur="handleBlur"
    @click="handleClick"
    @keydown="handleKeydown"
  >
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" stroke-width="1.4" />
      <path d="M8 7.1v3.3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
      <circle cx="8" cy="5" r="0.8" fill="currentColor" />
    </svg>
  </button>

  <Teleport to="body">
    <Transition name="priority-tip">
      <div
        v-if="visible"
        :id="tooltipId"
        ref="tooltipRef"
        class="priority-tip"
        role="tooltip"
        :style="{ top: `${position.top}px`, left: `${position.left}px` }"
      >
        <p class="priority-tip__title">How priority is scored</p>
        <p class="priority-tip__body">
          Priority score is a rule-based estimate:
          <strong>70% due-date urgency + 30% quantity</strong>, scaled 0–100.
          <strong>Not AI.</strong> Completed orders have no score. Overdue and due-soon orders are
          flagged with an icon and text.
        </p>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.priority-info-trigger {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  padding: 0;
  border: 1px solid transparent;
  background: transparent;
  color: var(--color-text-muted);
  cursor: help;
  transition:
    background-color var(--duration-fast) ease,
    border-color var(--duration-fast) ease,
    color var(--duration-fast) ease;
}

.priority-info-trigger:hover,
.priority-info-trigger.is-active {
  border-color: var(--color-border-strong);
  background: var(--color-surface);
  color: var(--color-text);
}

.priority-info-trigger:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
}

.priority-tip {
  position: fixed;
  z-index: 80;
  width: 320px;
  max-width: calc(100vw - 1rem);
  padding: 0.75rem 0.85rem;
  border: var(--border-width) solid var(--color-border-strong);
  background: var(--color-surface);
  box-shadow: 5px 5px 0 var(--color-border);
  color: var(--color-text);
  pointer-events: none;
  text-align: left;
}

.priority-tip__title {
  margin-bottom: 0.35rem;
  font-family: var(--font-body);
  font-size: var(--text-xs);
  font-weight: 700;
  letter-spacing: var(--tracking-wide);
  text-transform: uppercase;
}

.priority-tip__body {
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  line-height: 1.5;
}

.priority-tip__body strong {
  color: var(--color-text);
  font-weight: 700;
}

.priority-tip-enter-active,
.priority-tip-leave-active {
  transition:
    opacity var(--duration-fast) ease,
    transform var(--duration-fast) var(--ease-out);
}

.priority-tip-enter-from,
.priority-tip-leave-to {
  opacity: 0;
  transform: translateY(-3px);
}
</style>
