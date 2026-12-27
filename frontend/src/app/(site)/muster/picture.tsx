import Image, { type StaticImageData } from 'next/image';

/** A picture of the app. The people and companies in them are made up. */
export function Picture({
  src,
  alt,
  sizes = '(min-width: 64rem) 40rem, 100vw',
  first,
  phone,
}: {
  src: StaticImageData;
  alt: string;
  sizes?: string;
  /** The one that is seen before scrolling. */
  first?: boolean;
  /** A picture of a phone. Others lose their side menu on a small screen, so that they can be read. */
  phone?: boolean;
}) {
  return (
    <Image
      src={src}
      alt={alt}
      sizes={sizes}
      preload={first}
      className={`h-auto w-full rounded-sm border-2 border-stone-300 bg-white ${
        phone ? '' : 'max-sm:aspect-4/3 max-sm:object-cover max-sm:object-right-top'
      }`}
    />
  );
}
