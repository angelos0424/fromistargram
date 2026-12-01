import { mkdir } from 'fs/promises';
import path from 'path';
import { prisma } from '../db/client.js';
import type { Account as PrismaAccount, PostPlatform } from '@prisma/client';
import { cacheKey, cacheTtlSeconds, clearCache, withCache } from '../utils/cache.js';
import { buildImagorUrl } from '../utils/imagor.js';
import { resolveSourceAccountPath, resolveSourceRoot } from '../utils/sourceRoot.js';

export type AccountSummary = {
  id: string;
  platform: PostPlatform;
  latestProfilePicUrl: string | null;
  createdAt: string;
  updatedAt: string;
  lastIndexedAt: string | null;
  postCount: number;
};

type AccountRow = PrismaAccount & {
  _count: { posts: number };
};

export type Account = AccountSummary & {
  username: string;
  displayName: string;
  profilePictures: {
    id: string;
    url: string;
    takenAt: string;
  }[];
};

export type CreateAccountInput = {
  id: string;
};

const ACCOUNT_ID_PATTERN = /^[A-Za-z0-9._-]+$/;

function normalizeAccountId(id: string): string {
  return id.trim().replace(/^@+/, '');
}

function assertValidAccountId(id: string): void {
  if (!id || id.length > 128) {
    throw new Error('Account id must be between 1 and 128 characters.');
  }

  if (
    !ACCOUNT_ID_PATTERN.test(id) ||
    id.includes('..') ||
    id.includes('/') ||
    id.includes('\\') ||
    path.isAbsolute(id)
  ) {
    throw new Error('Account id can only contain letters, numbers, dots, underscores, and hyphens.');
  }
}

function resolveSafeAccountPath(accountId: string): string {
  const sourceRoot = resolveSourceRoot();
  const accountPath = resolveSourceAccountPath(accountId);
  const isInsideRoot =
    accountPath === sourceRoot || accountPath.startsWith(`${sourceRoot}${path.sep}`);

  if (!isInsideRoot) {
    throw new Error('Account path escapes source root.');
  }

  return accountPath;
}

const accountRelations = {
  profilePics: { orderBy: { takenAt: 'desc' } },
  _count: { select: { posts: true } }
} as const;

function toAccount(row: AccountRow): Account {
  const username = row.platform === 'x' ? row.id.slice('x:'.length) : row.id;
  const profileImage = (filename: string, size: number) => buildImagorUrl(
    `local:///source/${row.id}/${filename}`,
    { resize: { width: size, height: size, type: 'fill' } }
  );

  return {
    id: row.id,
    platform: row.platform,
    username,
    displayName: username,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    lastIndexedAt: row.lastIndexedAt?.toISOString() ?? null,
    postCount: row._count.posts,
    latestProfilePicUrl: row.latestProfilePicUrl
      ? profileImage(row.latestProfilePicUrl, 300) ?? row.latestProfilePicUrl
      : row.latestProfilePicUrl,
    profilePictures: (row.profilePics ?? []).map((pic) => ({
      id: pic.id,
      url: profileImage(pic.filename, 150) ?? '',
      takenAt: pic.takenAt.toISOString()
    }))
  };
}

export async function getAccount(id: string): Promise<Account | null> {
  return withCache(cacheKey(['account-v2', id]), async () => {
    const account = await prisma.account.findUnique({
      where: { id },
      include: accountRelations
    }) as AccountRow | null;
    return account ? toAccount(account) : null;
  }, cacheTtlSeconds());
}

export async function listAccounts(): Promise<Account[]> {
  return withCache(cacheKey(['accounts-v2']), async () => {
    const accounts = await prisma.account.findMany({
      orderBy: { id: 'asc' },
      include: accountRelations
    }) as AccountRow[];
    return accounts.map(toAccount);
  }, cacheTtlSeconds());
}

export async function createAccount(input: CreateAccountInput): Promise<Account> {
  const id = normalizeAccountId(input.id);
  assertValidAccountId(id);

  const existing = await prisma.account.findUnique({ where: { id } });
  if (existing) {
    throw new Error('Account already exists.');
  }

  await mkdir(resolveSafeAccountPath(id), { recursive: true });

  await prisma.account.upsert({
    where: { id },
    create: {
      id,
      lastIndexedAt: null,
      latestProfilePicUrl: null
    },
    update: {}
  });

  await clearCache();

  const account = await getAccount(id);
  if (!account) {
    throw new Error('Failed to load created account.');
  }

  return account;
}

export async function deleteAccount(id: string): Promise<boolean> {
  const account = await prisma.account.findUnique({ where: { id } });
  if (!account) {
    return false;
  }

  await prisma.account.delete({ where: { id } });
  await clearCache();
  return true;
}
