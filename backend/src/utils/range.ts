import { createReadStream } from 'fs';
import { stat, type FileHandle } from 'fs/promises';
import { FastifyReply } from 'fastify';

export type RangeResponseOptions = ({ filePath: string; file?: never } | { file: FileHandle; filePath?: never }) & {
  rangeHeader?: string;
  mimeType?: string | false;
  cacheControl?: string;
};

export async function sendFileWithRange(reply: FastifyReply, options: RangeResponseOptions) {
  const { filePath, rangeHeader, mimeType, cacheControl } = options;
  const file = options.file;
  const stats = file ? await file.stat() : await stat(filePath!);
  const streamRange = (range?: { start: number; end: number }) => file
    ? file.createReadStream(range)
    : createReadStream(filePath!, range);
  const fileSize = stats.size;

  reply.header('Accept-Ranges', 'bytes');
  reply.header('Last-Modified', stats.mtime.toUTCString());
  reply.header('Cache-Control', cacheControl ?? 'public, max-age=86400, stale-while-revalidate=604800');
  if (mimeType) {
    reply.type(mimeType);
  }

  // Multiple byte ranges are optional. Serve the complete representation if the
  // header isn't a single byte range we support.
  const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader?.trim() ?? '');
  if (!match || (!match[1] && !match[2])) {
    reply.header('Content-Length', fileSize);
    return reply.send(streamRange());
  }

  const [, first, last] = match;
  const start = first ? Number(first) : Math.max(0, fileSize - Number(last));
  const end = first && last ? Math.min(Number(last), fileSize - 1) : fileSize - 1;
  if (start > end) {
    await file?.close();
    reply.code(416);
    reply.header('Content-Range', `bytes */${fileSize}`);
    return reply.send();
  }

  const chunkSize = end - start + 1;

  reply.code(206);
  reply.header('Content-Range', `bytes ${start}-${end}/${fileSize}`);
  reply.header('Content-Length', chunkSize);

  const stream = streamRange({ start, end });
  return reply.send(stream);
}
