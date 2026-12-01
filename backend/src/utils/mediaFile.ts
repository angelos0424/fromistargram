import path from 'node:path';
import { constants } from 'node:fs';
import { open, realpath, stat } from 'node:fs/promises';
import { getSafeMediaType } from './fileUpload.js';

export function validMediaPath(directory: string, filename: string): boolean {
  return !directory.includes('/') && [directory, ...filename.split('/')].every(
    (part) => Boolean(part) && !part.startsWith('.') && !part.includes('\\') && !part.includes('\0')
  );
}

// Indexed archives may include camera image/video formats beyond the upload allowlist.
const archiveTypes: Record<string, string> = {
  '.avif': 'image/avif', '.heic': 'image/heic', '.heif': 'image/heif',
  '.bmp': 'image/bmp', '.tif': 'image/tiff', '.tiff': 'image/tiff',
  '.m4v': 'video/mp4', '.avi': 'video/x-msvideo', '.mkv': 'video/x-matroska'
};

export function getArchiveMediaMime(filename: string): string | undefined {
  return getSafeMediaType(filename)?.mime ?? archiveTypes[path.extname(filename).toLowerCase()];
}

export async function openMediaFile(root: string, directory: string, filename: string) {
  if (!validMediaPath(directory, filename)) return null;
  try {
    const candidate = path.join(await realpath(root), directory, filename);
    if (await realpath(candidate) !== candidate) return null;
    const file = await open(candidate, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const opened = await file.stat();
      const resolved = await realpath(candidate);
      const current = await stat(resolved);
      if (opened.isFile() && resolved === candidate && current.dev === opened.dev && current.ino === opened.ino) {
        return file;
      }
    } catch {
      // A concurrent removal or replacement is also a miss.
    }
    await file.close();
  } catch {
    // Missing, unreadable, or no longer a regular file below this root.
  }
  return null;
}
