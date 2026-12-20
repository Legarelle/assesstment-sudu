<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref } from 'vue';
import { storeToRefs } from 'pinia';
import {
  beginOAuth,
  fetchOAuthProviders,
  type OAuthProvider,
  type OAuthProviders,
} from '../api/auth';
import { useAuthStore } from '../stores/auth';
import LoginSocialButtons from './LoginSocialButtons.vue';

type LoginPanel = 'signin' | 'register';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const USERNAME_MIN_LENGTH = 3;
const USERNAME_MAX_LENGTH = 30;
const USERNAME_PATTERN = /^[A-Za-z0-9._-]+$/;
const EMAIL_MAX_LENGTH = 254;
const PASSWORD_MIN_LENGTH = 8;
const PASSWORD_MAX_LENGTH = 72;

const auth = useAuthStore();
const { isLoggingIn, isRegistering, error } = storeToRefs(auth);

const activePanel = ref<LoginPanel>('signin');
const isRedirecting = ref(false);
const providers = ref<OAuthProviders | null>(null);
const providersError = ref(false);
const socialNotice = ref('');
const registerAlert = ref('');
const showPassword = ref(false);
const showRegisterPassword = ref(false);
const form = reactive({ username: '', password: '' });
const fieldErrors = reactive({ username: '', password: '' });
const registerForm = reactive({ username: '', email: '', password: '' });
const registerErrors = reactive({ username: '', email: '', password: '' });

const usernameRef = ref<HTMLInputElement | null>(null);
const passwordRef = ref<HTMLInputElement | null>(null);
const registerUsernameRef = ref<HTMLInputElement | null>(null);
const registerEmailRef = ref<HTMLInputElement | null>(null);
const registerPasswordRef = ref<HTMLInputElement | null>(null);

const activePanelTitle = computed(() => {
  if (activePanel.value === 'register') return 'register-title';
  return 'login-title';
});
const signInAlert = computed(() => socialNotice.value || error.value);
const registerPanelAlert = computed(() => registerAlert.value || socialNotice.value);

onMounted(() => {
  void loadProviderStatus();
});

async function loadProviderStatus(): Promise<void> {
  try {
    providers.value = await fetchOAuthProviders();
    providersError.value = false;
  } catch {
    providers.value = null;
    providersError.value = true;
  }
}

function clearServerError(): void {
  socialNotice.value = '';
  if (error.value) auth.clearError();
}

function handleUsernameInput(): void {
  fieldErrors.username = '';
  clearServerError();
}

function handlePasswordInput(): void {
  fieldErrors.password = '';
  clearServerError();
}

function togglePasswordVisibility(): void {
  showPassword.value = !showPassword.value;
}

function toggleRegisterPasswordVisibility(): void {
  showRegisterPassword.value = !showRegisterPassword.value;
}

async function handleSubmit(): Promise<void> {
  if (isLoggingIn.value) return;
  socialNotice.value = '';
  fieldErrors.username = form.username.trim() ? '' : 'Username or email is required.';
  fieldErrors.password = form.password ? '' : 'Password is required.';
  if (fieldErrors.username) {
    usernameRef.value?.focus();
    return;
  }
  if (fieldErrors.password) {
    passwordRef.value?.focus();
    return;
  }
  const ok = await auth.login(form.username.trim(), form.password);
  if (ok) {
    form.password = '';
    showPassword.value = false;
  }
}

function showRegisterPanel(): void {
  if (activePanel.value === 'register') return;
  socialNotice.value = '';
  registerAlert.value = '';
  activePanel.value = 'register';
  void nextTick(() => registerUsernameRef.value?.focus());
}

function showSignInPanel(): void {
  if (activePanel.value === 'signin') return;
  socialNotice.value = '';
  registerAlert.value = '';
  activePanel.value = 'signin';
  void nextTick(() => usernameRef.value?.focus());
}

function clearRegisterFeedback(): void {
  registerAlert.value = '';
  socialNotice.value = '';
}

function handleRegisterUsernameInput(): void {
  registerErrors.username = '';
  clearRegisterFeedback();
}

function handleRegisterEmailInput(): void {
  registerErrors.email = '';
  clearRegisterFeedback();
}

function handleRegisterPasswordInput(): void {
  registerErrors.password = '';
  clearRegisterFeedback();
}

function validateRegisterForm(): boolean {
  const username = registerForm.username.trim();
  const email = registerForm.email.trim();
  const password = registerForm.password;

  registerErrors.username = !username
    ? 'Username is required.'
    : username.length < USERNAME_MIN_LENGTH || username.length > USERNAME_MAX_LENGTH
      ? `Username must be ${USERNAME_MIN_LENGTH}-${USERNAME_MAX_LENGTH} characters.`
      : USERNAME_PATTERN.test(username)
        ? ''
        : 'Username can only contain letters, numbers, dots, dashes, and underscores.';
  registerErrors.email = !email
    ? 'Email is required.'
    : email.length > EMAIL_MAX_LENGTH
      ? `Email must be ${EMAIL_MAX_LENGTH} characters or fewer.`
      : EMAIL_PATTERN.test(email)
        ? ''
        : 'Enter a valid email address.';
  registerErrors.password = !password
    ? 'Password is required.'
    : password.length < PASSWORD_MIN_LENGTH
      ? `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`
      : password.length > PASSWORD_MAX_LENGTH
        ? `Password must be ${PASSWORD_MAX_LENGTH} characters or fewer.`
        : '';

  if (registerErrors.username) {
    registerUsernameRef.value?.focus();
    return false;
  }
  if (registerErrors.email) {
    registerEmailRef.value?.focus();
    return false;
  }
  if (registerErrors.password) {
    registerPasswordRef.value?.focus();
    return false;
  }
  return true;
}

async function handleRegister(): Promise<void> {
  if (isRegistering.value) return;
  registerAlert.value = '';
  socialNotice.value = '';
  if (!validateRegisterForm()) return;

  const outcome = await auth.register({
    username: registerForm.username.trim(),
    email: registerForm.email.trim(),
    password: registerForm.password,
  });
  if (outcome.ok) {
    registerForm.username = '';
    registerForm.email = '';
    registerForm.password = '';
    showRegisterPassword.value = false;
    return;
  }

  registerErrors.username = outcome.fieldErrors.username ?? '';
  registerErrors.email = outcome.fieldErrors.email ?? '';
  registerErrors.password = outcome.fieldErrors.password ?? '';
  registerAlert.value = outcome.message;
  if (registerErrors.username) registerUsernameRef.value?.focus();
  else if (registerErrors.email) registerEmailRef.value?.focus();
  else if (registerErrors.password) registerPasswordRef.value?.focus();
}

function providerLabel(provider: OAuthProvider): string {
  return provider === 'google' ? 'Google' : 'GitHub';
}

function handleOAuth(provider: OAuthProvider): void {
  if (isLoggingIn.value || isRegistering.value || isRedirecting.value) return;
  socialNotice.value = '';
  registerAlert.value = '';
  if (error.value) auth.clearError();

  if (!providers.value) {
    socialNotice.value = providersError.value
      ? 'Social sign-in is unavailable right now. Use your username and password instead, or contact your administrator.'
      : 'Social sign-in is still loading. Please try again in a moment.';
    return;
  }

  if (!providers.value[provider]) {
    socialNotice.value = `${providerLabel(provider)} sign-in is not available right now. Use your username and password instead, or contact your administrator.`;
    return;
  }

  isRedirecting.value = true;
  try {
    beginOAuth(provider);
  } catch {
    isRedirecting.value = false;
    socialNotice.value = `Could not start ${providerLabel(provider)} sign-in. Use your username and password instead, or try again.`;
  }
}
</script>

<template>
  <main id="login-main" class="login-page" tabindex="-1" :aria-labelledby="activePanelTitle">
    <div
      class="login-card"
      :class="{
        'is-register': activePanel === 'register',
      }"
    >
      <div class="login-panel login-panel--signin" :inert="activePanel !== 'signin' || undefined">
        <form class="login-form" novalidate @submit.prevent="handleSubmit">
          <h1 id="login-title" class="login-form__title">Sign In</h1>
          <p class="login-form__subtitle">
            Sign in with your username or email to open the Production Order Dashboard.
          </p>

          <p v-if="signInAlert" class="login-form__alert" role="alert">
            <svg class="login-form__alert-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path
                d="M10 2.4 18 16.2H2L10 2.4Z"
                stroke="currentColor"
                stroke-width="1.5"
                stroke-linejoin="round"
              />
              <path
                d="M10 7.4v4.2"
                stroke="currentColor"
                stroke-width="1.7"
                stroke-linecap="round"
              />
              <circle cx="10" cy="14" r="1" fill="currentColor" />
            </svg>
            <span>{{ signInAlert }}</span>
          </p>

          <div class="login-field">
            <label class="login-field__label" for="login-username">Username or email</label>
            <input
              id="login-username"
              ref="usernameRef"
              v-model="form.username"
              class="login-field__input"
              name="username"
              type="text"
              autocomplete="username"
              autocapitalize="none"
              spellcheck="false"
              placeholder="Username or email"
              required
              :aria-invalid="fieldErrors.username ? 'true' : undefined"
              :aria-describedby="fieldErrors.username ? 'login-username-error' : undefined"
              @input="handleUsernameInput"
            />
            <p v-if="fieldErrors.username" id="login-username-error" class="login-field__error">
              {{ fieldErrors.username }}
            </p>
          </div>

          <div class="login-field">
            <label class="login-field__label" for="login-password">Password</label>
            <div class="login-field__control">
              <input
                id="login-password"
                ref="passwordRef"
                v-model="form.password"
                class="login-field__input login-field__input--with-action"
                name="password"
                :type="showPassword ? 'text' : 'password'"
                autocomplete="current-password"
                placeholder="Password"
                required
                :aria-invalid="fieldErrors.password ? 'true' : undefined"
                :aria-describedby="fieldErrors.password ? 'login-password-error' : undefined"
                @input="handlePasswordInput"
              />
              <button
                type="button"
                class="login-field__toggle"
                :aria-label="showPassword ? 'Hide password' : 'Show password'"
                aria-controls="login-password"
                @click="togglePasswordVisibility"
              >
                <svg v-if="showPassword" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path
                    d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12Z"
                    stroke="currentColor"
                    stroke-width="1.8"
                    stroke-linejoin="round"
                  />
                  <circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="1.8" />
                  <path
                    d="m4 4 16 16"
                    stroke="currentColor"
                    stroke-width="1.8"
                    stroke-linecap="round"
                  />
                </svg>
                <svg v-else viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path
                    d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12Z"
                    stroke="currentColor"
                    stroke-width="1.8"
                    stroke-linejoin="round"
                  />
                  <circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="1.8" />
                </svg>
              </button>
            </div>
            <p v-if="fieldErrors.password" id="login-password-error" class="login-field__error">
              {{ fieldErrors.password }}
            </p>
          </div>

          <button
            type="submit"
            class="login-submit"
            :disabled="isLoggingIn"
            :aria-busy="isLoggingIn ? 'true' : undefined"
          >
            <span v-if="isLoggingIn" class="spinner" aria-hidden="true"></span>
            {{ isLoggingIn ? 'Signing in…' : 'Sign In' }}
          </button>

          <p class="login-demo-hint">
            Demo account: <code>manager</code> / <code>manager123</code> — demo only.
          </p>

          <p class="login-social-divider"><span>or continue with</span></p>

          <div class="login-social">
            <LoginSocialButtons :busy="isRedirecting" @select="handleOAuth" />
          </div>

          <div class="login-mobile-actions">
            <button type="button" class="login-switch" @click="showRegisterPanel">
              Create an account
            </button>
          </div>
        </form>
      </div>

      <div
        class="login-panel login-panel--register"
        :inert="activePanel !== 'register' || undefined"
      >
        <form class="login-form" novalidate @submit.prevent="handleRegister">
          <h1 id="register-title" class="login-form__title">Create Account</h1>
          <p class="login-form__subtitle">
            Create your manager account with a username, email, and password. Your username is shown
            on every order you create, start, complete, or drop.
          </p>

          <p v-if="registerPanelAlert" class="login-form__alert" role="alert">
            <svg class="login-form__alert-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path
                d="M10 2.4 18 16.2H2L10 2.4Z"
                stroke="currentColor"
                stroke-width="1.5"
                stroke-linejoin="round"
              />
              <path
                d="M10 7.4v4.2"
                stroke="currentColor"
                stroke-width="1.7"
                stroke-linecap="round"
              />
              <circle cx="10" cy="14" r="1" fill="currentColor" />
            </svg>
            <span>{{ registerPanelAlert }}</span>
          </p>

          <div class="login-field">
            <label class="login-field__label" for="register-username">Username</label>
            <input
              id="register-username"
              ref="registerUsernameRef"
              v-model="registerForm.username"
              class="login-field__input"
              name="username"
              type="text"
              autocomplete="username"
              autocapitalize="none"
              spellcheck="false"
              maxlength="30"
              placeholder="e.g. Lewandowski"
              required
              :aria-invalid="registerErrors.username ? 'true' : undefined"
              :aria-describedby="
                registerErrors.username
                  ? 'register-username-hint register-username-error'
                  : 'register-username-hint'
              "
              @input="handleRegisterUsernameInput"
            />
            <p id="register-username-hint" class="login-field__hint">
              3–30 characters: letters, numbers, dots, dashes, and underscores.
            </p>
            <p
              v-if="registerErrors.username"
              id="register-username-error"
              class="login-field__error"
            >
              {{ registerErrors.username }}
            </p>
          </div>

          <div class="login-field">
            <label class="login-field__label" for="register-email">Email</label>
            <input
              id="register-email"
              ref="registerEmailRef"
              v-model="registerForm.email"
              class="login-field__input"
              name="email"
              type="email"
              autocomplete="email"
              autocapitalize="none"
              spellcheck="false"
              placeholder="you@example.com"
              required
              :aria-invalid="registerErrors.email ? 'true' : undefined"
              :aria-describedby="registerErrors.email ? 'register-email-error' : undefined"
              @input="handleRegisterEmailInput"
            />
            <p v-if="registerErrors.email" id="register-email-error" class="login-field__error">
              {{ registerErrors.email }}
            </p>
          </div>

          <div class="login-field">
            <label class="login-field__label" for="register-password">Password</label>
            <div class="login-field__control">
              <input
                id="register-password"
                ref="registerPasswordRef"
                v-model="registerForm.password"
                class="login-field__input login-field__input--with-action"
                name="new-password"
                :type="showRegisterPassword ? 'text' : 'password'"
                autocomplete="new-password"
                placeholder="At least 8 characters"
                required
                :aria-invalid="registerErrors.password ? 'true' : undefined"
                :aria-describedby="
                  registerErrors.password
                    ? 'register-password-hint register-password-error'
                    : 'register-password-hint'
                "
                @input="handleRegisterPasswordInput"
              />
              <button
                type="button"
                class="login-field__toggle"
                :aria-label="showRegisterPassword ? 'Hide password' : 'Show password'"
                aria-controls="register-password"
                @click="toggleRegisterPasswordVisibility"
              >
                <svg v-if="showRegisterPassword" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path
                    d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12Z"
                    stroke="currentColor"
                    stroke-width="1.8"
                    stroke-linejoin="round"
                  />
                  <circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="1.8" />
                  <path
                    d="m4 4 16 16"
                    stroke="currentColor"
                    stroke-width="1.8"
                    stroke-linecap="round"
                  />
                </svg>
                <svg v-else viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path
                    d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12Z"
                    stroke="currentColor"
                    stroke-width="1.8"
                    stroke-linejoin="round"
                  />
                  <circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="1.8" />
                </svg>
              </button>
            </div>
            <p id="register-password-hint" class="login-field__hint">8–72 characters.</p>
            <p
              v-if="registerErrors.password"
              id="register-password-error"
              class="login-field__error"
            >
              {{ registerErrors.password }}
            </p>
          </div>

          <button
            type="submit"
            class="login-submit"
            :disabled="isRegistering"
            :aria-busy="isRegistering ? 'true' : undefined"
          >
            <span v-if="isRegistering" class="spinner" aria-hidden="true"></span>
            {{ isRegistering ? 'Creating account…' : 'Create Account' }}
          </button>

          <p class="login-social-divider"><span>or sign up with</span></p>

          <div class="login-social login-social--register">
            <LoginSocialButtons mode="signup" :busy="isRedirecting" @select="handleOAuth" />
          </div>

          <button type="button" class="login-switch" @click="showSignInPanel()">
            Back to sign in
          </button>
        </form>
      </div>

      <div class="login-toggle-wrap">
        <div class="login-toggle">
          <div
            class="login-toggle-panel login-toggle-panel--left"
            :inert="activePanel === 'signin' || undefined"
          >
            <h2 class="login-toggle-panel__title">Welcome back</h2>
            <p class="login-toggle-panel__text">
              Already have your manager credentials? Return to the password sign-in form.
            </p>
            <button type="button" class="login-toggle-button" @click="showSignInPanel()">
              Sign In
            </button>
          </div>
          <div
            class="login-toggle-panel login-toggle-panel--right"
            :inert="activePanel !== 'signin' || undefined"
          >
            <h2 class="login-toggle-panel__title">New manager?</h2>
            <p class="login-toggle-panel__text">
              Create your manager account to access the production order queue.
            </p>
            <div class="login-toggle-actions">
              <button type="button" class="login-toggle-button" @click="showRegisterPanel">
                Create Account
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </main>
</template>

<style scoped>
.login-page {
  position: relative;
  display: grid;
  place-items: center;
  min-height: 100vh;
  min-height: 100dvh;
  padding: clamp(1rem, 4vw, 2.5rem);
  background-color: var(--page-bg);
  background-image: var(--page-bg-image);
  background-size: var(--page-bg-size);
  color: var(--login-ink);
  font-family: var(--font-body);
}

.login-page:focus {
  outline: none;
}

.login-card {
  position: relative;
  z-index: 1;
  width: min(960px, 100%);
  min-height: 660px;
  overflow: hidden;
  border: var(--border-width) solid var(--color-border-strong);
  border-radius: var(--login-radius);
  background: var(--login-surface);
  box-shadow: var(--login-shadow);
}

.login-page :focus-visible {
  outline: 2px solid var(--login-focus);
  outline-offset: 2px;
}

.login-toggle-wrap :focus-visible {
  outline-color: var(--login-on-panel);
}

/* --------------------------------------------------------------------------
 * Sliding panels (animation ported from the LoginPage mockup)
 * ----------------------------------------------------------------------- */
.login-panel {
  position: absolute;
  top: 0;
  left: 0;
  display: flex;
  width: 50%;
  height: 100%;
  transition: all 0.6s ease-in-out;
}

.login-panel--signin {
  z-index: 2;
}

.login-panel--register {
  z-index: 1;
  opacity: 0;
}

.login-card.is-register .login-panel--signin {
  transform: translateX(100%);
}

.login-card.is-register .login-panel--register {
  z-index: 5;
  opacity: 1;
  transform: translateX(100%);
  animation: login-panel-move 0.6s;
}

@keyframes login-panel-move {
  0%,
  49.99% {
    z-index: 1;
    opacity: 0;
  }
  50%,
  100% {
    z-index: 5;
    opacity: 1;
  }
}

.login-form {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  justify-content: center;
  width: 100%;
  height: 100%;
  padding: 2.35rem clamp(1.5rem, 4vw, 3rem);
  background: var(--login-surface);
  text-align: left;
}

.login-form__title {
  color: var(--login-ink);
  font-family: var(--font-display);
  font-size: 32px;
  font-weight: 600;
  letter-spacing: var(--heading-letter-spacing);
  line-height: var(--heading-leading);
  text-transform: var(--heading-transform);
}

.login-form__subtitle {
  max-width: 42ch;
  margin-top: 0.5rem;
  color: var(--login-ink-soft);
  font-size: var(--text-sm);
  line-height: 1.55;
}

.login-form__alert {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
  width: 100%;
  margin-top: 1rem;
  padding: 0.65rem 0.8rem;
  border: var(--border-width) solid var(--login-error-border);
  border-radius: var(--radius-sm);
  background: var(--login-error-soft);
  color: var(--login-error);
  font-size: var(--text-sm);
  font-weight: 500;
  line-height: 1.45;
  text-align: left;
}

.login-form__alert-icon {
  flex: none;
  width: 1.05rem;
  height: 1.05rem;
  margin-top: 0.1rem;
}

/* --------------------------------------------------------------------------
 * Fields
 * ----------------------------------------------------------------------- */
.login-field {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  width: 100%;
  margin-top: 0.9rem;
  text-align: left;
}

.login-field__label {
  color: var(--login-ink);
  font-size: var(--text-sm);
  font-weight: 600;
  letter-spacing: 0;
  text-transform: none;
}

.login-field__control {
  position: relative;
}

.login-field__input {
  width: 100%;
  min-height: 46px;
  padding: 0.625rem 0.75rem;
  border: var(--border-width) solid var(--login-field-border);
  border-radius: var(--radius-sm);
  background: var(--login-field);
  color: var(--login-ink);
  font-family: var(--font-body);
  font-size: var(--text-base);
  transition:
    background-color var(--duration-fast) ease,
    border-color var(--duration-fast) ease,
    box-shadow var(--duration-fast) ease;
}

.login-field__input::placeholder {
  color: var(--color-text-faint);
  opacity: 1;
}

.login-field__input:hover {
  border-color: var(--color-text-muted);
}

.login-field__input:focus {
  background: var(--login-field-focus-bg);
  outline: 2px solid var(--login-focus);
  outline-offset: 2px;
}

.login-field__input[aria-invalid='true'] {
  border-color: var(--login-error);
}

.login-field__input--with-action {
  padding-right: 3rem;
}

.login-field__toggle {
  position: absolute;
  top: 50%;
  right: 2px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--login-ink-soft);
  transform: translateY(-50%);
  transition:
    color var(--duration-fast) ease,
    background-color var(--duration-fast) ease;
}

.login-field__toggle:hover {
  background: var(--login-toggle-hover-bg);
  color: var(--login-ink);
}

.login-field__toggle svg {
  width: 20px;
  height: 20px;
}

.login-field__hint {
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  line-height: 1.4;
}

.login-field__error {
  color: var(--login-error);
  font-size: var(--text-sm);
  font-weight: 500;
  line-height: 1.4;
}

/* --------------------------------------------------------------------------
 * Actions and helper text
 * ----------------------------------------------------------------------- */
.login-submit {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  width: 100%;
  min-height: 46px;
  margin-top: 1.35rem;
  padding: 0.75rem 1.5rem;
  border: var(--border-width) solid var(--color-accent);
  border-radius: var(--radius-sm);
  background: var(--login-submit-bg);
  color: var(--login-submit-ink);
  font-family: var(--font-body);
  font-size: var(--text-sm);
  font-weight: 700;
  letter-spacing: var(--button-tracking);
  text-transform: var(--button-transform);
  transition:
    background-color var(--duration-fast) ease,
    border-color var(--duration-fast) ease,
    transform var(--duration-fast) ease;
}

.login-submit:hover:not(:disabled) {
  border-color: var(--login-submit-hover);
  background: var(--login-submit-hover);
}

.login-submit:active:not(:disabled) {
  transform: translateY(1px);
}

.login-submit:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.login-demo-hint {
  margin-top: 1rem;
  color: var(--login-ink-soft);
  font-size: var(--text-xs);
  line-height: 1.6;
}

.login-demo-hint code {
  padding: 0.1rem 0.35rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-xs);
  background: var(--login-field);
  color: var(--login-ink);
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  font-weight: 600;
}

.login-social {
  width: 100%;
  margin-top: 0.9rem;
}

.login-social-divider {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  width: 100%;
  margin-top: 1rem;
  color: var(--login-ink-soft);
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: var(--tracking-wide);
  text-transform: uppercase;
}

.login-social-divider::before,
.login-social-divider::after {
  content: '';
  flex: 1;
  height: 1px;
  background: var(--login-field-border);
  opacity: 0.35;
}

.login-panel--register .login-form {
  padding-top: 1.9rem;
  padding-bottom: 1.85rem;
}

.login-panel--register .login-field {
  margin-top: 0.7rem;
}

.login-panel--register .login-submit {
  margin-top: 1.05rem;
}

.login-social--register {
  margin-top: 0.7rem;
}

.login-panel--register .login-switch {
  margin-top: 0.45rem;
}

.login-mobile-actions {
  display: none;
  flex-direction: column;
  align-items: center;
  gap: 0.1rem;
  width: 100%;
  margin-top: 0.85rem;
}

.login-switch {
  display: none;
  margin-top: 0.85rem;
  padding: 0.35rem 0.5rem;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--login-ink);
  font-family: var(--font-body);
  font-size: var(--text-sm);
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 3px;
}

.login-mobile-actions .login-switch {
  margin-top: 0;
}

.login-switch:hover {
  color: var(--login-ink-soft);
}

/* --------------------------------------------------------------------------
 * Gradient toggle panel
 * ----------------------------------------------------------------------- */
.login-toggle-wrap {
  position: absolute;
  top: 0;
  left: 50%;
  z-index: 1000;
  width: 50%;
  height: 100%;
  overflow: hidden;
  border-radius: 0;
  transition: all 0.5s ease-in-out;
}

.login-card.is-register .login-toggle-wrap {
  border-radius: 0;
  transform: translateX(-100%);
}

.login-toggle {
  position: relative;
  left: -100%;
  width: 200%;
  height: 100%;
  background-color: var(--login-panel-from);
  background-image:
    radial-gradient(rgba(255, 214, 10, 0.16) 1.5px, transparent 1.6px),
    linear-gradient(to right, var(--login-panel-from), var(--login-panel-to));
  background-size:
    20px 20px,
    100% 100%;
  color: var(--login-on-panel);
  transform: translateX(0);
  transition: all 0.6s ease-in-out;
}

.login-card.is-register .login-toggle {
  transform: translateX(50%);
}

.login-toggle-panel {
  position: absolute;
  top: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 50%;
  height: 100%;
  padding: 0 2.5rem;
  text-align: center;
  transform: translateX(0);
  transition: all 0.6s ease-in-out;
}

.login-toggle-panel--left {
  transform: translateX(-200%);
}

.login-card.is-register .login-toggle-panel--left {
  transform: translateX(0);
}

.login-toggle-panel--right {
  right: 0;
  transform: translateX(0);
}

.login-card.is-register .login-toggle-panel--right {
  transform: translateX(200%);
}

.login-toggle-panel__title {
  color: var(--login-on-panel);
  font-family: var(--font-display);
  font-size: 36px;
  font-weight: 600;
  letter-spacing: var(--heading-letter-spacing);
  line-height: var(--heading-leading);
  text-transform: var(--heading-transform);
}

.login-toggle-panel__text {
  max-width: 28ch;
  margin-top: 1rem;
  color: var(--login-on-panel);
  font-family: var(--font-body);
  font-size: var(--text-md);
  line-height: 1.5;
}

.login-toggle-actions {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.65rem;
  margin-top: 1.5rem;
}

.login-toggle-button {
  min-height: 44px;
  margin-top: 1.5rem;
  padding: 0.85rem 2rem;
  border: var(--border-width) solid var(--login-on-panel);
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--login-on-panel);
  font-family: var(--font-body);
  font-size: var(--text-sm);
  font-weight: 700;
  letter-spacing: var(--button-tracking);
  text-transform: var(--button-transform);
  transition:
    background-color var(--duration-fast) ease,
    color var(--duration-fast) ease,
    transform var(--duration-fast) ease;
}

.login-toggle-actions .login-toggle-button {
  margin-top: 0;
}

.login-toggle-button:hover {
  background: var(--login-on-panel);
  color: var(--login-ink);
}

.login-toggle-button:active {
  transform: translateY(1px);
}

/* --------------------------------------------------------------------------
 * Narrow screens: single-column card, gradient panel becomes switch links
 * ----------------------------------------------------------------------- */
@media (max-width: 860px) {
  .login-page {
    padding: 1rem;
  }

  .login-card {
    width: 100%;
    max-width: 480px;
    min-height: 0;
    margin: 0 auto;
    border-radius: var(--login-radius);
    box-shadow: 5px 5px 0 var(--color-border);
  }

  .login-panel,
  .login-card.is-register .login-panel--signin,
  .login-card.is-register .login-panel--register {
    position: static;
    display: flex;
    width: 100%;
    height: auto;
    opacity: 1;
    z-index: auto;
    transform: none;
    animation: none;
    transition: none;
  }

  .login-panel--register {
    display: none;
  }

  .login-card.is-register .login-panel--signin {
    display: none;
  }

  .login-card.is-register .login-panel--register {
    display: flex;
  }

  .login-form {
    padding: 1.75rem 1.25rem 2rem;
  }

  .login-panel--register .login-form {
    padding-top: 1.5rem;
    padding-bottom: 1.75rem;
  }

  .login-form__title {
    font-size: var(--text-2xl);
  }

  .login-toggle-wrap {
    display: none;
  }

  .login-mobile-actions {
    display: flex;
  }

  .login-switch {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 44px;
  }
}
</style>
