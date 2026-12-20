import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import PriorityScoreInfo from '../PriorityScoreInfo.vue';

let wrapper: VueWrapper | null = null;

function mountInfo() {
  wrapper = mount(PriorityScoreInfo, { attachTo: document.body });
  return wrapper;
}

function tooltip(): HTMLElement | null {
  return document.body.querySelector<HTMLElement>('.priority-tip');
}

afterEach(() => {
  wrapper?.unmount();
  wrapper = null;
  document.body.innerHTML = '';
  vi.useRealTimers();
});

describe('PriorityScoreInfo', () => {
  it('shows the themed scoring message on hover and hides it after leaving', async () => {
    vi.useFakeTimers();
    const info = mountInfo();
    const trigger = info.find('.priority-info-trigger');

    expect(tooltip()).toBeNull();
    await trigger.trigger('mouseenter');
    await vi.advanceTimersByTimeAsync(120);
    await flushPromises();

    const tip = tooltip();
    expect(tip).not.toBeNull();
    expect(tip?.getAttribute('role')).toBe('tooltip');
    expect(tip?.getAttribute('id')).toMatch(/^priority-score-tooltip-/);
    expect(tip?.textContent).toContain('How priority is scored');
    expect(tip?.textContent).toContain('70% due-date urgency + 30% quantity');
    expect(tip?.textContent).toContain('Not AI.');
    expect(tip?.textContent).toContain('Completed orders have no score.');
    expect(trigger.attributes('aria-describedby')).toBe(tip?.getAttribute('id'));

    await trigger.trigger('mouseleave');
    await vi.advanceTimersByTimeAsync(120);
    await flushPromises();
    expect(tooltip()).toBeNull();
  });

  it('shows on focus, closes on Escape or outside pointer interaction, and supports click pinning', async () => {
    const info = mountInfo();
    const trigger = info.find('.priority-info-trigger');

    await trigger.trigger('focus');
    await flushPromises();
    expect(tooltip()).not.toBeNull();

    await trigger.trigger('keydown', { key: 'Escape' });
    await flushPromises();
    expect(tooltip()).toBeNull();

    await trigger.trigger('click');
    await flushPromises();
    expect(tooltip()).not.toBeNull();

    const outside = document.createElement('button');
    document.body.appendChild(outside);
    outside.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await flushPromises();
    expect(tooltip()).toBeNull();

    await trigger.trigger('click');
    await flushPromises();
    expect(tooltip()).not.toBeNull();
    await trigger.trigger('click');
    await flushPromises();
    expect(tooltip()).toBeNull();
  });
});
