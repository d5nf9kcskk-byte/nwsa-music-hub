import { ORG } from '../org';

/** Full public address of an in-app path, for the staff Share buttons (#share). */
export function publicLink(path: string): string {
  return `${ORG.publicUrl.replace(/\/$/, '')}${path}`;
}
