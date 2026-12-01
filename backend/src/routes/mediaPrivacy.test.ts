import Fastify, { type FastifyInstance } from 'fastify';
import { mkdir, mkdtemp, rm, symlink, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerImageProxyRoutes } from './imageProxy.js';
import { registerMediaRoutes } from './registerMediaRoutes.js';

vi.mock('../db/client.js', () => ({
  prisma: {
    media: { findMany: async ({ where }: { where: { filename: string } }) => [{
      post: where.filename === 'legacy.jpg'
        ? { accountId: 'x:studio', legacyMediaAccountId: 'account' }
        : { accountId: 'account', legacyMediaAccountId: null }
    }] },
    profilePic: { findMany: async () => [] }
  }
}));

describe('public media privacy', () => {
  let root: string;
  let app: FastifyInstance;
  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'media-privacy-'));
    vi.stubEnv('DATA_ROOT', root);
    vi.stubEnv('CRAWL_OUTPUT_DIR', path.join(root, 'source'));
    vi.stubEnv('IMAGOR_URL', 'https://thumb.example/thumb');
    for (const dir of ['source/account/nested', 'source/other', 'uploaded/20261202', 'outside']) {
      await mkdir(path.join(root, dir), { recursive: true });
    }
    await writeFile(path.join(root, 'source/account/nested/photo.jpg'), 'photo');
    await writeFile(path.join(root, 'source/account/info.json'), '{}');
    await writeFile(path.join(root, 'outside/other.jpg'), 'private');
    await symlink(path.join(root, 'outside/other.jpg'), path.join(root, 'source/account/alias.jpg'));
    await symlink(path.join(root, 'outside'), path.join(root, 'source/account/alias'));
    await symlink(path.join(root, 'source/account'), path.join(root, 'source/aliased-account'));
    app = Fastify();
    await registerMediaRoutes(app);
    await registerImageProxyRoutes(app);
  });
  afterEach(async () => {
    await app.close();
    vi.unstubAllEnvs();
    await rm(root, { recursive: true, force: true });
  });

  it('serves regular nested archive media through either original route', async () => {
    for (const prefix of ['account', 'by-filename']) {
      const res = await app.inject(`/api/media/${prefix}/nested/photo.jpg`);
      expect(res.statusCode).toBe(200);
      expect(res.headers['content-type']).toBe('image/jpeg');
      expect(res.body).toBe('photo');
    }
  });

  it('keeps migrated X files readable and resolves new X originals and thumbnails in their own directory', async () => {
    await writeFile(path.join(root, 'source/account/legacy.jpg'), 'legacy');
    await mkdir(path.join(root, 'source/x:studio'));
    await writeFile(path.join(root, 'source/x:studio/photo.jpg'), 'x photo');
    const legacy = await app.inject('/api/media/by-filename/legacy.jpg');
    expect(legacy.statusCode).toBe(200);
    expect(legacy.body).toBe('legacy');
    const original = await app.inject('/api/media/x%3Astudio/photo.jpg');
    expect(original.statusCode).toBe(200);
    expect(original.body).toBe('x photo');
    const thumbnail = await app.inject('/api/image-proxy/source/x%3Astudio/photo.jpg');
    expect(thumbnail.statusCode).toBe(302);
    const uri = new URL(String(thumbnail.headers.location)).pathname;
    expect((await app.inject({ url: '/internal/thumbnail-access', headers: { 'x-thumbnail-uri': uri } })).statusCode).toBe(204);
  });

  it('blocks sidecars, symlinked files, directories and accounts on original and thumbnail paths', async () => {
    for (const name of ['info.json', 'alias.jpg', 'alias/other.jpg']) {
      for (const prefix of ['account', 'by-filename']) {
        expect((await app.inject(`/api/media/${prefix}/${name}`)).statusCode).toBe(404);
      }
      expect((await app.inject(`/api/image-proxy/source/account/${name}`)).statusCode).toBe(404);
    }
    expect((await app.inject('/api/media/aliased-account/nested/photo.jpg')).statusCode).toBe(404);
  });

  it.each(['jpg', 'mp4'])('rechecks the original before serving an existing %s thumbnail URL', async (ext) => {
    const media = `uploaded/20261202/example.${ext}`;
    await writeFile(path.join(root, media), 'fixture');
    const signerUrl = '/api/image-proxy/fit-in/640x640/filters:format(webp):quality(80)/' + media;
    const redirect = await app.inject(signerUrl);
    expect(redirect.statusCode).toBe(302);
    const uri = new URL(String(redirect.headers.location)).pathname;
    const access = () => app.inject({ url: '/internal/thumbnail-access', headers: { 'x-thumbnail-uri': uri } });
    expect((await access()).headers['x-thumbnail-cache-control']).toBe('private, no-store');
    expect((await access()).statusCode).toBe(204);
    await unlink(path.join(root, media));
    expect((await access()).statusCode).toBe(403);
    expect((await app.inject(signerUrl)).statusCode).toBe(404);
  });
});
