import { useI18n } from '../i18n';
import { useState } from 'react';
import { Button } from '../ui/button';
import { ImageContent, MediaPreview, type MediaSize } from './MediaPreview';

export interface ImageGalleryItem {
  readonly id: string;
  readonly src: string;
  readonly alt: string;
  readonly generated?: boolean;
}

export function ImageGallery({ items, compact = false }: {
  readonly items: readonly ImageGalleryItem[];
  readonly compact?: boolean;
}) {
  const { t } = useI18n();
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [sizes, setSizes] = useState<Record<number, MediaSize>>({});

  if (items.length === 0) return null;
  if (items.length === 1) {
    const single = items[0]!;
    return <ImageContent src={single.src} alt={single.alt} generated={single.generated} thumbnail={compact} />;
  }

  const active = activeIndex !== null ? items[activeIndex] ?? null : null;
  return (
    <div className={compact ? 'v2-image-bento my-1.5' : 'v2-image-bento my-2.5'} data-compact={compact || undefined} role="group" aria-label={t("Image gallery")}>
      {items.map((item, index) => (
        <Button
          key={item.id}
          variant="plain"
          size="none"
          aria-label={t("Enlarge {p0}", { p0: item.alt })}
          className="v2-bento-tile"
          onClick={(event) => {
            event.stopPropagation();
            setActiveIndex(index);
          }}
        >
          <img
            src={item.src}
            alt={item.alt}
            loading="lazy"
            className="v2-bento-img"
            onLoad={(event) => {
              const { naturalWidth, naturalHeight } = event.currentTarget;
              if (naturalWidth > 0 && naturalHeight > 0) {
                setSizes((current) => ({ ...current, [index]: { width: naturalWidth, height: naturalHeight } }));
              }
            }}
          />
          {item.generated ? <span className="v2-bento-badge" data-ui-notice="">{t("Generated")}</span> : null}
        </Button>
      ))}
      {active !== null && activeIndex !== null ? (
        <MediaPreview
          label={active.alt || t("Image preview")}
          size={sizes[activeIndex] ?? null}
          onClose={() => setActiveIndex(null)}
          navigation={{
            index: activeIndex,
            total: items.length,
            onPrevious: () => setActiveIndex((activeIndex - 1 + items.length) % items.length),
            onNext: () => setActiveIndex((activeIndex + 1) % items.length),
          }}
        >
          <img src={active.src} alt={active.alt} draggable={false} className="size-full max-w-none object-contain" />
        </MediaPreview>
      ) : null}
    </div>
  );
}
