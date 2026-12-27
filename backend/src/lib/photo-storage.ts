import { createHash, createHmac } from 'node:crypto';
import { env } from '../config/env.ts';
import { runInBackground } from './background.ts';
import { photoStorageFailed, photosNotSetUp } from './errors.ts';

export const CONTENT_TYPES = { jpeg: 'image/jpeg', pdf: 'application/pdf' } as const;
export type FileType = keyof typeof CONTENT_TYPES;

/** Where pictures and contractors' papers are kept. Callers check access first: storage does not. */
export interface PhotoStorage {
  /** A JPEG unless said otherwise. */
  save(key: string, data: Buffer, type?: FileType): Promise<void>;
  /** Null when there is no such picture. */
  read(key: string): Promise<Buffer | null>;
  /** Does nothing when there is no such picture. */
  remove(key: string): Promise<void>;
}

export interface R2Config {
  accountId: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

const TIMEOUT_MS = 20_000;
const sha256 = (data: Buffer | string) => createHash('sha256').update(data).digest('hex');
const hmac = (key: Buffer | string, data: string) => createHmac('sha256', key).update(data).digest();

/** A private Cloudflare R2 bucket, through its S3 API with AWS Signature Version 4. */
export function createR2Storage(config: R2Config, doFetch: typeof fetch = fetch): PhotoStorage {
  const host = `${config.accountId}.r2.cloudflarestorage.com`;

  async function call(method: 'PUT' | 'GET' | 'DELETE', key: string, body?: Buffer, type: FileType = 'jpeg') {
    const path = `/${config.bucket}/${key}`;
    const time = new Date().toISOString().replace(/[-:]|\.\d{3}/g, '');
    const day = time.slice(0, 8);
    const hash = sha256(body ?? '');
    const signed = 'host;x-amz-content-sha256;x-amz-date';
    const scope = `${day}/auto/s3/aws4_request`;
    const canonical = `${method}\n${path}\n\nhost:${host}\nx-amz-content-sha256:${hash}\nx-amz-date:${time}\n\n${signed}\n${hash}`;
    const signingKey = hmac(hmac(hmac(hmac(`AWS4${config.secretAccessKey}`, day), 'auto'), 's3'), 'aws4_request');
    const signature = hmac(signingKey, `AWS4-HMAC-SHA256\n${time}\n${scope}\n${sha256(canonical)}`).toString('hex');
    try {
      const res = await doFetch(`https://${host}${path}`, {
        method,
        headers: {
          'x-amz-content-sha256': hash,
          'x-amz-date': time,
          authorization: `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${scope}, SignedHeaders=${signed}, Signature=${signature}`,
          ...(body && { 'content-type': CONTENT_TYPES[type] }),
        },
        ...(body && { body: new Uint8Array(body) }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const data = Buffer.from(await res.arrayBuffer());
      if (res.ok) return data;
      if (res.status === 404 && method !== 'PUT') return null;
      console.error(`Photo storage answered ${res.status} to ${method}`);
    } catch (err) {
      console.error(`Photo storage could not be reached for ${method}`, err);
    }
    throw photoStorageFailed();
  }

  return {
    save: async (key, data, type) => void (await call('PUT', key, data, type)),
    read: (key) => call('GET', key),
    remove: async (key) => void (await call('DELETE', key)),
  };
}

/** Holds the pictures of the tests, which never reach R2. */
export const testPhotos = new Map<string, Buffer>();

const testStorage: PhotoStorage = {
  save: async (key, data) => void testPhotos.set(key, data),
  read: async (key) => testPhotos.get(key) ?? null,
  remove: async (key) => void testPhotos.delete(key),
};

const configured = env.isTest ? testStorage : env.r2 ? createR2Storage(env.r2) : null;

export function photoStorage(): PhotoStorage {
  if (!configured) throw photosNotSetUp();
  return configured;
}

export const photoKey = (companyId: string, photoId: string) => `${companyId}/${photoId}.jpg`;

/** Contractors' papers sit apart from the photos. */
export const paperKey = (companyId: string, fileId: string, type: FileType) =>
  `${companyId}/papers/${fileId}.${type === 'pdf' ? 'pdf' : 'jpg'}`;

/** Removes files nothing refers to any more. Call it once the change is committed. */
export function removeFiles(keys: readonly string[]): void {
  if (keys.length === 0) return;
  runInBackground('remove files', async () => {
    let failed = 0;
    for (const key of keys) {
      await photoStorage()
        .remove(key)
        .catch(() => failed++);
    }
    if (failed > 0) throw new Error(`${failed} of ${keys.length} files were left in storage`);
  });
}

/** Removes the pictures of deleted photos. Call it once the deletion is committed. */
export const removePhotoFiles = (companyId: string, photoIds: readonly string[]): void =>
  removeFiles(photoIds.map((id) => photoKey(companyId, id)));
