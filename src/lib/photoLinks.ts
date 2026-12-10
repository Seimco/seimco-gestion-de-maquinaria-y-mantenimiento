/**
 * Server-only: photos are stored as data URLs in the database. Instead of
 * embedding them in every JSON response, the API returns short signed links
 * (/api/photo/...) that browsers and the CDN cache as normal images.
 */
import crypto from 'node:crypto';
import { getSigningSecret } from './session.ts';

function sign(kind: 'e' | 'i', id: number, version = ''): string {
  return crypto
    .createHmac('sha256', getSigningSecret())
    .update(`${kind}:${id}:${version}`)
    .digest('base64url')
    .slice(0, 22);
}

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

export function md5(value: string): string {
  return crypto.createHash('md5').update(value, 'utf8').digest('hex');
}

/** Link for an equipment photo; `version` (md5 of the data) changes when the photo changes. */
export function equipmentPhotoPath(id: number, version: string): string {
  return `/api/photo/e/${id}/${version}/${sign('e', id, version)}`;
}

export function interventionPhotoPath(id: number): string {
  return `/api/photo/i/${id}/${sign('i', id)}`;
}

/** Stored value -> value sent to the browser (data URLs become links; other URLs pass through). */
export function publicEquipmentPhoto(id: number, stored?: string | null): string {
  const v = stored || '';
  return v.startsWith('data:') ? equipmentPhotoPath(id, md5(v)) : v;
}

export function verifyEquipmentPhoto(id: number, version: string, sig: string): boolean {
  return safeEqual(sig, sign('e', id, version));
}

export function verifyInterventionPhoto(id: number, sig: string): boolean {
  return safeEqual(sig, sign('i', id));
}

const EQUIPMENT_LINK = /^\/api\/photo\/e\/\d+\//;
const INTERVENTION_LINK = /^\/api\/photo\/i\/(\d+)\/([\w-]+)$/;

/** True when the browser sent back the link it received (photo unchanged). */
export function isEquipmentPhotoLink(value?: string | null): boolean {
  return EQUIPMENT_LINK.test(value || '');
}

/** Photo id from a valid intervention photo link, or null. */
export function interventionPhotoIdFromLink(value?: string | null): number | null {
  const m = INTERVENTION_LINK.exec(value || '');
  if (!m) return null;
  const id = Number(m[1]);
  return verifyInterventionPhoto(id, m[2]) ? id : null;
}

/** Decodes a data URL into bytes and content type. */
export function decodeDataUrl(value: string): { type: string; body: Buffer } | null {
  const m = /^data:(image\/(?:png|jpeg|jpg|webp));base64,(.+)$/i.exec(value);
  if (!m) return null;
  return { type: m[1].toLowerCase().replace('image/jpg', 'image/jpeg'), body: Buffer.from(m[2], 'base64') };
}
