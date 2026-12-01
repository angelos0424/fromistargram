import { beforeEach, describe, expect, it, vi } from 'vitest';

const prismaMock = {
  $transaction: vi.fn(),
  account: {
    findUnique: vi.fn(),
    upsert: vi.fn()
  },
  post: {
    findMany: vi.fn(),
    deleteMany: vi.fn()
  },
  media: {
    deleteMany: vi.fn()
  },
  postText: {
    deleteMany: vi.fn()
  },
  postTag: {
    deleteMany: vi.fn()
  },
  profilePic: {
    findMany: vi.fn(),
    deleteMany: vi.fn(),
    create: vi.fn(),
    update: vi.fn()
  },
  highlight: {
    findMany: vi.fn(),
    deleteMany: vi.fn()
  }
};

const clearCacheMock = vi.fn();

vi.mock('../db/client.js', () => ({
  prisma: prismaMock
}));

vi.mock('../utils/cache.js', () => ({
  clearCache: clearCacheMock
}));

describe('syncSnapshotToDatabase', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    prismaMock.account.findUnique.mockResolvedValue({ id: 'account_1' });
    prismaMock.account.upsert.mockResolvedValue({});
    prismaMock.post.findMany.mockResolvedValue([]);
    prismaMock.post.deleteMany.mockResolvedValue({ count: 0 });
    prismaMock.media.deleteMany.mockResolvedValue({ count: 0 });
    prismaMock.postText.deleteMany.mockResolvedValue({ count: 0 });
    prismaMock.postTag.deleteMany.mockResolvedValue({ count: 0 });
    prismaMock.profilePic.findMany.mockResolvedValue([]);
    prismaMock.profilePic.deleteMany.mockResolvedValue({ count: 0 });
    prismaMock.profilePic.create.mockResolvedValue({});
    prismaMock.profilePic.update.mockResolvedValue({});
    prismaMock.highlight.findMany.mockResolvedValue([]);
    prismaMock.highlight.deleteMany.mockResolvedValue({ count: 0 });
    prismaMock.$transaction.mockImplementation(async (operations: unknown[]) => await Promise.all(operations));
    clearCacheMock.mockResolvedValue(undefined);
  });

  it('deduplicates profile picture ids before creating rows', async () => {
    const { syncSnapshotToDatabase } = await import('./indexer.js');
    const takenAt = new Date('2026-04-29T00:00:00.000Z');

    const result = await syncSnapshotToDatabase({
      accounts: [
        {
          id: 'account_1',
          profilePictures: [
            {
              id: 'profile_1',
              accountId: 'account_1',
              takenAt,
              filename: 'old.jpg'
            },
            {
              id: 'profile_1',
              accountId: 'account_1',
              takenAt,
              filename: 'new.jpg'
            }
          ],
          posts: [],
          highlights: []
        }
      ]
    });

    expect(prismaMock.profilePic.create).toHaveBeenCalledTimes(1);
    expect(prismaMock.profilePic.create).toHaveBeenCalledWith({
      data: {
        id: 'profile_1',
        accountId: 'account_1',
        takenAt,
        filename: 'new.jpg'
      }
    });
    expect(result.profilePicsSynced).toBe(1);
  });

  it('deletes post children before deleting posts removed from the snapshot', async () => {
    const { syncSnapshotToDatabase } = await import('./indexer.js');
    prismaMock.post.findMany.mockResolvedValue([
      {
        id: 'removed_post',
        postedAt: new Date('2026-05-01T00:00:00.000Z'),
        caption: null,
        hasText: false,
        type: 'Story',
        media: [],
        postText: null,
        tags: []
      }
    ]);

    await syncSnapshotToDatabase({
      accounts: [
        {
          id: 'account_1',
          profilePictures: [],
          posts: [],
          highlights: []
        }
      ]
    });

    const scope = { accountId: 'account_1', platform: 'instagram' };
    expect(prismaMock.post.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: scope }));
    const childDeleteFilter = { where: { postId: { in: ['removed_post'] }, post: scope } };
    expect(prismaMock.media.deleteMany).toHaveBeenCalledWith(childDeleteFilter);
    expect(prismaMock.postText.deleteMany).toHaveBeenCalledWith(childDeleteFilter);
    expect(prismaMock.postTag.deleteMany).toHaveBeenCalledWith(childDeleteFilter);
    expect(prismaMock.post.deleteMany).toHaveBeenCalledWith({ where: { ...scope, id: { in: ['removed_post'] } } });
    expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);
    expect(prismaMock.$transaction).toHaveBeenCalledWith([
      prismaMock.media.deleteMany.mock.results[0].value,
      prismaMock.postText.deleteMany.mock.results[0].value,
      prismaMock.postTag.deleteMany.mock.results[0].value,
      prismaMock.post.deleteMany.mock.results[0].value
    ]);

    const mediaDeleteOrder = prismaMock.media.deleteMany.mock.invocationCallOrder[0];
    const postTextDeleteOrder = prismaMock.postText.deleteMany.mock.invocationCallOrder[0];
    const postTagDeleteOrder = prismaMock.postTag.deleteMany.mock.invocationCallOrder[0];
    const postDeleteOrder = prismaMock.post.deleteMany.mock.invocationCallOrder[0];
    expect(mediaDeleteOrder).toBeLessThan(postDeleteOrder);
    expect(postTextDeleteOrder).toBeLessThan(postDeleteOrder);
    expect(postTagDeleteOrder).toBeLessThan(postDeleteOrder);
  });
});
