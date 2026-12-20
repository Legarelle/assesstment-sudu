<script setup lang="ts">
defineEmits<{ create: [] }>();
</script>

<template>
  <div class="empty">
    <svg class="empty__art" viewBox="0 0 240 150" fill="none" aria-hidden="true">
      <defs>
        <pattern id="empty-grid" width="12" height="12" patternUnits="userSpaceOnUse">
          <path d="M12 0H0V12" stroke="var(--color-border)" stroke-width="1" />
        </pattern>
      </defs>
      <rect
        x="14"
        y="14"
        width="212"
        height="122"
        rx="10"
        fill="var(--color-bg-elevated)"
        stroke="var(--color-border)"
      />
      <rect x="14" y="14" width="212" height="122" rx="10" fill="url(#empty-grid)" opacity="0.55" />
      <path
        d="M84 94V58l36-16 36 16v36l-36 16-36-16Z"
        fill="var(--color-surface-raised)"
        stroke="var(--color-border-strong)"
        stroke-width="1.5"
        stroke-linejoin="round"
      />
      <path
        d="M84 58l36 16 36-16M120 74v36"
        stroke="var(--color-border-strong)"
        stroke-width="1.5"
        stroke-linejoin="round"
      />
      <path
        d="M40 116h160"
        stroke="var(--color-success)"
        stroke-width="2"
        stroke-linecap="round"
        stroke-dasharray="10 8"
      />
      <circle
        cx="40"
        cy="116"
        r="5"
        fill="var(--color-surface)"
        stroke="var(--color-success)"
        stroke-width="2"
      />
      <circle
        cx="200"
        cy="116"
        r="5"
        fill="var(--color-surface)"
        stroke="var(--color-success)"
        stroke-width="2"
      />
      <rect
        x="150"
        y="36"
        width="42"
        height="52"
        rx="4"
        fill="var(--color-surface)"
        stroke="var(--color-accent)"
        stroke-width="1.5"
      />
      <path
        d="M158 48h26M158 56h20M158 64h24"
        stroke="var(--color-text-muted)"
        stroke-width="2"
        stroke-linecap="round"
      />
      <path d="M158 76h12" stroke="var(--color-accent)" stroke-width="2" stroke-linecap="round" />
      <circle cx="64" cy="52" r="3" fill="var(--color-accent)" />
      <rect x="58" y="66" width="16" height="2" rx="1" fill="var(--color-border)" />
    </svg>

    <h3 class="empty__title">No production orders yet</h3>
    <p class="empty__text">
      Create your first order to start tracking work on the floor. New orders begin as Pending and
      appear here sorted by due date.
    </p>
    <button type="button" class="btn btn--primary empty__action" @click="$emit('create')">
      Create your first order
    </button>
  </div>
</template>

<style scoped>
.empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: var(--space-10) var(--space-6) var(--space-12);
  border: 1px dashed var(--color-border-strong);
  border-radius: var(--radius-lg);
  background: var(--color-surface);
  text-align: center;
  box-shadow: var(--shadow-card);
}

.empty__art {
  width: min(240px, 70vw);
  height: auto;
  margin-bottom: var(--space-6);
}

.empty__title {
  font-size: var(--text-xl);
  color: var(--color-text);
}

.empty__text {
  max-width: 46ch;
  margin-top: var(--space-3);
  color: var(--color-text-muted);
  font-size: var(--text-base);
}

.empty__action {
  margin-top: var(--space-6);
  min-height: 44px;
}

@media (max-width: 560px) {
  .empty {
    padding: var(--space-8) var(--space-4) var(--space-10);
  }

  .empty__action {
    width: 100%;
  }
}
</style>
