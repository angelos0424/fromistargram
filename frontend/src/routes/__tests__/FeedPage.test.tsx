import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import FeedPage from '../FeedPage';
import { detailPost, listAccount, listPost, listSharedMedia } from '../../lib/api/client';
import type { Account, Post } from '../../lib/api/types';
vi.mock('../../lib/api/client', () => ({ CLIENT_KEY: 'client', listAccount: vi.fn(), listPost: vi.fn(), listSharedMedia: vi.fn(), detailPost: vi.fn(), uploadSharedMedia: vi.fn() }));
const fixture: Post = { id: 'match', accountId: 'account', caption: '다른 페이지의 검색 대상', textContent: null, media: [], tags: [], type: 'Post', hasText: true, postedAt: '2026-10-23T00:00:00Z' };
const instagram: Account = { id: 'studio', platform: 'instagram', username: 'studio', displayName: 'Instagram 프로필', latestProfilePicUrl: '/ig.jpg', createdAt: '', updatedAt: '', lastIndexedAt: null, postCount: 1 };
const xAccount: Account = { ...instagram, id: 'x:studio', platform: 'x', displayName: 'X 프로필', latestProfilePicUrl: '/x.jpg' };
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
    const post = { ...fixture, platform, accountId: platform === 'x' ? 'x:account' : 'account', caption: null, textContent: '@sample 테스트 본문' };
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

  it('keeps accounts with identical handles independent when switching platforms or restoring a link', async () => {
    vi.mocked(listAccount).mockResolvedValue({ success: true, data: [instagram, xAccount] });
    const router = renderFeed('/?account=studio&page=2');
    const igChip = await screen.findByRole('button', { name: 'Instagram 프로필, Instagram · @studio' });
    expect(igChip).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'X 프로필, X · @studio' })).toHaveAttribute('aria-pressed', 'false');

    fireEvent.change(screen.getByRole('combobox', { name: '플랫폼' }), { target: { value: 'x' } });
    await waitFor(() => expect(listPost).toHaveBeenLastCalledWith(expect.objectContaining({ platform: 'x', accountId: undefined, page: 1 })));
    expect(screen.queryByRole('button', { name: 'Instagram 프로필, Instagram · @studio' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'X 프로필, X · @studio' }));
    await waitFor(() => expect(listPost).toHaveBeenLastCalledWith(expect.objectContaining({ platform: 'x', accountId: 'x:studio' })));
    expect(new URLSearchParams(router.state.location.search).get('account')).toBe('x:studio');

    await act(() => router.navigate(-1));
    expect(screen.getByRole('button', { name: 'Instagram 프로필, Instagram · @studio' })).toHaveAttribute('aria-pressed', 'true');
    expect(new URLSearchParams(router.state.location.search).get('page')).toBe('2');
    await act(() => router.navigate('/?account=studio&platform=x'));
    await waitFor(() => expect(router.state.location.search).toBe('?platform=x'));
    expect(screen.getByRole('button', { name: 'X 프로필, X · @studio' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('uses the X profile and original storage directory when opening a migrated post', async () => {
    const media = { id: 'photo', filename: 'old.jpg', mime: 'image/jpeg', type: 'image' as const, width: null, height: null, duration: null, orderIndex: 0, mediaUrl: '/api/media/studio/old.jpg', thumbnailUrl: '/api/media/studio/old.jpg' };
    const migratedOwner = { ...xAccount, id: 'x:studio_news', username: 'studio_news' };
    const post: Post = { ...fixture, accountId: migratedOwner.id, platform: 'x', mediaAccountId: 'studio', media: [media] };
    vi.mocked(listAccount).mockResolvedValue({ success: true, data: [instagram, migratedOwner] });
    vi.mocked(detailPost).mockResolvedValue({ success: true, data: post });
    renderFeed('/post/match');
    const dialog = within(await screen.findByRole('dialog', { name: '게시물 상세' }));
    expect(await dialog.findByText('X 프로필')).toBeInTheDocument();
    expect(dialog.getByText('X · @studio_news')).toBeInTheDocument();
    expect(dialog.queryByText('Instagram 프로필')).not.toBeInTheDocument();
    expect(dialog.getByRole('img', { name: '게시물 이미지' }).getAttribute('src')).toMatch(/\/source\/studio\/old\.jpg$/);
    fireEvent.click(dialog.getByRole('button', { name: '미디어 전체화면 열기' }));
    expect(screen.getByRole('img', { name: '전체화면 이미지' }).getAttribute('src')).toMatch(/\/source\/studio\/old\.jpg$/);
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
