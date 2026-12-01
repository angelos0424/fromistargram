import type { PostPlatform } from './api/types';

export const platformName = (platform: PostPlatform = 'instagram') =>
  platform === 'x' ? 'X' : 'Instagram';

export const accountHandle = (id: string) => id.replace(/^x:/, '');

export const accountLabel = (platform: PostPlatform | undefined, handle: string) =>
  `${platformName(platform)} · @${handle}`;
