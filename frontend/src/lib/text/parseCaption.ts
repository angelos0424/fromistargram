import type { PostPlatform } from '../api/types';

export type CaptionSegment =
  | { type: 'text'; value: string }
  | { type: 'hashtag'; value: string }
  | { type: 'mention'; value: string };

const TAG_PATTERN = /(#[^\s#@]+|@[^\s#@]+)/g;

export const parseCaption = (caption: string): CaptionSegment[] => {
  if (!caption) {
    return [];
  }

  const segments: CaptionSegment[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = TAG_PATTERN.exec(caption)) !== null) {
    if (match.index > lastIndex) {
      segments.push({
        type: 'text',
        value: caption.slice(lastIndex, match.index)
      });
    }

    const token = match[0];
    const type = token.startsWith('#') ? 'hashtag' : 'mention';
    segments.push({
      type,
      value: token
    });

    lastIndex = TAG_PATTERN.lastIndex;
  }

  if (lastIndex < caption.length) {
    segments.push({
      type: 'text',
      value: caption.slice(lastIndex)
    });
  }

  return segments;
};

export const getCaptionLink = (segment: CaptionSegment, platform: PostPlatform = 'instagram'): string | null => {
  if (segment.type === 'text') return null;
  const value = encodeURIComponent(segment.value.slice(1));
  if (platform === 'x') {
    return segment.type === 'hashtag' ? `https://x.com/hashtag/${value}` : `https://x.com/${value}`;
  }
  if (platform === 'instagram') {
    return segment.type === 'hashtag' ? `https://www.instagram.com/explore/tags/${value}/` : `https://www.instagram.com/${value}/`;
  }
  return null;
};
