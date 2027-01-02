import { uploadBytesResumable, type StorageReference, type UploadMetadata, type UploadTaskSnapshot } from 'firebase/storage';
import { orLost } from './orLost';

/** The ONE way a file goes up to Storage from a browser (#stalled-uploads): `onProgress` is told 0 to 1, and a lost connection is an error within about 30 seconds (orLost.ts). */
export function putFile(to: StorageReference, file: Blob | Uint8Array, meta?: UploadMetadata, onProgress?: (done: number) => void): Promise<UploadTaskSnapshot> {
  const task = uploadBytesResumable(to, file, meta);
  let sent = 0;
  task.on('state_changed', s => { sent = s.bytesTransferred; onProgress?.(s.totalBytes ? sent / s.totalBytes : 0); });
  return orLost(new Promise<UploadTaskSnapshot>((ok, no) => { task.then(ok, no); }), () => sent, () => { task.cancel(); });
}
