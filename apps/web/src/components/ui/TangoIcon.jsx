'use client';

// Themed frame for the pictogram set. Three variants:
//   plain   — the artwork on its own, sized precisely (headers, hero)
//   tile    — rounded square with the theme's hairline + inner highlight
//   badge   — circular, for actions (upload / settings)
//
// A `tone` washes the artwork toward the theme accent with a blend mode, which
// is what stops a bright cartoon icon from fighting the obsidian surface.
import { cn } from '@/lib/utils';
import { ICON_ASSETS } from '@/lib/icons';

const SIZES = { xs: 12, sm: 14, md: 18, lg: 24, xl: 32, '2xl': 44 };

export function TangoIcon({
  name,
  size = 'md',
  variant = 'tile',
  tone = 'none',
  className = '',
  alt = '',
  title,
  ...rest
}) {
  const src = ICON_ASSETS[name] || name;
  const px = typeof size === 'number' ? size : SIZES[size] || SIZES.md;
  // Padding scales with the glyph so small sizes stay legible.
  const pad = variant === 'plain' ? 0 : Math.max(1, Math.round(px * 0.14));
  const inner = Math.max(8, px - pad * 2);

  const toneClass =
    tone === 'accent'
      ? 'mix-blend-luminosity opacity-90'
      : tone === 'mute'
        ? 'opacity-70 saturate-[0.55]'
        : '';

  const image = (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt || title || ''}
      width={inner}
      height={inner}
      loading="lazy"
      decoding="async"
      draggable={false}
      className={cn('select-none object-contain', toneClass)}
      style={{
        width: inner,
        height: inner,
        filter: tone === 'mute' ? 'grayscale(0.6)' : undefined,
      }}
    />
  );

  if (variant === 'plain') {
    return (
      <span
        title={title}
        className={cn('inline-flex shrink-0 items-center justify-center', className)}
        style={{ width: px, height: px }}
        {...rest}
      >
        {image}
      </span>
    );
  }

  if (variant === 'badge') {
    return (
      <span
        title={title}
        className={cn(
          'inline-flex shrink-0 items-center justify-center rounded-full',
          'border border-hairline/80 bg-[rgb(var(--bg-elevated)/0.9)]',
          'shadow-[inset_0_1px_0_rgb(255_255_255/0.06)]',
          className,
        )}
        style={{ width: px, height: px }}
        {...rest}
      >
        {image}
      </span>
    );
  }

  return (
    <span
      title={title}
      className={cn(
        'inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[5px]',
        'border border-hairline/70 bg-[rgb(var(--bg-elevated)/0.85)]',
        'shadow-[inset_0_1px_0_rgb(255_255_255/0.05)]',
        className,
      )}
      style={{ width: px, height: px }}
      {...rest}
    >
      {image}
    </span>
  );
}

export default TangoIcon;
