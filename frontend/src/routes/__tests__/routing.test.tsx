import type { ReactNode } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../App';
import { detailPost, listAccount, listPost } from '../../lib/api/client';
import type { Post } from '../../lib/api/types';

const auth = vi.hoisted(() => ({ isLoading: false, isAuthenticated: false }));
vi.mock('../../lib/auth/context', () => ({
  AuthProvider: ({ children }: { children: ReactNode }) => children,
  useAuth: () => auth
}));
vi.mock('../../lib/api/client', () => ({
  CLIENT_KEY: 'test', listAccount: vi.fn(), listPost: vi.fn(), detailPost: vi.fn()
}));
vi.mock('../admin/AdminDatabasePage', () => ({ default: () => <p>Database route</p> }));
vi.mock('../admin/AdminUploadsPage', () => ({ default: () => <p>Uploads route</p> }));

const post: Post = {
  id: 'archive-1', accountId: 'account', caption: 'Archive entry', postedAt: '2026-10-23T00:00:00Z',
  hasText: true, textContent: 'Archive entry', media: [], tags: [], type: 'Post'
};

function openRoute(path: string, state: unknown = null) {
  window.history.replaceState({ usr: state }, '', path);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><BrowserRouter><App /></BrowserRouter></QueryClientProvider>);
}

describe('archive browser routes', () => {
  beforeEach(() => {
    auth.isAuthenticated = false;
    vi.mocked(listAccount).mockResolvedValue({ success: true, data: [] });
    vi.mocked(listPost).mockResolvedValue({ success: true, data: [post] });
    vi.mocked(detailPost).mockResolvedValue({ success: true, data: post });
  });

  it('keeps the feed query when opening a post and using browser back and forward', async () => {
    openRoute('/?view=grid');
    fireEvent.click(await screen.findByRole('button', { name: /Archive entry/ }));
    expect(await screen.findByRole('dialog', { name: '게시물 상세' })).toBeInTheDocument();
    expect(window.location.pathname + window.location.search).toBe('/post/archive-1?view=grid');
    window.history.back();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(window.location.pathname + window.location.search).toBe('/?view=grid');
    window.history.forward();
    expect(await screen.findByRole('dialog', { name: '게시물 상세' })).toBeInTheDocument();
    expect(window.location.pathname + window.location.search).toBe('/post/archive-1?view=grid');
  });

  it.each(['/admin', 'https://example.test/'])('ignores the unrelated return destination %s on a post deep link', async (pathname) => {
    openRoute('/post/archive-1?view=grid', { returnTo: { pathname, search: '?view=other' } });
    expect(await screen.findByRole('dialog', { name: '게시물 상세' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '게시물 상세 닫기' }));
    await waitFor(() => expect(window.location.pathname).toBe('/'));
    expect(window.location.search).toBe('?view=grid');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('protects a directly opened nested admin route', async () => {
    openRoute('/admin/db');
    expect(await screen.findByRole('button', { name: 'Authentik으로 로그인' })).toBeInTheDocument();
    expect(screen.queryByText('Database route')).toBeNull();
  });

  it('renders and switches the nested admin outlets for an authenticated session', async () => {
    auth.isAuthenticated = true;
    openRoute('/admin/uploads');
    expect(await screen.findByText('Uploads route')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'DB 내용' }));
    expect(await screen.findByText('Database route')).toBeInTheDocument();
    expect(window.location.pathname).toBe('/admin/db');
    expect(screen.getByRole('link', { name: 'DB 내용' })).toHaveAttribute('aria-current', 'page');
  });
});
