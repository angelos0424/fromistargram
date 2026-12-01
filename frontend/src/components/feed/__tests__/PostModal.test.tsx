import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import PostModal from '../PostModal';
import type { Account, Post } from '../../../lib/api/types';
vi.mock('../../post/PostMediaCarousel', () => ({ default: ({ onMediaClick }: { onMediaClick: () => void }) => <button onClick={onMediaClick}>전체화면 열기</button> }));
const post: Post = { id: 'post', accountId: 'account', caption: '', textContent: null, tags: [], type: 'Post', postedAt: '2026-10-23T00:00:00Z', hasText: false, media: [{ id: 'image', filename: 'image.jpg', mime: 'image/jpeg', type: 'image', width: null, height: null, duration: null, orderIndex: 0, mediaUrl: '/image.jpg', thumbnailUrl: '/thumb.jpg' }] };
const account: Account = { id: 'account', platform: 'instagram', latestProfilePicUrl: '/profile.jpg', postCount: 1, createdAt: '', updatedAt: '', lastIndexedAt: null };

describe('PostModal', () => {
  it('tabs through profile history once and selects pictures with horizontal navigation', async () => {
    const user = userEvent.setup();
    const profilePictures = [1, 3, 2].map((day) => ({
      id: String(day),
      url: `/history-${day}.jpg`,
      takenAt: `2026-10-0${day}T12:00:00Z`
    }));
    render(<PostModal post={post} account={{ ...account, profilePictures }} isOpen isLoading={false} onClose={vi.fn()} />);
    const opener = screen.getByRole('button', { name: '프로필 히스토리 보기' });
    opener.focus();
    await user.keyboard('{Enter}');

    const dialog = within(screen.getByRole('dialog', { name: '프로필 히스토리' }));
    const close = dialog.getByRole('button', { name: '닫기' });
    const list = dialog.getByRole('listbox', { name: '프로필 이미지 타임라인' });
    const [newest, middle, oldest] = within(list).getAllByRole('option');
    expect(list).toHaveAttribute('aria-orientation', 'horizontal');
    expect([newest, middle, oldest].map(option => option.tabIndex)).toEqual([0, -1, -1]);
    expect(close).toHaveFocus();

    await user.tab({ shift: true });
    expect(newest).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(middle).toHaveFocus();
    expect(middle).toHaveAttribute('aria-selected', 'true');
    expect([newest, middle, oldest].map(option => option.tabIndex)).toEqual([-1, 0, -1]);
    expect(dialog.getByRole('img', { name: '선택된 프로필 이미지' })).toHaveAttribute('src', '/history-2.jpg');
    await user.tab();
    expect(close).toHaveFocus();
    await user.tab();
    expect(middle).toHaveFocus();

    await user.keyboard('{End}');
    expect(oldest).toHaveFocus();
    await user.keyboard('{ArrowLeft}');
    expect(middle).toHaveFocus();
    await user.keyboard('{Home}');
    expect(newest).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(opener).toHaveFocus();
  });

  it('keeps the post open when profile history or fullscreen closes with Escape', () => {
    const onClose = vi.fn();
    const { rerender } = render(<PostModal post={post} account={account} isOpen isLoading={false} onClose={onClose} />);
    const profile = screen.getByRole('button', { name: '프로필 히스토리 보기' });
    profile.focus();
    fireEvent.click(profile);
    fireEvent.keyDown(screen.getByRole('dialog', { name: '프로필 히스토리' }), { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
    expect(profile).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: '전체화면 열기' }));
    fireEvent.keyDown(screen.getByRole('dialog', { name: '미디어 전체화면' }), { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: '게시물 상세' })).toBeInTheDocument();
    fireEvent.click(profile);
    rerender(<PostModal post={{ ...post, id: 'next' }} account={account} isOpen isLoading={false} onClose={onClose} />);
    expect(screen.queryByRole('dialog', { name: '프로필 히스토리' })).not.toBeInTheDocument();
  });
});
