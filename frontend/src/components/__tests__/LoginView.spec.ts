import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { nextTick } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as authApi from '../../api/auth';
import { ApiError, getAuthToken, setAuthToken } from '../../api/client';
import { useAuthStore } from '../../stores/auth';
import LoginView from '../LoginView.vue';

vi.mock('../../api/auth', () => ({
  loginRequest: vi.fn(),
  registerRequest: vi.fn(),
  fetchOAuthProviders: vi.fn(),
  beginOAuth: vi.fn(),
}));

let wrapper: VueWrapper | null = null;

function mountLogin() {
  const pinia = createPinia();
  setActivePinia(pinia);
  const store = useAuthStore();
  store.requireLogin();
  wrapper = mount(LoginView, { attachTo: document.body, global: { plugins: [pinia] } });
  return { wrapper, store };
}

function hasInert(selector: string): boolean {
  const element = document.querySelector(selector);
  return element instanceof HTMLElement && element.hasAttribute('inert');
}

function rightToggleButton(target: VueWrapper, label: string) {
  const button = target
    .findAll('.login-toggle-panel--right .login-toggle-button')
    .find((candidate) => candidate.text() === label);
  if (!button) throw new Error(`Missing toggle button: ${label}`);
  return button;
}

async function openRegisterPanel(target: VueWrapper): Promise<void> {
  await rightToggleButton(target, 'Create Account').trigger('click');
  await nextTick();
}

async function fillValidRegistration(target: VueWrapper): Promise<void> {
  await target.find('#register-username').setValue('jane.doe');
  await target.find('#register-email').setValue('jane@example.com');
  await target.find('#register-password').setValue('strong-pass-123');
}

beforeEach(() => {
  vi.mocked(authApi.loginRequest).mockReset();
  vi.mocked(authApi.registerRequest).mockReset();
  vi.mocked(authApi.fetchOAuthProviders).mockReset();
  vi.mocked(authApi.beginOAuth).mockReset();
  vi.mocked(authApi.fetchOAuthProviders).mockResolvedValue({ google: false, github: false });
  setAuthToken(null);
});

afterEach(() => {
  wrapper?.unmount();
  wrapper = null;
});

describe('LoginView', () => {
  it('shows the password form first and keeps the create-account panel hidden behind its trigger', async () => {
    const { wrapper } = mountLogin();
    await flushPromises();

    expect(wrapper.find('h1').text()).toBe('Sign In');
    expect(wrapper.find('label[for="login-username"]').text()).toBe('Username or email');
    expect(wrapper.find('label[for="login-password"]').text()).toBe('Password');
    expect(wrapper.find('#login-username').attributes('type')).toBe('text');
    expect(wrapper.find('#login-password').attributes('type')).toBe('password');
    expect(wrapper.find('.login-panel--signin .login-submit').text()).toContain('Sign In');
    expect(wrapper.find('.login-demo-hint').text()).toContain('manager');
    expect(wrapper.find('.login-demo-hint').text()).toContain('manager123');
    expect(
      wrapper
        .findAll('.login-panel--signin .login-mobile-actions .login-switch')
        .map((b) => b.text()),
    ).toEqual(['Create an account']);
    expect(
      wrapper.findAll('.login-toggle-panel--right .login-toggle-button').map((b) => b.text()),
    ).toEqual(['Create Account']);
    expect(wrapper.find('.login-panel--social').exists()).toBe(false);
    expect(wrapper.text()).not.toContain('Social Sign In');
    expect(wrapper.find('.login-card').classes()).not.toContain('is-register');
    expect(hasInert('.login-panel--signin')).toBe(false);
    expect(hasInert('.login-panel--register')).toBe(true);
    expect(hasInert('.login-toggle-panel--right')).toBe(false);
    expect(hasInert('.login-toggle-panel--left')).toBe(true);
  });

  it('shows labelled Google and GitHub buttons on the sign-in panel', async () => {
    const { wrapper } = mountLogin();
    await flushPromises();

    const signInButtons = wrapper.findAll('.login-panel--signin .social-btn');
    expect(signInButtons).toHaveLength(2);
    expect(signInButtons.map((button) => button.find('.social-btn__label--full').text())).toEqual([
      'Sign in with Google',
      'Sign in with GitHub',
    ]);
    expect(signInButtons.map((button) => button.find('.social-btn__label--short').text())).toEqual([
      'Google',
      'GitHub',
    ]);
    expect(signInButtons.map((button) => button.attributes('aria-label'))).toEqual([
      'Sign in with Google',
      'Sign in with GitHub',
    ]);
    expect(signInButtons.every((button) => button.find('svg').exists())).toBe(true);
  });

  it('slides to the create-account panel, moves focus to Username, and slides back', async () => {
    const { wrapper } = mountLogin();
    await flushPromises();

    await openRegisterPanel(wrapper);

    expect(wrapper.find('.login-card').classes()).toContain('is-register');
    expect(hasInert('.login-panel--signin')).toBe(true);
    expect(hasInert('.login-panel--register')).toBe(false);
    expect(hasInert('.login-toggle-panel--right')).toBe(true);
    expect(hasInert('.login-toggle-panel--left')).toBe(false);
    expect(document.activeElement?.id).toBe('register-username');
    expect(wrapper.find('#register-title').text()).toBe('Create Account');
    expect(wrapper.find('label[for="register-username"]').text()).toBe('Username');
    expect(wrapper.find('label[for="register-email"]').text()).toBe('Email');
    expect(wrapper.find('label[for="register-password"]').text()).toBe('Password');
    expect(wrapper.find('.login-panel--register input[type="checkbox"]').exists()).toBe(false);
    expect(wrapper.find('.login-panel--register .login-submit').text()).toContain('Create Account');
    expect(wrapper.find('.login-panel--register .login-form__subtitle').text()).toContain(
      'username, email, and password',
    );
    expect(wrapper.find('#register-username-hint').text()).toContain('3–30 characters');
    expect(wrapper.find('#register-password-hint').text()).toBe('8–72 characters.');
    expect(wrapper.find('#register-username').attributes('aria-describedby')).toBe(
      'register-username-hint',
    );
    expect(wrapper.find('#register-password').attributes('aria-describedby')).toBe(
      'register-password-hint',
    );

    const socialButtons = wrapper.findAll('.login-panel--register .social-btn');
    expect(socialButtons).toHaveLength(2);
    expect(socialButtons.map((button) => button.find('.social-btn__label--full').text())).toEqual([
      'Sign up with Google',
      'Sign up with GitHub',
    ]);
    expect(socialButtons.map((button) => button.attributes('aria-label'))).toEqual([
      'Sign up with Google',
      'Sign up with GitHub',
    ]);

    const toggle = wrapper.find('.login-panel--register .login-field__toggle');
    expect(toggle.attributes('aria-controls')).toBe('register-password');
    expect(wrapper.find('#register-password').attributes('type')).toBe('password');
    await toggle.trigger('click');
    expect(wrapper.find('#register-password').attributes('type')).toBe('text');
    expect(toggle.attributes('aria-label')).toBe('Hide password');
    await toggle.trigger('click');
    expect(wrapper.find('#register-password').attributes('type')).toBe('password');

    await wrapper.find('.login-toggle-panel--left .login-toggle-button').trigger('click');
    await nextTick();

    expect(wrapper.find('.login-card').classes()).not.toContain('is-register');
    expect(hasInert('.login-panel--signin')).toBe(false);
    expect(hasInert('.login-panel--register')).toBe(true);
    expect(document.activeElement?.id).toBe('login-username');
  });

  it('switches between the sign-in and create-account panels with the narrow-screen switch buttons', async () => {
    const { wrapper } = mountLogin();
    await flushPromises();

    const signInSwitches = wrapper.findAll(
      '.login-panel--signin .login-mobile-actions .login-switch',
    );
    expect(signInSwitches).toHaveLength(1);
    await signInSwitches[0]?.trigger('click');
    await nextTick();
    expect(wrapper.find('.login-card').classes()).toContain('is-register');
    expect(wrapper.find('.login-panel--register .login-switch').text()).toBe('Back to sign in');

    await wrapper.find('.login-panel--register .login-switch').trigger('click');
    await nextTick();
    expect(wrapper.find('.login-card').classes()).not.toContain('is-register');
  });

  it('validates required sign-in fields, marks them invalid, and focuses the first invalid field', async () => {
    const { wrapper } = mountLogin();

    await wrapper.find('.login-panel--signin form').trigger('submit');

    expect(wrapper.find('#login-username-error').text()).toBe('Username or email is required.');
    expect(wrapper.find('#login-password-error').text()).toBe('Password is required.');
    expect(wrapper.find('#login-username').attributes('aria-invalid')).toBe('true');
    expect(wrapper.find('#login-username').attributes('aria-describedby')).toBe(
      'login-username-error',
    );
    expect(document.activeElement?.id).toBe('login-username');
    expect(authApi.loginRequest).not.toHaveBeenCalled();

    await wrapper.find('#login-username').setValue('manager');
    expect(wrapper.find('#login-username-error').exists()).toBe(false);
    await wrapper.find('.login-panel--signin form').trigger('submit');

    expect(wrapper.find('#login-password-error').text()).toBe('Password is required.');
    expect(document.activeElement?.id).toBe('login-password');
    expect(authApi.loginRequest).not.toHaveBeenCalled();
  });

  it('toggles password visibility with an accessible button', async () => {
    const { wrapper } = mountLogin();
    const password = wrapper.find('#login-password');
    const toggle = wrapper.find('.login-panel--signin .login-field__toggle');

    expect(password.attributes('type')).toBe('password');
    expect(toggle.attributes('aria-label')).toBe('Show password');
    expect(toggle.attributes('aria-controls')).toBe('login-password');

    await toggle.trigger('click');

    expect(password.attributes('type')).toBe('text');
    expect(toggle.attributes('aria-label')).toBe('Hide password');

    await toggle.trigger('click');

    expect(password.attributes('type')).toBe('password');
    expect(toggle.attributes('aria-label')).toBe('Show password');
  });

  it('starts OAuth for a configured provider and explains an unconfigured one', async () => {
    vi.mocked(authApi.fetchOAuthProviders).mockResolvedValue({ google: true, github: false });
    const { wrapper } = mountLogin();
    await flushPromises();

    const [googleButton, githubButton] = wrapper.findAll('.login-panel--signin .social-btn');
    await githubButton?.trigger('click');

    expect(wrapper.find('.login-panel--signin [role="alert"]').text()).toContain(
      'GitHub sign-in is not available right now.',
    );
    expect(wrapper.find('.login-panel--signin [role="alert"]').text()).toContain(
      'Use your username and password instead',
    );
    expect(wrapper.find('.login-panel--signin [role="alert"]').text()).not.toContain(
      'OAuth client ID',
    );
    expect(authApi.beginOAuth).not.toHaveBeenCalled();

    await googleButton?.trigger('click');

    expect(authApi.beginOAuth).toHaveBeenCalledWith('google');
    expect(wrapper.find('.login-panel--signin [role="alert"]').exists()).toBe(false);
  });

  it('explains when social sign-in availability could not be loaded', async () => {
    vi.mocked(authApi.fetchOAuthProviders).mockRejectedValue(
      new ApiError(0, 'NETWORK_ERROR', 'Unable to reach the server.'),
    );
    const { wrapper } = mountLogin();
    await flushPromises();

    await wrapper.findAll('.login-panel--signin .social-btn')[0]?.trigger('click');

    expect(wrapper.find('.login-panel--signin [role="alert"]').text()).toContain(
      'Social sign-in is unavailable right now',
    );
    expect(wrapper.find('.login-panel--signin [role="alert"]').text()).toContain(
      'Use your username and password instead',
    );
    expect(wrapper.find('.login-panel--signin [role="alert"]').text()).not.toContain(
      'API is running',
    );
    expect(authApi.beginOAuth).not.toHaveBeenCalled();
  });

  it('validates registration fields client-side and focuses the first invalid field', async () => {
    const { wrapper } = mountLogin();
    await flushPromises();
    await openRegisterPanel(wrapper);

    await wrapper.find('.login-panel--register form').trigger('submit');

    expect(wrapper.find('#register-username-error').text()).toBe('Username is required.');
    expect(wrapper.find('#register-email-error').text()).toBe('Email is required.');
    expect(wrapper.find('#register-password-error').text()).toBe('Password is required.');
    expect(wrapper.find('#register-username').attributes('aria-invalid')).toBe('true');
    expect(wrapper.find('#register-username').attributes('aria-describedby')).toBe(
      'register-username-hint register-username-error',
    );
    expect(document.activeElement?.id).toBe('register-username');
    expect(authApi.registerRequest).not.toHaveBeenCalled();

    await wrapper.find('#register-username').setValue('ab');
    await wrapper.find('#register-email').setValue('not-an-email');
    await wrapper.find('#register-password').setValue('short');
    await wrapper.find('.login-panel--register form').trigger('submit');

    expect(wrapper.find('#register-username-error').text()).toBe(
      'Username must be 3-30 characters.',
    );
    expect(wrapper.find('#register-email-error').text()).toBe('Enter a valid email address.');
    expect(wrapper.find('#register-password-error').text()).toBe(
      'Password must be at least 8 characters.',
    );
    expect(document.activeElement?.id).toBe('register-username');
    expect(authApi.registerRequest).not.toHaveBeenCalled();

    await wrapper.find('#register-username').setValue('jane.doe');
    await wrapper.find('.login-panel--register form').trigger('submit');

    expect(wrapper.find('#register-email-error').text()).toBe('Enter a valid email address.');
    expect(wrapper.find('#register-password-error').text()).toBe(
      'Password must be at least 8 characters.',
    );
    expect(document.activeElement?.id).toBe('register-email');
    expect(authApi.registerRequest).not.toHaveBeenCalled();

    await wrapper.find('#register-email').setValue('jane@example.com');
    await wrapper.find('#register-password').setValue('p'.repeat(73));
    await wrapper.find('.login-panel--register form').trigger('submit');
    expect(wrapper.find('#register-password-error').text()).toBe(
      'Password must be 72 characters or fewer.',
    );
    expect(document.activeElement?.id).toBe('register-password');
    expect(authApi.registerRequest).not.toHaveBeenCalled();
  });

  it('creates an account with trimmed values and signs the new user in', async () => {
    vi.mocked(authApi.registerRequest).mockResolvedValueOnce({
      token: 'new-account-token',
      tokenType: 'Bearer',
      expiresIn: 3600,
      user: { username: 'jane.doe', email: 'jane@example.com' },
    });
    const { wrapper, store } = mountLogin();
    await flushPromises();
    await openRegisterPanel(wrapper);

    await wrapper.find('#register-username').setValue('  jane.doe  ');
    await wrapper.find('#register-email').setValue('  jane@example.com  ');
    await wrapper.find('#register-password').setValue('strong-pass-123');
    await wrapper.find('.login-panel--register form').trigger('submit');
    await flushPromises();

    expect(authApi.registerRequest).toHaveBeenCalledWith({
      username: 'jane.doe',
      email: 'jane@example.com',
      password: 'strong-pass-123',
    });
    expect(store.status).toBe('authenticated');
    expect(store.username).toBe('jane.doe');
    expect(getAuthToken()).toBe('new-account-token');
  });

  it('maps a duplicate-email conflict onto the email field', async () => {
    vi.mocked(authApi.registerRequest).mockRejectedValueOnce(
      new ApiError(409, 'EMAIL_TAKEN', 'An account with this email already exists.'),
    );
    const { wrapper, store } = mountLogin();
    await flushPromises();
    await openRegisterPanel(wrapper);
    await fillValidRegistration(wrapper);

    await wrapper.find('.login-panel--register form').trigger('submit');
    await flushPromises();

    expect(wrapper.find('#register-email-error').text()).toBe(
      'An account with this email already exists.',
    );
    expect(document.activeElement?.id).toBe('register-email');
    expect(wrapper.find('.login-panel--register [role="alert"]').exists()).toBe(false);
    expect(store.status).toBe('login-required');
    expect(getAuthToken()).toBeNull();
  });

  it('shows a general alert when registration fails without field details', async () => {
    vi.mocked(authApi.registerRequest).mockRejectedValueOnce(
      new ApiError(0, 'NETWORK_ERROR', 'Unable to reach the server.'),
    );
    const { wrapper, store } = mountLogin();
    await flushPromises();
    await openRegisterPanel(wrapper);
    await fillValidRegistration(wrapper);

    await wrapper.find('.login-panel--register form').trigger('submit');
    await flushPromises();

    expect(wrapper.find('.login-panel--register [role="alert"]').text()).toContain(
      'Unable to reach the server.',
    );
    expect(store.status).toBe('login-required');
    expect(getAuthToken()).toBeNull();
  });

  it('submits trimmed sign-in credentials, shows a server error, and clears it on input', async () => {
    const { wrapper, store } = mountLogin();
    await flushPromises();
    vi.mocked(authApi.loginRequest).mockRejectedValueOnce(
      new ApiError(401, 'UNAUTHORIZED', 'Invalid username or password.'),
    );

    await wrapper.find('#login-username').setValue(' manager ');
    await wrapper.find('#login-password').setValue('wrong-password');
    await wrapper.find('.login-panel--signin form').trigger('submit');
    await flushPromises();

    expect(authApi.loginRequest).toHaveBeenCalledWith('manager', 'wrong-password');
    expect(authApi.loginRequest).toHaveBeenCalledTimes(1);
    expect(wrapper.find('.login-panel--signin [role="alert"]').text()).toContain(
      'Invalid username or password.',
    );
    expect(store.status).toBe('login-required');
    expect(store.isLoggingIn).toBe(false);
    expect(getAuthToken()).toBeNull();

    await wrapper.find('#login-password').setValue('manager123');
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);

    vi.mocked(authApi.loginRequest).mockResolvedValueOnce({
      token: 'signed-token',
      tokenType: 'Bearer',
      expiresIn: 3600,
    });
    await wrapper.find('.login-panel--signin form').trigger('submit');
    await flushPromises();

    expect(authApi.loginRequest).toHaveBeenLastCalledWith('manager', 'manager123');
    expect(store.status).toBe('authenticated');
    expect(getAuthToken()).toBe('signed-token');
  });
});
