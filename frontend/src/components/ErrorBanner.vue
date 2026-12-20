<script setup lang="ts">
defineProps<{
  message: string;
  title?: string;
  actionLabel?: string;
  dismissible?: boolean;
}>();

defineEmits<{
  action: [];
  dismiss: [];
}>();
</script>

<template>
  <div class="banner" role="group">
    <svg class="banner__icon" viewBox="0 0 20 20" aria-hidden="true">
      <path
        d="M10 2.4 18 16.2H2L10 2.4Z"
        fill="none"
        stroke="currentColor"
        stroke-width="1.5"
        stroke-linejoin="round"
      />
      <path d="M10 7.4v4.2" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
      <circle cx="10" cy="14" r="1" fill="currentColor" />
    </svg>
    <div class="banner__body">
      <p v-if="title" class="banner__title">{{ title }}</p>
      <p class="banner__message">{{ message }}</p>
    </div>
    <div v-if="actionLabel || dismissible" class="banner__actions">
      <button
        v-if="actionLabel"
        type="button"
        class="btn btn--ghost btn--sm banner__button"
        @click="$emit('action')"
      >
        {{ actionLabel }}
      </button>
      <button
        v-if="dismissible"
        type="button"
        class="btn btn--ghost btn--sm banner__button"
        @click="$emit('dismiss')"
      >
        Dismiss
      </button>
    </div>
  </div>
</template>

<style scoped>
.banner {
  display: flex;
  align-items: flex-start;
  gap: var(--space-3);
  padding: 0.9rem 1rem;
  border: var(--border-width) solid var(--color-danger-border);
  border-radius: var(--radius-md);
  background: var(--color-danger-soft);
  color: var(--color-text);
}

.banner__icon {
  flex: none;
  width: 1.25rem;
  height: 1.25rem;
  margin-top: 0.1rem;
  color: var(--color-danger-text);
}

.banner__body {
  flex: 1;
  min-width: 0;
}

.banner__title {
  font-size: var(--text-base);
  font-weight: 600;
  color: var(--color-text);
}

.banner__message {
  font-size: var(--text-base);
  color: var(--color-text);
  overflow-wrap: anywhere;
}

.banner__title + .banner__message {
  margin-top: 0.15rem;
  color: var(--color-text-muted);
}

.banner__actions {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.banner__button {
  background: var(--color-bg-elevated);
}

@media (max-width: 560px) {
  .banner {
    flex-wrap: wrap;
  }

  .banner__actions {
    width: 100%;
    padding-left: calc(1.25rem + var(--space-3));
  }
}
</style>
