import { BlobServiceClient } from '@azure/storage-blob';
import { randomUUID } from 'node:crypto';

export const ALLOWED_MIME_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

/** Makes a filename safe for blob paths and Content-Disposition headers. */
export function sanitizeFileName(name) {
  const cleaned = String(name || 'file')
    .normalize('NFKD')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .slice(-80);
  return cleaned || 'file';
}

/** Builds `{userId}/{entityId}/{uuid}-{fileName}` (docs/ARCHITECTURE.md §7.5). */
export function buildBlobPath(userId, entityId, fileName) {
  return `${userId}/${entityId}/${randomUUID()}-${sanitizeFileName(fileName)}`;
}

/**
 * Thin wrapper over Azure Blob Storage. Works the same with Azurite (local / VM) and a real Storage Account.
 */
export function createStorage({ connectionString }) {
  const service = BlobServiceClient.fromConnectionString(connectionString);

  return {
    async ensureContainers(names) {
      for (const name of names) await service.getContainerClient(name).createIfNotExists();
    },

    async upload({ container, path, buffer, contentType }) {
      const blob = service.getContainerClient(container).getBlockBlobClient(path);
      await blob.uploadData(buffer, { blobHTTPHeaders: { blobContentType: contentType } });
      return path;
    },

    /** Returns { stream, contentType, contentLength } for piping to an HTTP response. */
    async download(container, path) {
      const blob = service.getContainerClient(container).getBlobClient(path);
      const res = await blob.download();
      return { stream: res.readableStreamBody, contentType: res.contentType, contentLength: res.contentLength };
    },

    async remove(container, path) {
      await service.getContainerClient(container).getBlobClient(path).deleteIfExists();
    },

    /** Readiness check. */
    async check() {
      await service.getProperties();
    },
  };
}
