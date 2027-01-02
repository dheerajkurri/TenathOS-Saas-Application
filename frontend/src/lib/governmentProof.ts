import type { GovernmentProofUpload } from '../../../shared/types.ts';
import { apiFetch } from './api.ts';

const MAX_PROOF_BYTES = 5 * 1024 * 1024;

function isAcceptedMimeType(value: string): value is GovernmentProofUpload['mimeType'] {
  return value === 'application/pdf' || value === 'image/jpeg' || value === 'image/png';
}

export function encodeGovernmentProof(file: File): Promise<GovernmentProofUpload> {
  if (file.size === 0 || file.size > MAX_PROOF_BYTES) {
    return Promise.reject(new Error('Choose a non-empty document no larger than 5 MB.'));
  }
  const mimeType = file.type;
  if (!isAcceptedMimeType(mimeType)) {
    return Promise.reject(new Error('Upload a PDF, JPEG, or PNG document.'));
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected document.'));
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('Could not read the selected document.'));
        return;
      }
      const separator = reader.result.indexOf(',');
      if (separator < 0) {
        reject(new Error('Could not encode the selected document.'));
        return;
      }
      resolve({ mimeType, contentBase64: reader.result.slice(separator + 1) });
    };
    reader.readAsDataURL(file);
  });
}

export async function downloadGovernmentProof(path: string): Promise<void> {
  const { mimeType, contentBase64, downloadName } = await apiFetch<{
    mimeType: GovernmentProofUpload['mimeType'];
    contentBase64: string;
    downloadName: string;
  }>(path);

  const binary = atob(contentBase64);
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: mimeType }));
  const link = document.createElement('a');
  link.href = url;
  link.download = downloadName;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
