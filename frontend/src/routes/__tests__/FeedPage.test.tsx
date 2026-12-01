import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import FeedPage from '../FeedPage';
import { detailPost, listAccount, listPost, listSharedMedia } from '../../lib/api/client';
import type { Post } from '../../lib/api/types';
vi.mock('../../lib/api/client', () => ({ CLIENT_KEY: 'client', listAccount: vi.fn(), listPost: vi.fn(), listSharedMedia: vi.fn(), detailPost: vi.fn(), uploadSharedMedia: vi.fn() }));
const fixture: Post = { id: 'match', accountId: 'account', caption: '다른 페이지의 검색 대상', textContent: null, media: [], tags: [], type: 'Post', hasText: true, postedAt: '2026-10-23T00:00:00Z' };
const renderFeed = (entry = '/') => {
  const router = createMemoryRouter([
    { path: '/', element: <FeedPage /> },
    { path: '/post/:postId', element: <FeedPage /> }
  ], { initialEntries: [entry] });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<HelmetProvider><QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider></HelmetProvider>);
  return router;
};

describe('FeedPage server search and errors', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(listAccount).mockResolvedValue({ success: true, data: [] });
    vi.mocked(listPost).mockImplementation(async (params) => ({ success: true, data: params.search ? [fixture] : [], meta: { total: params.search ? 1 : 24, pageInfo: { hasNextPage: !params.search, nextCursor: null } } }));
    vi.mocked(listSharedMedia).mockResolvedValue({ success: true, data: [], meta: { total: 0, hasMore: false, nextCursor: null } });
  });
  it('searches all pages on the server and resets page/count together', async () => {
    renderFeed();
    await waitFor(() => expect(screen.getByRole('button', { name: '다음' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: '다음' }));
    await waitFor(() => expect(listPost).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 })));
    fireEvent.change(screen.getByRole('searchbox', { name: '본문 내용이나 계정명으로 검색' }), { target: { value: '검색 대상' } });
    await screen.findByText('다른 페이지의 검색 대상');
    expect(listPost).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, search: '검색 대상' }));
    expect(screen.getByRole('status')).toHaveTextContent('페이지 1 / 1 · 총 1개');
    expect(screen.getByRole('button', { name: '다음' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: '공유 미디어' }));
    await waitFor(() => expect(listSharedMedia).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, search: '검색 대상' })));
  });
  it('restores the platform and page from the URL and keeps shared uploads independent', async () => {
    const router = renderFeed('/?type=Post&platform=instagram&page=2');
    const filter = screen.getByRole('combobox', { name: '플랫폼' });
    expect(filter).toHaveValue('instagram');
    expect(listPost).toHaveBeenCalledWith(expect.objectContaining({ platform: 'instagram', type: 'Post', page: 2 }));

    fireEvent.change(filter, { target: { value: 'x' } });
    await waitFor(() => expect(listPost).toHaveBeenLastCalledWith(expect.objectContaining({ platform: 'x', type: 'Post', page: 1 })));
    expect(router.state.location.search).toContain('platform=x');
    expect(router.state.location.search).not.toContain('page=');

    await act(() => router.navigate(-1));
    expect(filter).toHaveValue('instagram');
    expect(router.state.location.search).toContain('page=2');
    await act(() => router.navigate(1));
    expect(filter).toHaveValue('x');
    fireEvent.click(screen.getByRole('button', { name: '공유 미디어' }));
    expect(screen.queryByRole('combobox', { name: '플랫폼' })).not.toBeInTheDocument();
    await waitFor(() => expect(listSharedMedia).toHaveBeenCalled());
    expect(vi.mocked(listSharedMedia).mock.lastCall?.[0]).not.toHaveProperty('platform');
    fireEvent.click(screen.getByRole('button', { name: '게시물' }));
    expect(screen.getByRole('combobox', { name: '플랫폼' })).toHaveValue('x');

    fireEvent.click(screen.getByRole('button', { name: '초기화' }));
    expect(router.state.location.search).toBe('');
    expect(screen.getByRole('combobox', { name: '플랫폼' })).toHaveValue('');
  });

  it.each([
    { platform: undefined, label: 'Instagram', accountLink: 'https://www.instagram.com/sample/' },
    { platform: 'x' as const, label: 'X', accountLink: 'https://x.com/sample' }
  ])('prefixes the card and linked caption with the $label icon', async ({ platform, label, accountLink }) => {
    const post = { ...fixture, platform, caption: null, textContent: '@sample 테스트 본문' };
    vi.mocked(listPost).mockResolvedValue({ success: true, data: [post] });
    vi.mocked(detailPost).mockResolvedValue({ success: true, data: post });
    const search = platform ? '?platform=x' : '';
    const router = renderFeed('/post/match' + search);
    const dialog = await screen.findByRole('dialog', { name: '게시물 상세' });
    const icon = await within(dialog).findByRole('img', { name: label + ' 게시물' });
    expect(icon.parentElement?.firstElementChild).toBe(icon);
    expect(icon.parentElement).toHaveTextContent('@sample 테스트 본문');
    expect(within(dialog).getByRole('link', { name: '@sample' })).toHaveAttribute('href', accountLink);
    fireEvent.click(within(dialog).getByRole('button', { name: '게시물 상세 닫기' }));
    expect(router.state.location.pathname).toBe('/');
    expect(router.state.location.search).toBe(search);
    const card = await screen.findByRole('article');
    expect(within(card).getByRole('img', { name: label + ' 게시물' }).parentElement).toHaveTextContent('@sample 테스트 본문');
  });

  it('shows a retryable shared-media error separately from a successful empty collection', async () => {
    vi.mocked(listSharedMedia).mockRejectedValueOnce(new Error('503'));
    renderFeed();
    fireEvent.click(screen.getByRole('button', { name: '공유 미디어' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('공유 미디어를 불러오는 중 문제가 발생했습니다.');
    expect(screen.queryByText('아직 업로드된 미디어가 없습니다')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(await screen.findByText('아직 업로드된 미디어가 없습니다')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
