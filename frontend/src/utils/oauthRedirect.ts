export interface OAuthRedirect {
  token: string | null;
  error: string | null;
}

/** Reads the OAuth result the API appends to the frontend URL (token in the fragment, error in the query). */
export function parseOAuthRedirect(url: URL): OAuthRedirect {
  const hash = url.hash.startsWith('#') ? url.hash.slice(1) : url.hash;
  const hashParams = new URLSearchParams(hash);
  const token = hashParams.get('oauth_token');
  const error = url.searchParams.get('oauth_error');
  return {
    token: token && token.length > 0 ? token : null,
    error: error && error.length > 0 ? error : null,
  };
}

const OAUTH_ERROR_MESSAGES: Record<string, string> = {
  access_denied: 'Sign-in was cancelled.',
  state_mismatch: 'Your sign-in session expired. Please try again.',
  missing_code: 'The provider did not return an authorization code. Please try again.',
  token_exchange_failed: 'We could not complete sign-in with the provider. Please try again.',
  profile_failed: 'We could not read your profile from the provider. Please try again.',
  provider_unreachable: 'The sign-in provider could not be reached. Please try again.',
  invalid_provider_response:
    'The sign-in provider returned an unexpected response. Please try again.',
  oauth_denied: 'The sign-in provider did not grant access. Please try again.',
  not_configured:
    'Social sign-in is not available right now. Use your username and password instead.',
};

export function oauthErrorMessage(code: string | null): string | null {
  if (!code) return null;
  if (code.endsWith('_unavailable')) {
    const provider = code.startsWith('google')
      ? 'Google'
      : code.startsWith('github')
        ? 'GitHub'
        : 'That provider';
    return `${provider} sign-in is not available right now. Use your username and password instead.`;
  }
  return OAUTH_ERROR_MESSAGES[code] ?? 'Sign-in could not be completed. Please try again.';
}
