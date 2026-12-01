import MediaCardBadges from '../common/MediaCardBadges';
import type { Post } from '../../lib/api/types';
import { getResponsiveImageProps } from '../../lib/utils/image';
import PostPlatformIcon from '../post/PostPlatformIcon';

interface PostCardProps {
  post: Post;
  accountName: string;
  onOpen: (postId: string) => void;
}

const formatCardDate = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return '';
  }

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}.${month}.${day}`;
};

const PostCard = ({ post, accountName, onOpen }: PostCardProps) => {
  const firstMedia = post.media[0];
  const caption = post.caption || post.textContent || '설명 없음';
  const typeLabel = post.type === 'Story' ? '스토리' : '게시물';
  const postedDate = formatCardDate(post.postedAt);

  return (
    <article className="group relative aspect-[4/5] overflow-hidden bg-black shadow-[0_10px_26px_rgba(45,55,72,0.10)] ring-1 ring-white/60 motion-safe:transition motion-safe:duration-200 motion-safe:hover:-translate-y-1 hover:shadow-[0_18px_34px_rgba(126,200,255,0.24)]">
      <button
        type="button"
        onClick={() => onOpen(post.id)}
        className="block h-full w-full text-left"
      >
        {firstMedia ? (
          <img
            {...getResponsiveImageProps(post.accountId, firstMedia.thumbnailUrl, [300, 600])}
            alt={caption.slice(0, 40)}
            className="h-full w-full object-cover motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-[1.03]"
            loading="lazy"
            sizes="(max-width: 768px) 33vw, 290px"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-neutral-900 text-sm text-neutral-500">
            미디어 없음
          </div>
        )}
        <MediaCardBadges typeLabel={post.media.length > 1 ? `+${post.media.length - 1}` : typeLabel} date={postedDate} />
        <div className="absolute bottom-0 left-0 right-0 motion-reduce:opacity-0 motion-safe:translate-y-full bg-gradient-to-t from-[#111827] via-[#111827]/88 to-[#111827]/12 px-3 pb-3 pt-12 text-white motion-reduce:group-hover:opacity-100 motion-reduce:group-focus-within:opacity-100 motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:translate-y-0 motion-safe:group-focus-within:translate-y-0">
          <p className="line-clamp-1 text-[13px] font-bold leading-tight text-white">
            {accountName}
          </p>
          <div className="my-2 h-px bg-white/42" />
          <p className="line-clamp-4 text-[13px] leading-snug">
            <PostPlatformIcon platform={post.platform} />{caption}
          </p>
        </div>
      </button>
    </article>
  );
};

export default PostCard;
