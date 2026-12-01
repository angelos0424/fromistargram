interface MediaCardBadgesProps {
  typeLabel: string;
  date: string;
}

export default function MediaCardBadges({ typeLabel, date }: MediaCardBadgesProps) {
  return (
    <span className="absolute inset-x-1.5 top-1.5 flex flex-wrap items-start justify-between gap-1 sm:inset-x-2 sm:top-2">
      <span className="ui-media-badge max-w-full truncate rounded-full px-2 py-1 text-xs font-bold leading-none">
        {typeLabel}
      </span>
      {date && (
        <span className="ui-media-badge ml-auto whitespace-nowrap px-1.5 py-1 text-[11px] font-bold leading-none">
          {date}
        </span>
      )}
    </span>
  );
}
