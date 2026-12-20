<script setup lang="ts">
import { computed } from 'vue';
import type { OAuthProvider } from '../api/auth';

const props = withDefaults(defineProps<{ busy?: boolean; mode?: 'signin' | 'signup' }>(), {
  busy: false,
  mode: 'signin',
});

const emit = defineEmits<{ select: [provider: OAuthProvider] }>();

const actionLabel = computed(() => (props.mode === 'signup' ? 'Sign up with' : 'Sign in with'));
const groupLabel = computed(() =>
  props.mode === 'signup' ? 'Sign up with a social account' : 'Sign in with a social account',
);
</script>

<template>
  <div class="social-buttons" role="group" :aria-label="groupLabel">
    <button
      type="button"
      class="social-btn"
      :disabled="busy"
      :aria-busy="busy ? 'true' : undefined"
      :aria-label="`${actionLabel} Google`"
      :title="`${actionLabel} Google`"
      @click="emit('select', 'google')"
    >
      <svg class="social-btn__icon" viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="#4285F4"
          d="M23.5 12.27c0-.82-.07-1.6-.2-2.36H12v4.47h6.46c-.28 1.5-1.13 2.77-2.4 3.62v3h3.89c2.27-2.09 3.55-5.17 3.55-8.73Z"
        />
        <path
          fill="#34A853"
          d="M12 24c3.24 0 5.96-1.07 7.95-2.9l-3.89-3c-1.08.72-2.46 1.16-4.06 1.16-3.12 0-5.77-2.1-6.71-4.94H1.27v3.1C3.25 21.3 7.31 24 12 24Z"
        />
        <path
          fill="#FBBC05"
          d="M5.29 14.32A7.2 7.2 0 0 1 4.91 12c0-.8.14-1.58.38-2.32V6.58H1.27A12 12 0 0 0 0 12c0 1.94.46 3.77 1.27 5.42l4.02-3.1Z"
        />
        <path
          fill="#EA4335"
          d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0 7.31 0 3.25 2.7 1.27 6.58l4.02 3.1C6.23 6.84 8.88 4.75 12 4.75Z"
        />
      </svg>
      <span class="social-btn__label social-btn__label--full" aria-hidden="true"
        >{{ actionLabel }} Google</span
      >
      <span class="social-btn__label social-btn__label--short" aria-hidden="true">Google</span>
    </button>

    <button
      type="button"
      class="social-btn"
      :disabled="busy"
      :aria-busy="busy ? 'true' : undefined"
      :aria-label="`${actionLabel} GitHub`"
      :title="`${actionLabel} GitHub`"
      @click="emit('select', 'github')"
    >
      <svg class="social-btn__icon" viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="currentColor"
          d="M12 .5C5.73.5.5 5.73.5 12a11.5 11.5 0 0 0 7.86 10.92c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.36-3.88-1.36-.53-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.68 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11.1 11.1 0 0 1 5.8 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.12 3.05.74.81 1.18 1.83 1.18 3.09 0 4.41-2.69 5.38-5.25 5.67.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 23.5 12C23.5 5.73 18.27.5 12 .5Z"
        />
      </svg>
      <span class="social-btn__label social-btn__label--full" aria-hidden="true"
        >{{ actionLabel }} GitHub</span
      >
      <span class="social-btn__label social-btn__label--short" aria-hidden="true">GitHub</span>
    </button>
  </div>
</template>

<style scoped>
.social-buttons {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3);
  width: 100%;
}

.social-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  min-height: 46px;
  padding: 0.5rem 0.75rem;
  border: var(--border-width) solid var(--login-social-border);
  border-radius: var(--radius-sm);
  background: var(--login-social-bg);
  color: var(--login-social-ink);
  cursor: pointer;
  font-family: var(--font-body);
  font-size: var(--text-sm);
  font-weight: 600;
  line-height: 1.2;
  transition:
    background-color var(--duration-fast) ease,
    transform var(--duration-fast) ease;
}

.social-btn:hover:not(:disabled) {
  background: var(--login-social-hover);
}

.social-btn:active:not(:disabled) {
  transform: translateY(1px);
}

.social-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.social-btn__icon {
  flex: none;
  width: 20px;
  height: 20px;
}

.social-btn__label--short {
  display: none;
}

@media (max-width: 540px) {
  .social-btn {
    padding: 0.45rem 0.6rem;
  }

  .social-btn__label--full {
    display: none;
  }

  .social-btn__label--short {
    display: inline;
  }
}
</style>
