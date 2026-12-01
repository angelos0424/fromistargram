import { PostPlatform } from '@prisma/client';

export const PostPlatformSchema = { type: 'string', enum: Object.values(PostPlatform) } as const;

export const AccountSummarySchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    platform: PostPlatformSchema,
    latestProfilePicUrl: { type: ['string', 'null'] },
    createdAt: { type: 'string', format: 'date-time' },
    updatedAt: { type: 'string', format: 'date-time' },
    lastIndexedAt: { type: ['string', 'null'], format: 'date-time' },
    postCount: { type: 'integer' }
  },
  required: ['id', 'platform', 'createdAt', 'updatedAt', 'postCount'],
  additionalProperties: false
} as const;

export const AccountProfilePictureSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    url: { type: 'string' },
    takenAt: { type: 'string', format: 'date-time' }
  },
  required: ['id', 'url', 'takenAt'],
  additionalProperties: false
} as const;

export const AccountSchema = {
  type: 'object',
  properties: {
    ...AccountSummarySchema.properties,
    username: { type: 'string' },
    displayName: { type: 'string' },
    profilePictures: {
      type: 'array',
      items: AccountProfilePictureSchema
    }
  },
  required: [...AccountSummarySchema.required, 'username', 'displayName', 'profilePictures'],
  additionalProperties: false
} as const;

export const MediaItemSchema = {

  type: 'object',
  properties: {
    id: { type: 'string' },
    orderIndex: { type: 'integer' },
    filename: { type: 'string' },
    mime: { type: 'string' },
    width: { type: ['integer', 'null'] },
    height: { type: ['integer', 'null'] },
    duration: { type: ['integer', 'null'] },
    type: { type: 'string', enum: ['image', 'video'] },
    mediaUrl: { type: 'string' },
    thumbnailUrl: { type: 'string' }
  },
  required: [
    'id',
    'orderIndex',
    'filename',
    'mime',
    'type',
    'mediaUrl',
    'thumbnailUrl'
  ],
  additionalProperties: false
} as const;

export const PostSummarySchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    accountId: { type: 'string' },
    mediaAccountId: { type: 'string' },
    platform: PostPlatformSchema,
    type: { type: 'string' },
    caption: { type: ['string', 'null'] },
    postedAt: { type: 'string', format: 'date-time' },
    hasText: { type: 'boolean' },
    textContent: { type: ['string', 'null'] },
    media: {
      type: 'array',
      items: MediaItemSchema
    },
    tags: {
      type: 'array',
      items: { type: 'string' }
    }
  },
  required: ['id', 'accountId', 'mediaAccountId', 'platform', 'type', 'postedAt', 'hasText', 'media', 'tags'],
  additionalProperties: false
} as const;

export const ListPostsResponseSchema = {
  type: 'object',
  properties: {
    success: { type: 'boolean', const: true },
    data: {
      type: 'array',
      items: PostSummarySchema
    },
    meta: {
      type: 'object',
      properties: {
        total: { type: 'integer', minimum: 0 },
        pageInfo: {
          type: 'object',
          properties: {
            hasNextPage: { type: 'boolean' },
            nextCursor: { type: ['string', 'null'] }
          },
          required: ['hasNextPage', 'nextCursor'],
          additionalProperties: false
        }
      },
      additionalProperties: false
    }
  },
  required: ['success', 'data', 'meta'],
  additionalProperties: false
} as const;
