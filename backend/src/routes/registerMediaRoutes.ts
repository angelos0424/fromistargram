import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import { sendFileWithRange } from '../utils/range.js';
import { prisma } from '../db/client.js';
import { getSafeMediaType } from '../utils/fileUpload.js';
import { getArchiveMediaMime, openMediaFile, validMediaPath } from '../utils/mediaFile.js';
import { resolveUploadedRoot, resolveSourceRoot } from '../utils/sourceRoot.js';

const paramsSchema = z.object({
  account: z.string().min(1),
  filename: z.string().min(1)
});

async function serveMedia(reply: FastifyReply, root: string, directory: string, filename: string, rangeHeader?: string, uploaded = false) {
  if (!validMediaPath(directory, filename)) return reply.code(400).send({ message: 'Invalid path' });
  const mime = uploaded ? getSafeMediaType(filename)?.mime : getArchiveMediaMime(filename);
  if (!uploaded && !mime) return reply.code(404).send({ message: 'Media not found' });
  const file = await openMediaFile(root, directory, filename);
  if (!file) return reply.code(404).send({ message: 'Media not found' });

  reply.header('X-Content-Type-Options', 'nosniff');
  reply.header('Content-Security-Policy', "default-src 'none'; sandbox");
  if (!mime) reply.header('Content-Disposition', 'attachment');
  return sendFileWithRange(reply, {
    file, rangeHeader, mimeType: mime ?? 'application/octet-stream',
    cacheControl: uploaded ? 'private, no-store' : undefined
  });
}

async function resolveAccountForFilename(filename: string): Promise<{ accountId: string } | { ambiguous: true } | null> {
  const [mediaMatches, profilePicMatches] = await Promise.all([
    (prisma.media as any).findMany({
      where: { filename },
      select: { post: { select: { accountId: true, legacyMediaAccountId: true } } },
      take: 2
    }) as Promise<{ post: { accountId: string; legacyMediaAccountId: string | null } }[]>,
    (prisma.profilePic as any).findMany({
      where: { filename },
      select: { accountId: true },
      take: 2
    }) as Promise<{ accountId: string }[]>
  ]);

  const accountIds = [
    ...mediaMatches.map(({ post }) => post.legacyMediaAccountId ?? post.accountId),
    ...profilePicMatches.map((match) => match.accountId)
  ];

  if (accountIds.length === 0) {
    return null;
  }

  const uniqueAccounts = new Set(accountIds);
  if (uniqueAccounts.size > 1 || accountIds.length > 1) {
    return { ambiguous: true } as const;
  }

  return { accountId: accountIds[0] };
}

export async function registerMediaRoutes(app: FastifyInstance): Promise<void> {
  const dataRoot = resolveSourceRoot();

  app.get(
    '/api/media/:account/*',
    {
      schema: {
        tags: ['Media'],
        summary: 'Stream media file with HTTP range support',
        params: {
          type: 'object',
          properties: {
            account: { type: 'string' },
            '*': { type: 'string' }
          },
          required: ['account', '*'],
          additionalProperties: false
        },
        response: {
          400: {
            type: 'object',
            properties: { message: { type: 'string' } },
            required: ['message'],
            additionalProperties: false
          },
          200: {
            type: 'string',
            format: 'binary'
          },
          404: {
            type: 'object',
            properties: {
              message: { type: 'string' }
            },
            required: ['message'],
            additionalProperties: false
          }
        }
      }
    },
    async (request, reply) => {
      const { account } = paramsSchema.pick({ account: true }).parse(request.params);
      const filename = (request.params as any)['*'];

      return serveMedia(reply, dataRoot, account, filename, request.headers.range);
    }
  );

  app.get(
    '/api/media/by-filename/*',
    {
      schema: {
        tags: ['Media'],
        summary: 'Stream media or profile picture by filename only',
        params: {
          type: 'object',
          properties: {
            '*': { type: 'string' }
          },
          required: ['*'],
          additionalProperties: false
        },
        response: {
          400: {
            type: 'object',
            properties: { message: { type: 'string' } },
            required: ['message'],
            additionalProperties: false
          },
          200: {
            type: 'string',
            format: 'binary'
          },
          404: {
            type: 'object',
            properties: {
              message: { type: 'string' }
            },
            required: ['message'],
            additionalProperties: false
          },
          409: {
            type: 'object',
            properties: {
              message: { type: 'string' }
            },
            required: ['message'],
            additionalProperties: false
          }
        }
      }
    },
    async (request, reply) => {
      const filename = (request.params as any)['*'];

      const resolution = await resolveAccountForFilename(filename);
      if (!resolution) {
        return reply.code(404).send({ message: 'Media not found' });
      }

      if ('ambiguous' in resolution) {
        return reply
          .code(409)
          .send({ message: 'Multiple media records share this filename' });
      }

      return serveMedia(reply, dataRoot, resolution.accountId, filename, request.headers.range);
    }
  );

  // GET /api/media/uploaded/:yyyyMMdd/* - Serve uploaded shared media
  app.get(
    '/api/media/uploaded/:date/*',
    {
      schema: {
        tags: ['Media'],
        summary: 'Stream uploaded shared media file',
        params: {
          type: 'object',
          properties: {
            date: { type: 'string', pattern: '^\\d{8}$' },
            '*': { type: 'string' }
          },
          required: ['date', '*'],
          additionalProperties: false
        },
        response: {
          400: {
            type: 'object',
            properties: { message: { type: 'string' } },
            required: ['message'],
            additionalProperties: false
          },
          200: {
            type: 'string',
            format: 'binary'
          },
          404: {
            type: 'object',
            properties: {
              message: { type: 'string' }
            },
            required: ['message'],
            additionalProperties: false
          }
        }
      }
    },
    async (request, reply) => {
      const date = (request.params as any).date;
      const filename = (request.params as any)['*'];

      return serveMedia(reply, resolveUploadedRoot(), date, filename, request.headers.range, true);
    }
  );
}
