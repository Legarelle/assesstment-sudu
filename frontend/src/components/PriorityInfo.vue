<template>
  <details class="priority-info">
    <summary class="priority-info__summary">
      <svg class="priority-info__icon" viewBox="0 0 16 16" aria-hidden="true">
        <circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" stroke-width="1.4" />
        <path d="M8 7.1v3.3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
        <circle cx="8" cy="5" r="0.8" fill="currentColor" />
      </svg>
      <span>How priority is scored</span>
      <svg class="priority-info__chevron" viewBox="0 0 16 16" aria-hidden="true">
        <path
          d="m3.5 6 4.5 4.5L12.5 6"
          fill="none"
          stroke="currentColor"
          stroke-width="1.9"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
    </summary>
    <p class="priority-info__body">
      Priority score is a rule-based estimate: 70% due-date urgency + 30% quantity, scaled 0–100.
      <strong>Not AI.</strong> Completed orders have no score. Overdue and due-soon orders are
      flagged with an icon and text.
    </p>
  </details>
</template>

<style scoped>
.priority-info {
  border: var(--border-width) solid var(--color-border);
  background: var(--color-surface);
  box-shadow: 3px 3px 0 var(--color-border);
}

.priority-info__summary {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-height: 40px;
  padding: 0.5rem 0.75rem;
  color: var(--color-text);
  cursor: pointer;
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: var(--tracking-wide);
  list-style: none;
  text-transform: uppercase;
}

.priority-info__summary::-webkit-details-marker {
  display: none;
}

.priority-info__summary:hover {
  background: var(--color-surface-hover);
}

.priority-info__icon {
  flex: none;
  width: 0.95rem;
  height: 0.95rem;
}

.priority-info__chevron {
  flex: none;
  width: 0.9rem;
  height: 0.9rem;
  margin-left: auto;
  transition: transform var(--duration-fast) ease;
}

.priority-info[open] .priority-info__chevron {
  transform: rotate(180deg);
}

.priority-info__body {
  max-width: 75ch;
  padding: 0 0.75rem 0.7rem;
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  line-height: 1.5;
}

.priority-info__body strong {
  color: var(--color-text);
  font-weight: 700;
}

@media (max-width: 720px) {
  .priority-info__summary {
    min-height: 44px;
    padding: 0.4rem 0.6rem;
  }

  .priority-info__body {
    padding: 0 0.6rem 0.6rem;
  }
}
</style>
