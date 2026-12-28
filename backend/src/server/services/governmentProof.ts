import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { GovernmentProofUpload } from '../../../../shared/types.ts';

const MAX_PROOF_BYTES = 5 * 1024 * 1024;
const STORAGE_MAGIC = Buffer.from('TOS1');

export interface ParsedGovernmentProofUpload {
  mimeType: 'application/pdf' | 'image/jpeg' | 'image/png';
  contents: Buffer;
}

export class GovernmentProofError extends Error {
  constructor(
    message: string,
    readonly statusCode: number
  ) {
    super(message);
    this.name = 'GovernmentProofError';
  }
}

function getEncryptionKey(): Buffer {
  const configuredKey = process.env.GOV_PROOF_ENCRYPTION_KEY?.trim();
  if (!configuredKey || !/^[\da-fA-F]{64}$/.test(configuredKey)) {
    throw new GovernmentProofError(
      'Government proof storage is not configured. Set GOV_PROOF_ENCRYPTION_KEY to a stable 32-byte hex key.',
      503
    );
  }
  return Buffer.from(configuredKey, 'hex');
}

export function ensureGovernmentProofStorageConfigured(): void {
  getEncryptionKey();
}

function getStorageDirectory(): string {
  return process.env.GOV_PROOF_STORAGE_DIR?.trim()
    ? path.resolve(process.env.GOV_PROOF_STORAGE_DIR.trim())
    : path.resolve(import.meta.dirname, '../../../private-documents');
}

export function parseGovernmentProofUpload(upload: GovernmentProofUpload): ParsedGovernmentProofUpload {
  if (!['application/pdf', 'image/jpeg', 'image/png'].includes(upload.mimeType)) {
    throw new GovernmentProofError('Upload a PDF, JPEG, or PNG government document.', 400);
  }
  if (
    !upload.contentBase64 ||
    upload.contentBase64.length > Math.ceil((MAX_PROOF_BYTES * 4) / 3) + 4 ||
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(upload.contentBase64)
  ) {
    throw new GovernmentProofError('The government document is empty or exceeds the 5 MB limit.', 400);
  }

  const contents = Buffer.from(upload.contentBase64, 'base64');
  if (contents.length === 0 || contents.length > MAX_PROOF_BYTES || contents.toString('base64') !== upload.contentBase64) {
    throw new GovernmentProofError('The government document is empty or exceeds the 5 MB limit.', 400);
  }

  const isPdf = contents.subarray(0, 5).toString('ascii') === '%PDF-';
  const isJpeg = contents[0] === 0xff && contents[1] === 0xd8 && contents[2] === 0xff;
  const isPng = contents.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const contentMatchesType =
    (upload.mimeType === 'application/pdf' && isPdf) ||
    (upload.mimeType === 'image/jpeg' && isJpeg) ||
    (upload.mimeType === 'image/png' && isPng);

  if (!contentMatchesType) {
    throw new GovernmentProofError('The selected file does not match its PDF, JPEG, or PNG content type.', 400);
  }

  return { mimeType: upload.mimeType, contents };
}

export async function storeGovernmentProof(contents: Buffer): Promise<{ storageKey: string }> {
  const key = getEncryptionKey();
  const storageKey = crypto.randomBytes(16).toString('hex');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(contents), cipher.final()]);
  const encryptedFile = Buffer.concat([STORAGE_MAGIC, iv, cipher.getAuthTag(), ciphertext]);
  const directory = getStorageDirectory();

  await fs.mkdir(directory, { recursive: true, mode: 0o700 });
  await fs.writeFile(path.join(directory, `${storageKey}.enc`), encryptedFile, { flag: 'wx', mode: 0o600 });
  return { storageKey };
}

export async function readGovernmentProof(storageKey: string): Promise<Buffer> {
  const key = getEncryptionKey();
  if (!/^[\da-f]{32}$/.test(storageKey)) {
    throw new GovernmentProofError('Invalid government proof reference.', 400);
  }

  const encryptedFile = await fs.readFile(path.join(getStorageDirectory(), `${storageKey}.enc`));
  if (encryptedFile.length < 32 || !encryptedFile.subarray(0, 4).equals(STORAGE_MAGIC)) {
    throw new GovernmentProofError('The stored government proof is invalid.', 500);
  }

  const iv = encryptedFile.subarray(4, 16);
  const authTag = encryptedFile.subarray(16, 32);
  const ciphertext = encryptedFile.subarray(32);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

export async function deleteGovernmentProof(storageKey: string): Promise<void> {
  if (!/^[\da-f]{32}$/.test(storageKey)) {
    throw new GovernmentProofError('Invalid government proof reference.', 400);
  }
  await fs.rm(path.join(getStorageDirectory(), `${storageKey}.enc`));
}
