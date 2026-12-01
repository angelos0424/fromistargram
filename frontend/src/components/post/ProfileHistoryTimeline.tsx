import { useMemo, useRef, type KeyboardEvent } from 'react';
import type { AccountProfilePicture } from '../../lib/api/types';

interface ProfileHistoryTimelineProps {
  pictures: AccountProfilePicture[];
  selectedId: string | null;
  onSelect: (pictureId: string) => void;
}

const ProfileHistoryTimeline = ({
  pictures,
  selectedId,
  onSelect
}: ProfileHistoryTimelineProps) => {
  const sortedPictures = useMemo(
    () =>
      [...pictures].sort(
        (a, b) =>
          new Date(b.takenAt).getTime() - new Date(a.takenAt).getTime()
      ),
    [pictures]
  );

  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const activePicture = sortedPictures.find((picture) => picture.id === selectedId) ?? sortedPictures[0];

  const navigate = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next: number;
    switch (event.key) {
      case 'ArrowLeft':
        next = Math.max(0, index - 1);
        break;
      case 'ArrowRight':
        next = Math.min(sortedPictures.length - 1, index + 1);
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = sortedPictures.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    optionRefs.current[next]?.focus();
    onSelect(sortedPictures[next].id);
  };

  if (!sortedPictures.length) {
    return (
      <div className="flex flex-col gap-3 rounded-[20px] border border-dashed border-white/60 bg-white/85 p-4 text-sm text-[var(--ui-muted)] backdrop-blur-[8px] dark:rounded-2xl dark:border-white/10 dark:bg-white/5 dark:text-slate-400">
        <p>기록된 프로필 이미지가 없습니다.</p>
        <p className="text-xs text-[var(--ui-muted)] dark:text-slate-300">
          신규 프로필 이미지가 등록되면 자동으로 히스토리가 채워집니다.
        </p>
      </div>
    );
  }

  return (
    <section aria-label="프로필 이미지 히스토리" className="flex flex-col gap-4">
      <div className="flex items-center gap-4 rounded-[20px] border border-white/60 bg-white/85 p-4 backdrop-blur-[8px] shadow-[0_4px_16px_rgba(0,0,0,0.06)] dark:rounded-2xl dark:border-white/10 dark:bg-white/5">
        {activePicture ? (
          <>
            <img
              src={activePicture.url}
              alt="선택된 프로필 이미지"
              className="h-16 w-16 rounded-full border border-white/60 object-cover shadow-[0_4px_16px_rgba(0,0,0,0.08)] dark:border-white/20"
            />
            <div className="flex flex-col">
              <span className="text-xs text-[var(--ui-muted)] dark:text-slate-300">
                {new Intl.DateTimeFormat('ko', {
                  year: 'numeric',
                  month: 'short',
                  day: 'numeric'
                }).format(new Date(activePicture.takenAt))}
              </span>
            </div>
          </>
        ) : null}
      </div>
      <div
        className="flex gap-3 overflow-x-auto p-1.5"
        role="listbox"
        aria-orientation="horizontal"
        aria-label="프로필 이미지 타임라인"
      >
        {sortedPictures.map((picture, index) => {
          const isActive = activePicture?.id === picture.id;

          return (
            <button
              key={picture.id}
              type="button"
              role="option"
              ref={(element) => { optionRefs.current[index] = element; }}
              tabIndex={isActive ? 0 : -1}
              aria-label={new Intl.DateTimeFormat('ko', { dateStyle: 'long' }).format(new Date(picture.takenAt))}
              onKeyDown={(event) => navigate(event, index)}
              aria-selected={isActive}
              onClick={() => onSelect(picture.id)}
              className={`flex flex-col items-center gap-2 rounded-[20px] border px-3 py-2 transition ${isActive
                  ? 'border-white/60 bg-gradient-to-br from-[rgba(126,200,255,0.2)] to-[rgba(184,164,240,0.15)] text-[#2D3748] shadow-[0_0_12px_rgba(126,200,255,0.3)] backdrop-blur-[8px] dark:border-brand-400 dark:bg-brand-400/20 dark:text-white dark:shadow-none'
                  : 'border-white/60 bg-white/85 text-[#7B8794] hover:shadow-[0_0_16px_rgba(126,200,255,0.2)] backdrop-blur-[8px] dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:border-white/20 dark:hover:bg-white/10'
                }`}
            >
              <img
                src={picture.url}
                alt=""
                className="h-14 w-14 rounded-full border border-white/60 object-cover shadow-[0_4px_12px_rgba(0,0,0,0.08)] dark:border-white/10"
              />
              <span className="text-[0.65rem] text-[var(--ui-muted)] dark:text-slate-300">
                {new Intl.DateTimeFormat('ko', {
                  month: 'short',
                  day: '2-digit'
                }).format(new Date(picture.takenAt))}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
};

export default ProfileHistoryTimeline;
