import { createHash, createHmac } from 'node:crypto';
import { env } from '../config/env.ts';
import { runInBackground } from './background.ts';
import { photoStorageFailed, photosNotSetUp } from './errors.ts';

/** Where the pictures are kept. Callers check access first: storage does not. */
export interface PhotoStorage {
  save(key: string, data: Buffer): Promise<void>;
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

  async function call(method: 'PUT' | 'GET' | 'DELETE', key: string, body?: Buffer) {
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
          ...(body && { 'content-type': 'image/jpeg' }),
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
    save: async (key, data) => void (await call('PUT', key, data)),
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

/** Removes the pictures of deleted photos. Call it once the deletion is committed. */
export function removePhotoFiles(companyId: string, photoIds: readonly string[]): void {
  if (photoIds.length === 0) return;
  runInBackground('remove photos', async () => {
    let failed = 0;
    for (const id of photoIds) {
      await photoStorage()
        .remove(photoKey(companyId, id))
        .catch(() => failed++);
    }
    if (failed > 0) throw new Error(`${failed} of ${photoIds.length} pictures were left in storage`);
  });
}
