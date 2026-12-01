import MediaCardBadges from '../common/MediaCardBadges';
import type { SharedMedia } from '../../lib/api/types';

interface SharedMediaCardProps {
	mediaGroup: SharedMedia[];
	onClick: () => void;
}

const SharedMediaCard = ({ mediaGroup, onClick }: SharedMediaCardProps) => {
	const media = mediaGroup[0];
	if (!media) return null;

	const thumbnailUrl = media.thumbnailUrl || media.mediaUrl;
	const count = mediaGroup.length;
	const accountName = media.accountName || '계정 미지정';
	const caption = mediaGroup.find((item) => item.caption?.trim())?.caption || media.originalName;
	const uploadedDate = (() => {
		const date = new Date(media.uploadedAt);
		if (Number.isNaN(date.getTime())) {
			return '';
		}

		const year = date.getFullYear();
		const month = String(date.getMonth() + 1).padStart(2, '0');
		const day = String(date.getDate()).padStart(2, '0');
		return `${year}.${month}.${day}`;
	})();

	return (
		<button
			type="button"
			onClick={onClick}
			className="group relative aspect-[4/5] overflow-hidden bg-black shadow-[0_10px_26px_rgba(45,55,72,0.10)] ring-1 ring-white/60 motion-safe:transition motion-safe:duration-200 motion-safe:hover:-translate-y-1 hover:shadow-[0_18px_34px_rgba(126,200,255,0.24)]"
		>
			<img
				src={thumbnailUrl}
				alt={media.originalName}
				className="h-full w-full object-cover motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-105"
				loading="lazy"
			/>

			<MediaCardBadges typeLabel={count > 1 ? `+${count - 1}` : '공유 미디어'} date={uploadedDate} />
			<div className="absolute bottom-0 left-0 right-0 motion-reduce:opacity-0 motion-safe:translate-y-full bg-gradient-to-t from-[#111827] via-[#111827]/88 to-[#111827]/12 px-3 pb-3 pt-12 text-white motion-reduce:group-hover:opacity-100 motion-reduce:group-focus:opacity-100 motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:translate-y-0 motion-safe:group-focus:translate-y-0">
				<p className="line-clamp-1 text-left text-[13px] font-bold leading-tight text-white">
					{accountName}
				</p>
				<div className="my-2 h-px bg-white/42" />
				<p className="line-clamp-4 text-left text-[13px] leading-snug">
					{caption}
				</p>
			</div>
		</button>
	);
};

export default SharedMediaCard;
