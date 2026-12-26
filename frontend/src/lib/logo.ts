/** The longest data URL the API takes. */
const MAX_LENGTH = 90_000;

export class LogoError extends Error {}

/** The size a picture gets inside a box, never larger than it is. */
export function fitInside(width: number, height: number, maxWidth: number, maxHeight: number) {
  const scale = Math.min(1, maxWidth / width, maxHeight / height);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Redraws any picture as a small PNG, which also drops hidden data such as where a photo was taken. */
export async function readLogo(file: File): Promise<string> {
  const address = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = address;
    try {
      await image.decode();
    } catch {
      throw new LogoError('This file is not a picture your browser can open. Try a PNG or JPEG.');
    }
    // Twice the size it is shown at, then smaller until it fits.
    for (const box of [480, 360, 240, 160, 120]) {
      const { width, height } = fitInside(image.naturalWidth || box, image.naturalHeight || box, box, box * 0.4 + 60);
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      canvas.getContext('2d')!.drawImage(image, 0, 0, width, height);
      const url = canvas.toDataURL('image/png');
      if (url.length <= MAX_LENGTH) return url;
    }
    throw new LogoError('This picture is too detailed. Try a simpler one.');
  } finally {
    URL.revokeObjectURL(address);
  }
}
