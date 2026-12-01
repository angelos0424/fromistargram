import type { PostPlatform } from '@prisma/client';
import { prisma } from '../db/client.js';
import { parsePostId } from '../indexer/postIdentity.js';
import { buildDateRange } from '../utils/dateRange.js';
import { cacheKey, cacheTtlSeconds, clearCache, withCache } from '../utils/cache.js';
import { buildImagorUrl } from '../utils/imagor.js';
import { buildMediaUrl } from '../utils/media.js';

export type ListPostsInput = {
  accountId?: string;
  platform?: PostPlatform;
  cursor?: string;
  limit?: number;
  postedAtFrom?: string;
  postedAtTo?: string;
  page?: number;
  type?: string;
  sort?: 'newest' | 'oldest';
  search?: string;
};

export type MediaItem = {
  id: string;
  orderIndex: number;
  filename: string;
  mime: string;
  width: number | null;
  height: number | null;
  duration: number | null;
  type: 'image' | 'video';
  mediaUrl: string;
  thumbnailUrl: string;
};

export type PostSummary = {
  id: string;
  accountId: string;
  mediaAccountId: string;
  platform: PostPlatform;
  caption: string | null;
  postedAt: string;
  hasText: boolean;
  textContent: string | null;
  media: MediaItem[];
  tags: string[];
  type: string;
};

export type ListPostsResponse = {
  data: PostSummary[];
  total: number;
  pageInfo: {
    hasNextPage: boolean;
    nextCursor: string | null;
  };
};

const DEFAULT_LIMIT = 20;

type PrismaTagRelation = { tag: { name: string } };

type PrismaPostWithRelations = {
  id: string;
  accountId: string;
  legacyMediaAccountId: string | null;
  platform: PostPlatform;
  caption: string | null;
  postedAt: Date;
  hasText: boolean;
  type: string;
  postText?: { content: string } | null;
  media: PrismaMedia[];
  tags: PrismaTagRelation[];
};

export async function listPosts(input: ListPostsInput): Promise<ListPostsResponse> {
  const limit = input.limit ?? DEFAULT_LIMIT;
  const sortDirection = input.sort === 'oldest' ? 'asc' : 'desc';
  const search = input.search?.trim();
  // Account IDs may contain ':' and valid handles include the word 'all'.
  const cacheId = cacheKey(['posts-v3', JSON.stringify([
    input.platform, input.accountId, input.cursor, input.page, limit,
    input.postedAtFrom, input.postedAtTo, input.type, input.sort ?? 'newest', search ?? ''
  ])]);

  return withCache(cacheId, async () => {
    const where: Parameters<typeof prisma.post.findMany>[0]['where'] = {};

    if (input.accountId) {
      where.accountId = input.accountId;
    }

    if (input.platform) {
      where.platform = input.platform;
    }

    if (input.type) {
      where.type = input.type;
    }

    if (input.postedAtFrom || input.postedAtTo) {
      where.postedAt = buildDateRange(input.postedAtFrom, input.postedAtTo);
    }
    if (search) {
      const contains = { contains: search, mode: 'insensitive' as const };
      where.OR = [
        { caption: contains },
        { accountId: contains },
        { postText: { is: { content: contains } } },
        { tags: { some: { tag: { name: contains } } } }
      ];
    }

    const queryArgs: Parameters<typeof prisma.post.findMany>[0] = {
      where,
      orderBy: [{ postedAt: sortDirection }, { id: sortDirection }],
      include: {
        media: { orderBy: { orderIndex: 'asc' } },
        tags: { select: { tag: true } },
        postText: true
      }
    };

    if (input.cursor) {
      queryArgs.take = limit + 1;
      queryArgs.cursor = { id: input.cursor };
      queryArgs.skip = 1;
    } else {
      queryArgs.take = limit + 1;
      if (input.page && input.page > 1) {
        queryArgs.skip = (input.page - 1) * limit;
      }
    }

    const [posts, total] = await Promise.all([
      prisma.post.findMany(queryArgs),
      prisma.post.count({ where })
    ]);
    const hasNextPage = posts.length > limit;
    const trimmedPosts = hasNextPage ? posts.slice(0, limit) : posts;
    const nextCursor = hasNextPage ? trimmedPosts[trimmedPosts.length - 1]?.id ?? null : null;

    return {
      data: trimmedPosts.map(toPostSummary),
      total,
      pageInfo: {
        hasNextPage,
        nextCursor
      }
    } satisfies ListPostsResponse;
  }, cacheTtlSeconds());
}

export async function getPostById(id: string): Promise<PostSummary | null> {
  const key = cacheKey(['post-v3', id]);
  return withCache(
    key,
    async () => {
      let post = await prisma.post.findUnique({
        where: { id },
        include: {
          media: { orderBy: { orderIndex: 'asc' } },
          tags: { select: { tag: true } },
          postText: true
        }
      }) as PrismaPostWithRelations | null;

      if (!post) {
        const identity = parsePostId(id);
        if (identity) {
          const legacy = await prisma.post.findUnique({
            where: { id: identity.legacyId },
            include: {
              media: { orderBy: { orderIndex: 'asc' } },
              tags: { select: { tag: true } },
              postText: true
            }
          }) as PrismaPostWithRelations | null;
          // A timestamp-only URL belongs to its original account, never another
          // account that happened to post in the same second.
          if (legacy?.accountId === identity.accountId && legacy.platform === 'instagram') post = legacy;
        }
      }
      if (!post) return null;

      return toPostSummary(post);
    },
    cacheTtlSeconds()
  );
}

function toPostSummary(post: PrismaPostWithRelations): PostSummary {
  const mediaAccountId = post.legacyMediaAccountId ?? post.accountId;
  return {
    id: post.id,
    accountId: post.accountId,
    mediaAccountId,
    platform: post.platform,
    caption: post.caption,
    postedAt: post.postedAt.toISOString(),
    hasText: post.hasText,
    textContent: post.postText?.content ?? null,
    media: post.media.map((media) => mapMediaItem(mediaAccountId, media)),
    tags: post.tags.map((relation) => relation.tag.name),
    type: post.type
  };
}

type PrismaMedia = {
  id: string;
  orderIndex: number;
  filename: string;
  mime: string;
  width: number | null;
  height: number | null;
  duration: number | null;
};

function inferMediaType(mime: string): 'image' | 'video' {
  if (mime.startsWith('video/')) {
    return 'video';
  }
  return 'image';
}

function buildThumbnailUrl(accountId: string, filename: string, mime: string): string {
  const source = `local:///source/${accountId}/${filename}`;

  // If it's a video, we might want to let imgproxy attempt to extract a frame
  // or just return the raw video URL if imgproxy isn't configured for video.
  // For now, assuming imgproxy can handle the file or we fallback.

  const signed = buildImagorUrl(source);
  if (signed) {
    return signed;
  }

  // Fallback if imgproxy not configured
  return buildMediaUrl(accountId, filename);
}

function mapMediaItem(accountId: string, media: PrismaMedia): MediaItem {
  const mediaUrl = buildMediaUrl(accountId, media.filename);
  const type = inferMediaType(media.mime);

  // Use the new logic to generate signed imgproxy URL
  const thumbnailUrl = buildThumbnailUrl(accountId, media.filename, media.mime);

  return {
    id: media.id,
    orderIndex: media.orderIndex,
    filename: media.filename,
    mime: media.mime,
    width: media.width,
    height: media.height,
    duration: media.duration,
    type,
    mediaUrl,
    thumbnailUrl
  };
}

export async function invalidatePostCaches(): Promise<void> {
  await clearCache();
}
