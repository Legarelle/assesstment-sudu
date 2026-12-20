<script setup lang="ts">
import { ref } from 'vue';

defineProps<{
  canCreate: boolean;
  canLogout: boolean;
  username: string | null;
}>();

defineEmits<{
  create: [];
  logout: [];
}>();

const createButtonRef = ref<HTMLButtonElement | null>(null);

function focusCreateButton(): void {
  createButtonRef.value?.focus();
}

defineExpose({ focusCreateButton });
</script>

<template>
  <header class="app-header">
    <div class="app-header__brand">
      <div class="brand-mark" aria-hidden="true">
        <svg viewBox="0 0 40 40">
          <rect
            x="1"
            y="1"
            width="38"
            height="38"
            rx="10"
            fill="var(--color-surface)"
            stroke="var(--color-border)"
          />
          <rect x="9" y="9" width="9" height="9" rx="1.5" fill="var(--color-accent)" />
          <rect x="22" y="9" width="9" height="9" rx="1.5" fill="var(--color-border)" />
          <rect x="9" y="22" width="9" height="9" rx="1.5" fill="var(--color-border)" />
          <rect x="22" y="22" width="9" height="9" rx="1.5" fill="var(--color-success)" />
        </svg>
      </div>
      <div class="app-header__titles">
        <p class="eyebrow">
          <span class="eyebrow__led" aria-hidden="true"></span>
          Operations Control Room
        </p>
        <h1 class="app-header__title">Production Orders</h1>
        <p class="app-header__description">
          Track every job on the floor from intake to completion — create orders, advance status,
          and spot due-date risk before it becomes a delay.
        </p>
      </div>
    </div>

    <div v-if="canCreate || canLogout" class="app-header__actions">
      <p v-if="canLogout && username" class="user-chip">
        <span class="user-chip__label">Signed in as</span>
        <strong class="user-chip__name">{{ username }}</strong>
      </p>
      <button v-if="canLogout" type="button" class="btn btn--ghost" @click="$emit('logout')">
        Log out
      </button>
      <button
        v-if="canCreate"
        ref="createButtonRef"
        type="button"
        class="btn btn--primary app-header__create"
        title="Create order (press N)"
        aria-keyshortcuts="N"
        @click="$emit('create')"
      >
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
          <path
            d="M8 3v10M3 8h10"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
          />
        </svg>
        Create order
        <span class="app-header__shortcut" aria-hidden="true">N</span>
      </button>
    </div>
  </header>
</template>

<style scoped>
.app-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-6);
  padding-top: var(--space-10);
  padding-bottom: var(--space-8);
}

.app-header__brand {
  display: flex;
  align-items: flex-start;
  gap: var(--space-4);
  min-width: 0;
}

.brand-mark {
  flex: none;
  width: 44px;
  height: 44px;
  margin-top: 0.15rem;
  filter: drop-shadow(0 8px 18px var(--brand-glow));
}

.brand-mark svg {
  width: 100%;
  height: 100%;
}

.app-header__titles {
  min-width: 0;
}

.eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  margin-bottom: var(--space-2);
  color: var(--color-amber-text);
  font-family: var(--font-body);
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: var(--tracking-wider);
  text-transform: uppercase;
}

.eyebrow__led {
  width: 0.45rem;
  height: 0.45rem;
  border-radius: 50%;
  background: var(--color-accent);
  box-shadow: 0 0 0 3px var(--accent-glow);
}

.app-header__title {
  font-size: var(--text-3xl);
  font-weight: 600;
  letter-spacing: -0.025em;
}

.app-header__description {
  max-width: 62ch;
  margin-top: var(--space-3);
  color: var(--color-text-muted);
  font-size: var(--text-md);
  line-height: var(--leading-normal);
}

.app-header__actions {
  display: flex;
  flex: none;
  align-items: center;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: var(--space-3);
  padding-top: var(--space-2);
}

.user-chip {
  display: inline-flex;
  align-items: baseline;
  gap: 0.35rem;
  padding: 0.375rem 0.75rem;
  border: var(--border-width) solid var(--color-border);
  border-radius: var(--radius-pill);
  background: var(--color-surface);
  font-size: var(--text-sm);
}

.user-chip__label {
  color: var(--color-text-muted);
}

.user-chip__name {
  font-weight: 600;
  color: var(--color-text);
}

.app-header__create {
  min-height: 44px;
  padding-inline: 1.15rem;
}

.app-header__shortcut {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 1.4rem;
  height: 1.4rem;
  padding: 0 0.25rem;
  border: 1px solid currentColor;
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  font-weight: 600;
  line-height: 1;
  letter-spacing: 0;
  opacity: 0.85;
}

@media (max-width: 760px) {
  .app-header {
    flex-direction: column;
    gap: var(--space-4);
    padding-top: var(--space-6);
    padding-bottom: var(--space-4);
  }

  .app-header__actions {
    width: 100%;
    justify-content: flex-start;
    padding-top: 0;
  }

  .app-header__create {
    flex: 1 1 100%;
    order: 3;
  }
}

@media (max-width: 560px) {
  .app-header {
    gap: var(--space-3);
    padding-top: var(--space-3);
    padding-bottom: var(--space-3);
  }

  .app-header__brand {
    align-items: center;
    gap: var(--space-3);
  }

  .brand-mark {
    width: 34px;
    height: 34px;
    margin-top: 0;
  }

  .eyebrow {
    margin-bottom: 0.15rem;
  }

  .app-header__title {
    font-size: var(--text-2xl);
  }

  .app-header__description {
    display: none;
  }

  .app-header__actions {
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .user-chip {
    padding: 0.25rem 0.55rem;
    font-size: var(--text-xs);
  }

  .user-chip__label {
    display: none;
  }

  .app-header__shortcut {
    display: none;
  }

  .app-header__create {
    flex: 1 1 auto;
    min-height: 44px;
    padding-inline: 0.9rem;
    order: 0;
  }
}
</style>
