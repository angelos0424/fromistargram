import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { MultipartFile } from '@fastify/multipart';
import { constants, createReadStream } from 'node:fs';
import { tmpdir } from 'node:os';
import { copyFile, mkdtemp, mkdir, readFile, readdir, realpath, rm, stat, writeFile } from 'fs/promises';
import path from 'path';
import { createHash, randomUUID } from 'node:crypto';
import { prisma } from '../db/client.js';
import { buildPostId, buildStoryGroupId } from '../indexer/postIdentity.js';
import {
  createSharedMedia
} from '../services/sharedMediaService.js';
import { scheduleIndexerRun, triggerIndexerRun } from '../services/indexerService.js';
import {
  generateUniqueFilename,
  getSourcePath,
  getUploadPath,
  validateFileType
} from '../utils/fileUpload.js';
import { formatDateToYYYYMMDD } from '../utils/dateFormat.js';
import { sendError, sendSuccess } from '../utils/response.js';
import { resolveSourceRoot } from '../utils/sourceRoot.js';
import { acquireUploadSlot, getUploadLimits, streamUploadFile, UploadError } from '../utils/stagedUpload.js';

type MobileIngestContentType = 'POST' | 'STORY' | 'REEL' | 'HIGHLIGHT';
type SourceUploadType = 'Post' | 'Story';
type StorageTarget = 'SOURCE' | 'SHARED' | 'HIGHLIGHT';

type BufferedUploadFile = {
  file: MultipartFile;
  buffer: Buffer;
};

type StagedMobileFile = { filepath: string; filename: string; mimetype: string; size: number };
type SourceData = Buffer | string | StagedMobileFile;

type ParsedPostedAt = {
  date: Date;
  timestampBase: string;
};

const PROFILE_PHOTO_MAX_BYTES = 30 * 1024 * 1024;
const PROFILE_PHOTO_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp']);
const profilePhotoWriteQueues = new Map<string, Promise<void>>();

async function withProfilePhotoWriteLock<T>(
  logicalKey: string,
  operation: () => Promise<T>
): Promise<T> {
  const previous = profilePhotoWriteQueues.get(logicalKey) ?? Promise.resolve();
  const result = previous.catch(() => undefined).then(operation);
  const settled = result.then(
    () => undefined,
    () => undefined
  );
  profilePhotoWriteQueues.set(logicalKey, settled);

  try {
    return await result;
  } finally {
    if (profilePhotoWriteQueues.get(logicalKey) === settled) {
      profilePhotoWriteQueues.delete(logicalKey);
    }
  }
}

class IngestClientError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(message: string, statusCode = 400, code = 'BAD_REQUEST') {
    super(message);
    this.name = 'IngestClientError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

function getApiBaseUrl(request: { headers: Record<string, string | string[] | undefined>; protocol?: string }): string {
  const publicApiUrl = process.env.PUBLIC_API_BASE_URL;
  if (publicApiUrl) {
    return publicApiUrl;
  }

  const forwardedProto = request.headers['x-forwarded-proto'];
  const forwardedHost = request.headers['x-forwarded-host'];
  const protocol = Array.isArray(forwardedProto)
    ? forwardedProto[0]
    : forwardedProto ?? request.protocol ?? 'http';
  const host = Array.isArray(forwardedHost)
    ? forwardedHost[0]
    : forwardedHost ?? request.headers.host;
  return host ? `${protocol}://${host}` : '';
}

function getWebBaseUrl(apiBaseUrl: string): string {
  return apiBaseUrl.replace(/\/api\/?$/, '');
}

function buildUploadedMediaUrl(apiBaseUrl: string, yyyyMMdd: string, filename: string): string {
  return `${apiBaseUrl}/api/media/uploaded/${yyyyMMdd}/${filename}`;
}

function buildUploadedThumbnailUrl(apiBaseUrl: string, yyyyMMdd: string, filename: string): string {
  return `${apiBaseUrl}/api/image-proxy/fit-in/640x640/filters:format(webp):quality(80)/uploaded/${yyyyMMdd}/${filename}`;
}

function normalizeAccountName(value?: string): string | null {
  const handle = (value ?? '').trim().replace(/^@/, '');
  if (handle.startsWith('x:')) {
    throw new IngestClientError('Mobile ingest only accepts Instagram account handles.');
  }
  const normalized = handle.replace(/[^a-zA-Z0-9._-]+/g, '_');

  return normalized || null;
}

async function findIngestAccount(accountName: string) {
  const exact = await prisma.account.findUnique({ where: { id: accountName }, select: { id: true } });
  if (exact || accountName === accountName.toLowerCase()) return exact;
  // Preserve existing mixed-case IDs. Lowercase lookup remains a compatibility
  // fallback for clients that send display capitalization for lowercase handles.
  return prisma.account.findUnique({ where: { id: accountName.toLowerCase() }, select: { id: true } });
}

function normalizeHighlightTitle(value?: string): string | null {
  const normalized = (value ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^\.+$/g, '')
    .replace(/^_+|_+$/g, '');

  return normalized || null;
}

function parseContentType(value?: string): MobileIngestContentType {
  if (value === 'STORY' || value === 'REEL' || value === 'POST' || value === 'HIGHLIGHT') {
    return value;
  }

  return 'POST';
}

function toSourceUploadType(contentType: MobileIngestContentType): SourceUploadType {
  return contentType === 'STORY' ? 'Story' : 'Post';
}

function buildTimestampBase(date: Date): string {
  const yyyy = date.getUTCFullYear();
  const MM = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(date.getUTCDate()).padStart(2, '0');
  const HH = String(date.getUTCHours()).padStart(2, '0');
  const mm = String(date.getUTCMinutes()).padStart(2, '0');
  const ss = String(date.getUTCSeconds()).padStart(2, '0');

  return `${yyyy}-${MM}-${dd}_${HH}-${mm}-${ss}`;
}

function parsePostedAt(value?: string): ParsedPostedAt | null {
  if (!value) {
    return null;
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return {
    date,
    timestampBase: buildTimestampBase(date)
  };
}

const ISO_DATETIME_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(Z|[+-](\d{2}):(\d{2}))$/;

function parseCapturedAt(value?: string): ParsedPostedAt | null {
  const match = value?.match(ISO_DATETIME_PATTERN);
  if (!value || !match) {
    return null;
  }

  if (!buildUtcDate(match[1], match[2], match[3], match[4], match[5], match[6])) {
    return null;
  }

  if (match[7] !== 'Z') {
    const offsetHours = Number(match[8]);
    const offsetMinutes = Number(match[9]);
    if (offsetHours > 14 || offsetMinutes > 59 || (offsetHours === 14 && offsetMinutes !== 0)) {
      return null;
    }
  }

  return parsePostedAt(value);
}

function buildUtcDate(
  year: string,
  month: string,
  day: string,
  hour: string,
  minute: string,
  second: string
): Date | null {
  const yyyy = Number(year);
  const MM = Number(month);
  const dd = Number(day);
  const HH = Number(hour);
  const mm = Number(minute);
  const ss = Number(second);
  const date = new Date(Date.UTC(yyyy, MM - 1, dd, HH, mm, ss));

  if (
    date.getUTCFullYear() !== yyyy ||
    date.getUTCMonth() !== MM - 1 ||
    date.getUTCDate() !== dd ||
    date.getUTCHours() !== HH ||
    date.getUTCMinutes() !== mm ||
    date.getUTCSeconds() !== ss
  ) {
    return null;
  }

  return date;
}

function parsePostedAtFromFilename(filename?: string): ParsedPostedAt | null {
  const basename = path.basename(filename ?? '');

  const dashed = basename.match(/(\d{4})-(\d{2})-(\d{2})_(\d{2})-(\d{2})-(\d{2})(?:_UTC)?/i);
  if (dashed) {
    const date = buildUtcDate(dashed[1], dashed[2], dashed[3], dashed[4], dashed[5], dashed[6]);
    return date ? { date, timestampBase: buildTimestampBase(date) } : null;
  }

  const compact = basename.match(/(?:^|[_-])(\d{4})(\d{2})(\d{2})[_-]?(\d{2})(\d{2})(\d{2})(?:[_-]|\.|$)/);
  if (compact) {
    const date = buildUtcDate(compact[1], compact[2], compact[3], compact[4], compact[5], compact[6]);
    return date ? { date, timestampBase: buildTimestampBase(date) } : null;
  }

  return null;
}

function generateSharedFilename(originalFilename: string, postedAt: ParsedPostedAt, index: number, totalFiles: number): string {
  const ext = path.extname(originalFilename);
  const unique = randomUUID().slice(0, 8);
  const fileSuffix = totalFiles === 1
    ? `_UTC_${unique}${ext}`
    : `_UTC_${index + 1}_${unique}${ext}`;

  return `${postedAt.timestampBase}${fileSuffix}`;
}

async function fileDigest(filepath: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(filepath)) hash.update(chunk);
  return hash.digest('hex');
}

async function isExistingFileIdentical(filepath: string, data: SourceData): Promise<boolean> {
  const existingStats = await stat(filepath);
  if (typeof data !== 'string' && !Buffer.isBuffer(data)) {
    if (existingStats.size !== data.size) return false;
    return (await fileDigest(filepath)) === (await fileDigest(data.filepath));
  }
  const buffer = Buffer.isBuffer(data) ? data : Buffer.from(data);
  if (existingStats.size !== buffer.length) return false;
  const existing = await readFile(filepath);
  return existing.equals(buffer);
}

async function ensureSourceFileCanBeWritten(filepath: string, data: SourceData): Promise<void> {
  try {
    const isIdentical = await isExistingFileIdentical(filepath, data);
    if (isIdentical) {
      return;
    }
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'ENOENT'
    ) {
      return;
    }

    throw error;
  }

  throw new IngestClientError(
    `Source file already exists with different content: ${path.basename(filepath)}`,
    409,
    'CONFLICT'
  );
}

export async function writeSourceFileAllowingIdenticalOverwrite(
  filepath: string,
  data: SourceData
): Promise<void> {
  try {
    if (typeof data !== 'string' && !Buffer.isBuffer(data)) {
      await copyFile(data.filepath, filepath, constants.COPYFILE_EXCL);
    } else {
      await writeFile(filepath, data, { flag: 'wx' });
    }
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'EEXIST'
    ) {
      await ensureSourceFileCanBeWritten(filepath, data);
      return;
    }

    throw error;
  }
}

function getMobileIngestToken(request: FastifyRequest): string | null {
  const headerToken = request.headers['x-mobile-ingest-token'];
  if (typeof headerToken === 'string' && headerToken.trim()) {
    return headerToken.trim();
  }

  const authorization = request.headers.authorization;
  const [scheme, token] = authorization?.split(' ') ?? [];
  if (scheme?.toLowerCase() === 'bearer' && token) {
    return token.trim();
  }

  return null;
}

function requireMobileIngestAuth(request: FastifyRequest, reply: FastifyReply): boolean {
  const expectedToken = process.env.MOBILE_INGEST_TOKEN;
  if (!expectedToken) {
    sendError(
      reply,
      'Mobile ingest token is not configured',
      503,
      'MOBILE_INGEST_TOKEN_NOT_CONFIGURED'
    );
    return false;
  }

  if (getMobileIngestToken(request) === expectedToken) {
    return true;
  }

  sendError(reply, 'Mobile ingest token is required', 401, 'UNAUTHORIZED');
  return false;
}

async function readMobileIngestForm(request: FastifyRequest, directory: string): Promise<{
  files: StagedMobileFile[];
  accountName: string | null;
  uploadedAt?: string;
  contentType: MobileIngestContentType;
  caption?: string;
  highlightTitle: string | null;
}> {
  const files: StagedMobileFile[] = [];
  let accountName: string | null = null;
  let uploadedAt: string | undefined;
  let contentType: MobileIngestContentType = 'POST';
  let caption: string | undefined;
  let highlightTitle: string | null = null;

  const limits = getUploadLimits('mobile-ingest');
  let totalBytes = 0;
  for await (const part of request.parts({ limits: {
    files: limits.files, fields: 8, parts: limits.files + 8,
    fieldSize: 65536, fileSize: limits.totalBytes + 1
  } })) {
    if (part.type === 'file') {
      if (part.fieldname !== 'files') {
        throw new IngestClientError('Unexpected file field name');
      }

      const type = validateFileType(part.mimetype, 0);
      if (!type.valid) throw new IngestClientError(type.error || 'Invalid file');
      const filepath = path.join(directory, String(files.length));
      let size = 0;
      await streamUploadFile(part, filepath, (chunk) => {
        totalBytes += chunk.length;
        size += chunk.length;
        if (totalBytes > limits.totalBytes || !validateFileType(part.mimetype, size).valid) {
          throw new UploadError('Upload exceeds the size limit', 413, 'PAYLOAD_TOO_LARGE');
        }
      });
      files.push({ filepath, filename: part.filename, mimetype: part.mimetype, size });
      continue;
    }

    if (part.valueTruncated) throw new UploadError('Form field is too large', 413, 'PAYLOAD_TOO_LARGE');
    const value = (part as { value?: string }).value ?? '';
    switch (part.fieldname) {
      case 'accountName':
        accountName = normalizeAccountName(value);
        break;
      case 'uploadedAt':
        uploadedAt = value;
        break;
      case 'contentType':
        contentType = parseContentType(value);
        break;
      case 'caption':
        caption = value;
        break;
      case 'highlightTitle':
        highlightTitle = normalizeHighlightTitle(value);
        break;
      default:
        break;
    }
  }

  return { files, accountName, uploadedAt, contentType, caption, highlightTitle };
}

async function readProfilePhotoIngestForm(request: FastifyRequest): Promise<{
  files: BufferedUploadFile[];
  accountName: string | null;
  capturedAt?: string;
}> {
  const files: BufferedUploadFile[] = [];
  let accountName: string | null = null;
  let capturedAt: string | undefined;

  try {
    for await (const part of request.parts({
      limits: {
        files: 1,
        fileSize: PROFILE_PHOTO_MAX_BYTES,
        fields: 2,
        parts: 3
      }
    })) {
      if (part.type === 'file') {
        if (part.fieldname !== 'file' && part.fieldname !== 'files') {
          throw new IngestClientError('Unexpected file field name');
        }

        files.push({
          file: part as MultipartFile,
          buffer: await part.toBuffer()
        });
        continue;
      }

      const value = (part as { value?: string }).value ?? '';
      if (part.fieldname === 'accountName') {
        accountName = normalizeAccountName(value);
      } else if (part.fieldname === 'capturedAt') {
        capturedAt = value;
      }
    }
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String(error.code)
        : '';
    if (
      code === 'FST_REQ_FILE_TOO_LARGE' ||
      code === 'FST_FILES_LIMIT' ||
      code === 'FST_FIELDS_LIMIT' ||
      code === 'FST_PARTS_LIMIT'
    ) {
      throw new IngestClientError(
        'Exactly one profile image up to 30MB is required',
        413,
        'PAYLOAD_TOO_LARGE'
      );
    }
    throw error;
  }

  return { files, accountName, capturedAt };
}

function detectProfilePhotoType(buffer: Buffer): {
  extension: '.jpg' | '.png' | '.gif' | '.webp';
  mimeType: string;
} {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { extension: '.jpg', mimeType: 'image/jpeg' };
  }
  if (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return { extension: '.png', mimeType: 'image/png' };
  }
  if (
    buffer.length >= 6 &&
    (buffer.subarray(0, 6).toString('ascii') === 'GIF87a' ||
      buffer.subarray(0, 6).toString('ascii') === 'GIF89a')
  ) {
    return { extension: '.gif', mimeType: 'image/gif' };
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { extension: '.webp', mimeType: 'image/webp' };
  }

  throw new IngestClientError('Profile photo bytes are not a supported image');
}

function resolveProfilePhotoType(file: BufferedUploadFile): {
  extension: '.jpg' | '.png' | '.gif' | '.webp';
  mimeType: string;
} {
  const detected = detectProfilePhotoType(file.buffer);
  const declaredMime = file.file.mimetype === 'image/jpg' ? 'image/jpeg' : file.file.mimetype;
  if (declaredMime !== detected.mimeType) {
    throw new IngestClientError('Profile photo MIME type does not match its file contents');
  }
  return detected;
}

async function saveProfilePhoto(input: {
  file: BufferedUploadFile;
  accountId: string;
  capturedAt: ParsedPostedAt;
  request: FastifyRequest;
}) {
  const detectedType = resolveProfilePhotoType(input.file);
  const validation = validateFileType(detectedType.mimeType, input.file.buffer.length);
  if (!validation.valid) {
    throw new IngestClientError(validation.error || 'Invalid file');
  }

  const filenamePrefix = `${input.capturedAt.timestampBase}_UTC_profile_pic`;
  const sourceDir = getSourcePath(input.accountId, input.capturedAt.date);
  await mkdir(sourceDir, { recursive: true });

  const [realSourceRoot, realSourceDir] = await Promise.all([
    realpath(resolveSourceRoot()),
    realpath(sourceDir)
  ]);
  if (
    realSourceDir !== realSourceRoot &&
    !realSourceDir.startsWith(`${realSourceRoot}${path.sep}`)
  ) {
    throw new IngestClientError('Profile photo target escapes the source root');
  }

  const logicalKey = `${input.accountId}:${input.capturedAt.timestampBase}`;
  const saved = await withProfilePhotoWriteLock(logicalKey, async () => {
    const existingProfileFiles = (await readdir(sourceDir)).filter((name) => {
      return (
        name.startsWith(`${filenamePrefix}.`) &&
        PROFILE_PHOTO_EXTENSIONS.has(path.extname(name).toLowerCase())
      );
    });

    if (existingProfileFiles.length > 1) {
      throw new IngestClientError(
        `Multiple profile photos already exist for timestamp: ${input.capturedAt.timestampBase}`,
        409,
        'CONFLICT'
      );
    }

    const filename =
      existingProfileFiles[0] ?? `${filenamePrefix}${detectedType.extension}`;
    const filepath = path.join(sourceDir, filename);
    if (existingProfileFiles.length === 1) {
      await ensureSourceFileCanBeWritten(filepath, input.file.buffer);
    } else {
      await writeSourceFileAllowingIdenticalOverwrite(filepath, input.file.buffer);
    }
    return { filename };
  });

  const apiBaseUrl = getApiBaseUrl(input.request);
  const archiveUrl = apiBaseUrl
    ? `${apiBaseUrl}/api/media/${encodeURIComponent(input.accountId)}/${encodeURIComponent(saved.filename)}`
    : null;

  return {
    storageTarget: 'SOURCE' as StorageTarget,
    accountId: input.accountId,
    postId: null,
    archiveUrl,
    uploadedAt: input.capturedAt.date.toISOString(),
    fileCount: 1,
    uploadBatchId: null,
    filename: saved.filename,
    shouldRunIndexer: true
  };
}

async function saveToShared(input: {
  files: StagedMobileFile[];
  accountName: string | null;
  caption?: string;
  postedAt: ParsedPostedAt | null;
  request: FastifyRequest;
}) {
  const uploadBatchId = randomUUID();
  const uploadedMedia = [];
  const fallbackDate = new Date();

  for (const [index, file] of input.files.entries()) {
    const filenamePostedAt = input.postedAt ?? parsePostedAtFromFilename(file.filename);
    const uploadDate = filenamePostedAt?.date ?? fallbackDate;
    const uniqueFilename = filenamePostedAt
      ? generateSharedFilename(file.filename, filenamePostedAt, index, input.files.length)
      : generateUniqueFilename(file.filename);
    const uploadDir = getUploadPath(uploadDate);
    await mkdir(uploadDir, { recursive: true });
    await copyFile(file.filepath, path.join(uploadDir, uniqueFilename), constants.COPYFILE_EXCL);

    const media = await createSharedMedia({
      filename: uniqueFilename,
      originalName: file.filename,
      mime: file.mimetype,
      size: file.size,
      accountName: input.accountName ?? undefined,
      caption: uploadedMedia.length === 0 ? input.caption : undefined,
      uploadBatchId,
      uploadedAt: uploadDate
    });

    const apiBaseUrl = getApiBaseUrl(input.request);
    const yyyyMMdd = formatDateToYYYYMMDD(uploadDate);
    const mediaUrl = buildUploadedMediaUrl(apiBaseUrl, yyyyMMdd, uniqueFilename);

    uploadedMedia.push({
      id: media.id,
      filename: media.filename,
      originalName: media.originalName,
      mime: media.mime,
      size: media.size,
      mediaUrl,
      thumbnailUrl: buildUploadedThumbnailUrl(apiBaseUrl, yyyyMMdd, uniqueFilename),
      accountName: media.accountName,
      caption: media.caption,
      uploadBatchId: media.uploadBatchId,
      uploadedAt: media.uploadedAt.toISOString()
    });
  }

  const firstItem = uploadedMedia[0];
  return {
    storageTarget: 'SHARED' as StorageTarget,
    accountId: input.accountName,
    postId: null,
    archiveUrl: firstItem?.mediaUrl ?? null,
    uploadedAt: firstItem?.uploadedAt ?? new Date().toISOString(),
    fileCount: uploadedMedia.length,
    uploadBatchId,
    media: uploadedMedia,
    shouldRunIndexer: false
  };
}

async function saveToSource(input: {
  files: StagedMobileFile[];
  accountId: string;
  postedAt: { date: Date; timestampBase: string };
  type: SourceUploadType;
  caption?: string;
  request: FastifyRequest;
}) {
  const sourceDir = getSourcePath(input.accountId, input.postedAt.date);
  await mkdir(sourceDir, { recursive: true });

  const totalFiles = input.files.length;
  const mediaFiles = input.files.map((entry, index) => {
    const ext = path.extname(entry.filename);
    const fileSuffix = totalFiles === 1 ? `_UTC${ext}` : `_UTC_${index + 1}${ext}`;
    const filename = `${input.postedAt.timestampBase}${fileSuffix}`;
    const filepath = path.join(sourceDir, filename);
    return { filename, filepath, staged: entry };
  });

  const captionPath = input.caption !== undefined
    ? path.join(sourceDir, `${input.postedAt.timestampBase}_UTC.txt`)
    : null;

  const metadataFilename = `${input.postedAt.timestampBase}_UTC.json`;
  const metadataPath = path.join(sourceDir, metadataFilename);
  const metadataContent = JSON.stringify(
    {
      instaloader: {
        node_type: input.type === 'Story' ? 'StoryItem' : 'Post'
      }
    },
    null,
    2
  );
  const sourceFiles = [
    ...mediaFiles.map((file) => ({ filepath: file.filepath, data: file.staged })),
    ...(captionPath !== null && input.caption !== undefined
      ? [{ filepath: captionPath, data: input.caption }]
      : []),
    {
      filepath: metadataPath,
      data: metadataContent
    }
  ];

  for (const file of sourceFiles) {
    await ensureSourceFileCanBeWritten(file.filepath, file.data);
  }

  const savedFiles: Array<{ filename: string; filepath: string }> = [];
  for (const file of mediaFiles) {
    await writeSourceFileAllowingIdenticalOverwrite(file.filepath, file.staged);
    savedFiles.push({ filename: file.filename, filepath: file.filepath });
  }

  if (captionPath !== null && input.caption !== undefined) {
    await writeSourceFileAllowingIdenticalOverwrite(captionPath, input.caption);
  }

  await writeSourceFileAllowingIdenticalOverwrite(metadataPath, metadataContent);

  const postId = input.type === 'Story'
    ? buildStoryGroupId(input.accountId, input.postedAt.date)
    : buildPostId(input.accountId, input.postedAt.timestampBase);
  const apiBaseUrl = getApiBaseUrl(input.request);

  return {
    storageTarget: 'SOURCE' as StorageTarget,
    accountId: input.accountId,
    postId,
    archiveUrl: `${getWebBaseUrl(apiBaseUrl)}/post/${encodeURIComponent(postId)}`,
    uploadedAt: input.postedAt.date.toISOString(),
    fileCount: savedFiles.length,
    uploadBatchId: null,
    savedFiles,
    captionFile: captionPath,
    metadataFile: metadataPath,
    shouldRunIndexer: true
  };
}

async function saveToHighlight(input: {
  files: StagedMobileFile[];
  accountId: string;
  highlightTitle: string;
  postedAt: { date: Date; timestampBase: string };
}) {
  const highlightDir = path.join(getSourcePath(input.accountId, input.postedAt.date), input.highlightTitle);
  await mkdir(highlightDir, { recursive: true });

  const savedFiles: Array<{ filename: string; filepath: string }> = [];
  const totalFiles = input.files.length;

  for (const [index, entry] of input.files.entries()) {
    const ext = path.extname(entry.filename);
    const fileSuffix = totalFiles === 1 ? `_UTC${ext}` : `_UTC_${index + 1}${ext}`;
    const filename = `${input.postedAt.timestampBase}${fileSuffix}`;
    const filepath = path.join(highlightDir, filename);
    await copyFile(entry.filepath, filepath);
    savedFiles.push({ filename, filepath });
  }

  return {
    storageTarget: 'HIGHLIGHT' as StorageTarget,
    accountId: input.accountId,
    highlightTitle: input.highlightTitle,
    postId: null,
    archiveUrl: null,
    uploadedAt: input.postedAt.date.toISOString(),
    fileCount: savedFiles.length,
    uploadBatchId: null,
    savedFiles,
    shouldRunIndexer: true
  };
}

async function processMobileIngest(request: FastifyRequest) {
  const directory = await mkdtemp(path.join(tmpdir(), 'fromistargram-mobile-'));
  try {
    const input = await readMobileIngestForm(request, directory);
    return await storeMobileIngest(request, input);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

async function storeMobileIngest(request: FastifyRequest, input: Awaited<ReturnType<typeof readMobileIngestForm>>) {
  if (input.files.length === 0) {
    throw new IngestClientError('files are required', 400, 'BAD_REQUEST');
  }

  const existingAccount = input.accountName
    ? await findIngestAccount(input.accountName)
    : null;
  const postedAt = parsePostedAt(input.uploadedAt);

  if (input.contentType === 'HIGHLIGHT') {
    if (!input.accountName) {
      throw new IngestClientError('accountName is required for highlight uploads', 400, 'BAD_REQUEST');
    }

    if (!existingAccount) {
      throw new IngestClientError('Account not found for highlight upload', 404, 'NOT_FOUND');
    }

    if (!input.highlightTitle) {
      throw new IngestClientError('highlightTitle is required for highlight uploads', 400, 'BAD_REQUEST');
    }

    if (!postedAt) {
      throw new IngestClientError('uploadedAt must be a valid ISO 8601 datetime for highlight uploads', 400, 'BAD_REQUEST');
    }

    return saveToHighlight({
      files: input.files,
      accountId: existingAccount.id,
      highlightTitle: input.highlightTitle,
      postedAt
    });
  }

  if (existingAccount && !postedAt) {
    throw new IngestClientError('uploadedAt must be a valid ISO 8601 datetime for existing accounts', 400, 'BAD_REQUEST');
  }

  return existingAccount && postedAt
    ? saveToSource({
      files: input.files,
      accountId: existingAccount.id,
      postedAt,
      type: toSourceUploadType(input.contentType),
      caption: input.caption,
      request
    })
    : saveToShared({
      files: input.files,
      accountName: input.accountName,
      caption: input.caption,
      postedAt,
      request
    });
}

export async function registerMobileIngestRoutes(app: FastifyInstance): Promise<void> {
  app.post('/api/mobile/profile-photo-ingest', async (request, reply) => {
    if (!requireMobileIngestAuth(request, reply)) {
      return reply;
    }

    const release = acquireUploadSlot('mobile');
    if (!release) {
      reply.header('Retry-After', '5');
      return sendError(reply, 'Too many simultaneous mobile uploads', 429, 'TOO_MANY_REQUESTS');
    }

    try {
      const input = await readProfilePhotoIngestForm(request);
      if (input.files.length !== 1) {
        return sendError(reply, 'Exactly one image file is required', 400, 'BAD_REQUEST');
      }

      if (!input.accountName || input.accountName.length > 128 || input.accountName.includes('..')) {
        return sendError(reply, 'A valid accountName is required', 400, 'BAD_REQUEST');
      }

      const capturedAt = parseCapturedAt(input.capturedAt);
      if (!capturedAt) {
        return sendError(
          reply,
          'capturedAt must be a valid ISO 8601 datetime',
          400,
          'BAD_REQUEST'
        );
      }

      const existingAccount = await findIngestAccount(input.accountName);
      if (!existingAccount) {
        return sendError(reply, 'Account not found for profile photo upload', 404, 'NOT_FOUND');
      }

      const data = await saveProfilePhoto({
        file: input.files[0],
        accountId: existingAccount.id,
        capturedAt,
        request
      });

      scheduleIndexerRun('mobile-profile-photo-ingest');
      if (process.env.NODE_ENV === 'test') {
        await triggerIndexerRun('mobile-profile-photo-ingest');
      }

      return sendSuccess(reply, data);
    } catch (error) {
      request.log.error(error, 'Mobile profile photo ingest failed');
      const message = error instanceof Error ? error.message : 'Mobile profile photo ingest failed';
      if (error instanceof IngestClientError) {
        return sendError(reply, message, error.statusCode, error.code);
      }

      return sendError(reply, 'Mobile profile photo ingest failed');
    } finally {
      release();
    }
  });

  app.post('/api/mobile/instagram-ingest', async (request, reply) => {
    if (!requireMobileIngestAuth(request, reply)) {
      return reply;
    }

    const release = acquireUploadSlot('mobile');
    if (!release) {
      reply.header('Retry-After', '5');
      return sendError(reply, 'Too many simultaneous mobile uploads', 429, 'TOO_MANY_REQUESTS');
    }
    try {
      const data = await processMobileIngest(request);
      return sendSuccess(reply, data);
    } catch (error) {
      request.log.error(error, 'Mobile ingest failed');
      const message = error instanceof Error ? error.message : 'Mobile ingest failed';
      if (error instanceof IngestClientError) {
        return sendError(reply, message, error.statusCode, error.code);
      }

      if (error instanceof UploadError) return sendError(reply, error.message, error.statusCode, error.code);
      if (error instanceof Error && 'code' in error &&
        ['FST_REQ_FILE_TOO_LARGE', 'FST_FILES_LIMIT', 'FST_FIELDS_LIMIT', 'FST_PARTS_LIMIT'].includes(String(error.code))) {
        return sendError(reply, 'Multipart upload exceeds the request limit', 413, 'PAYLOAD_TOO_LARGE');
      }
      return sendError(reply, 'Mobile ingest failed');
    } finally {
      release();
    }
  });

  app.post('/api/mobile/indexer/run', async (request, reply) => {
    if (!requireMobileIngestAuth(request, reply)) {
      return reply;
    }

    scheduleIndexerRun('mobile-ingest');
    if (process.env.NODE_ENV === 'test') {
      await triggerIndexerRun('mobile-ingest');
    }

    return sendSuccess(reply, { scheduled: true }, 202);
  });
}
