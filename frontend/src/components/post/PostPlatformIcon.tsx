import type { PostPlatform } from '../../lib/api/types';

export default function PostPlatformIcon({ platform = 'instagram' }: { platform?: PostPlatform }) {
  if (platform !== 'instagram' && platform !== 'x') return null;

  const label = platform === 'instagram' ? 'Instagram 게시물' : 'X 게시물';
  return (
    <svg
      viewBox="0 0 24 24"
      className="mr-1.5 inline-block h-[1em] w-[1em] align-[-0.1em]"
      role="img"
      aria-label={label}
      focusable="false"
    >
      <title>{label}</title>
      {platform === 'instagram' ? (
        <g fill="none" stroke="currentColor" strokeWidth="2">
          <rect x="2" y="2" width="20" height="20" rx="5.5" />
          <circle cx="12" cy="12" r="4.5" />
          <circle cx="18" cy="6" r="1.2" fill="currentColor" stroke="none" />
        </g>
      ) : (
        <path fill="currentColor" d="M18.9 2H22l-7.4 8.5L23.3 22h-6.8l-5.3-7-6.2 7H1.8l7.9-9L1.4 2h7l4.8 6.4L18.9 2Zm-1.2 18h1.9L7.3 3.9h-2L17.7 20Z" />
      )}
    </svg>
  );
}
