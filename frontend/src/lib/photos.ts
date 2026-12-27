import { fitInside } from './logo';

/** A photo as staff and contractors get it. Customers get only the first four fields. */
export interface Photo {
  id: string;
  caption: string | null;
  uploadedByName: string;
  createdAt: string;
  /** From the customer's profile, not taken on this job. */
  fromProfile?: boolean;
  visibleToCustomer?: boolean;
  /** Whether the reader may change or delete it. */
  canChange?: boolean;
}

export class PhotoError extends Error {}

/** Sorts a job's photos into the parts of its page. */
export function sortPhotos(photos: readonly Photo[]) {
  const taken = photos.filter((p) => !p.fromProfile);
  return {
    fromProfile: photos.filter((p) => p.fromProfile),
    shared: taken.filter((p) => p.visibleToCustomer),
    internal: taken.filter((p) => !p.visibleToCustomer),
  };
}

/** What a photo is called for someone who cannot see it. */
export const photoName = (photo: Photo) => photo.caption ?? `Photo by ${photo.uploadedByName}`;

/** Tells how adding several photos went. */
export function addedMessage(added: number, failed: number): string {
  const count = (n: number) => `${n} ${n === 1 ? 'photo' : 'photos'}`;
  if (failed === 0) return `${count(added)} added`;
  return `${added === 0 ? 'No photos' : count(added)} added. ${count(failed)} could not be added.`;
}

const LONGEST_SIDE = 1600;

/**
 * Redraws a picture as a smaller JPEG. This also drops hidden data, such as
 * where the photo was taken, which a customer or contractor could read.
 */
export async function shrinkPhoto(file: File, longestSide = LONGEST_SIDE): Promise<Blob> {
  const address = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = address;
    try {
      await image.decode();
    } catch {
      throw new PhotoError(`${file.name} is not a picture this browser can open. Try a JPEG or PNG.`);
    }
    const { width, height } = fitInside(
      image.naturalWidth || longestSide,
      image.naturalHeight || longestSide,
      longestSide,
      longestSide,
    );
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d')!;
    // JPEG has no transparency, which would otherwise turn black.
    context.fillStyle = 'white';
    context.fillRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.82));
    if (!blob) throw new PhotoError(`${file.name} could not be read. Try another picture.`);
    return blob;
  } finally {
    URL.revokeObjectURL(address);
  }
}
