import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AUTH_STORAGE_KEY, AuthProvider, useAuth } from './context';

function Status() {
  const auth = useAuth();
  return <span>{auth.isLoading ? 'loading' : auth.isAuthenticated ? 'authenticated' : 'anonymous'}</span>;
}

function idToken(nonce?: string) {
  return `header.${btoa(JSON.stringify({ sub: 'user', exp: Date.now() / 1000 + 3600, nonce }))}.sig`;
}

beforeEach(() => {
  for (const name of ['ISSUER_URL', 'CLIENT_ID', 'REDIRECT_URI', 'SCOPE']) {
    vi.stubEnv(`VITE_AUTHENTIK_${name}`, 'test');
  }
});
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  window.history.replaceState({}, '', '/');
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it.each([
  ['no returned state', 'state', '', 'nonce', 'nonce', 0, false],
  ['no stored state', '', 'state', 'nonce', 'nonce', 0, false],
  ['wrong state', 'state', 'other', 'nonce', 'nonce', 0, false],
  ['no stored nonce', 'state', 'state', '', 'nonce', 0, false],
  ['no token nonce', 'state', 'state', 'nonce', '', 1, false],
  ['wrong nonce', 'state', 'state', 'nonce', 'other', 1, false],
  ['matching callback', 'state', 'state', 'nonce', 'nonce', 1, true]
] as const)('%s', async (_, storedState, returnedState, storedNonce, tokenNonce, calls, success) => {
  if (storedState) sessionStorage.setItem('fromistargram.auth.state', storedState);
  if (storedNonce) sessionStorage.setItem('fromistargram.auth.nonce', storedNonce);
  sessionStorage.setItem('fromistargram.auth.code_verifier', 'verifier');
  window.history.replaceState({}, '', `/?code=test${returnedState ? `&state=${returnedState}` : ''}`);
  const fetchToken = vi.fn().mockResolvedValue({ ok: true, json: async () => ({
    access_token: 'access', expires_in: 3600, id_token: idToken(tokenNonce || undefined)
  }) });
  vi.stubGlobal('fetch', fetchToken);
  render(<AuthProvider><Status /></AuthProvider>);
  await screen.findByText(success ? 'authenticated' : 'anonymous');
  expect(fetchToken).toHaveBeenCalledTimes(calls);
  expect(Boolean(sessionStorage.getItem(AUTH_STORAGE_KEY))).toBe(success);
  expect(sessionStorage.getItem('fromistargram.auth.code_verifier')).toBeNull();
  expect(window.location.search).toBe('');
});

it('restores an expired session through refresh without pending login parameters', async () => {
  sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify({ accessToken: 'old', expiresAt: 1,
    idToken: idToken(), refreshToken: 'refresh' }));
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({
    access_token: 'renewed', expires_in: 3600
  }) }));
  render(<AuthProvider><Status /></AuthProvider>);
  await screen.findByText('authenticated');
  expect(JSON.parse(sessionStorage.getItem(AUTH_STORAGE_KEY)!).accessToken).toBe('renewed');
});
