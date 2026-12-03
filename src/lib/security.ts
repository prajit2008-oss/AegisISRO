import { z } from 'zod';

export const ALLOWED_MEDIA_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/x-m4v',
]);

const ALLOWED_MEDIA_EXTENSIONS = new Set([
  'jpg',
  'jpeg',
  'png',
  'webp',
  'mp4',
  'webm',
  'mov',
  'm4v',
]);

export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB
export const MAX_UAV_FRAME_BYTES = 4 * 1024 * 1024; // 4 MB

/**
 * Strips HTML angle brackets, script-like tags, and ASCII control characters
 * from user-supplied text fields before forwarding to prompts or responses.
 */
export function sanitizeText(input: string, maxLength = 500): string {
  return input
    .replace(/<[^>]*>/g, '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .trim()
    .slice(0, maxLength);
}

export const coordinatesQuerySchema = z.object({
  lat: z.coerce.number().finite().min(-90).max(90),
  lon: z.coerce.number().finite().min(-180).max(180),
  preset: z
    .string()
    .trim()
    .max(80)
    .regex(/^[a-zA-Z0-9._-]+$/)
    .optional(),
  scenarioId: z
    .string()
    .trim()
    .max(80)
    .regex(/^[a-zA-Z0-9._-]+$/)
    .optional(),
  hazardType: z
    .enum(['Flood', 'Landslide', 'Cyclone', 'Earthquake', 'Wildfire', 'Storm'])
    .optional(),
  name: z.string().trim().max(160).optional(),
  preDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  postDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

export const routeQuerySchema = z.object({
  fromLat: z.coerce.number().finite().min(-90).max(90),
  fromLon: z.coerce.number().finite().min(-180).max(180),
  toLat: z.coerce.number().finite().min(-90).max(90),
  toLon: z.coerce.number().finite().min(-180).max(180),
  hazardType: z
    .enum(['Flood', 'Landslide', 'Cyclone', 'Earthquake', 'Wildfire', 'Storm'])
    .optional(),
});

export const routePostBodySchema = z.object({
  origin: z.object({
    lat: z.number().finite().min(-90).max(90),
    lon: z.number().finite().min(-180).max(180),
  }),
  destination: z.object({
    lat: z.number().finite().min(-90).max(90),
    lon: z.number().finite().min(-180).max(180),
  }),
  hazardType: z
    .enum(['Flood', 'Landslide', 'Cyclone', 'Earthquake', 'Wildfire', 'Storm'])
    .optional(),
});

/**
 * Validates decoded size of an inline base64 UAV camera frame (<= 4 MB).
 */
export function validateBase64ImageSize(
  base64Data: string,
  maxBytes = MAX_UAV_FRAME_BYTES
): { ok: true; approxBytes: number } | { ok: false; error: string } {
  const clean = base64Data.replace(/^data:[^;]+;base64,/, '').trim();
  if (!clean) {
    return { ok: false, error: 'Base64 UAV frame payload is empty.' };
  }
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  const approxBytes = Math.floor((clean.length * 3) / 4) - padding;
  if (approxBytes > maxBytes) {
    return {
      ok: false,
      error: `UAV frame image exceeds 4 MB limit (${(approxBytes / (1024 * 1024)).toFixed(2)} MB).`,
    };
  }
  return { ok: true, approxBytes };
}

/**
 * Validates client upload metadata against allowed media MIME types (with safe
 * extension fallback when browsers omit MIME type on `.mp4`/`.mov`) and <= 25 MB limit.
 */
export function validateUploadedFileMeta(file: {
  type: string;
  size: number;
  name?: string;
}): { ok: true } | { ok: false; error: string } {
  const ext = file.name?.split('.').pop()?.toLowerCase() ?? '';
  const hasAllowedMime = file.type.length > 0 && ALLOWED_MEDIA_MIME_TYPES.has(file.type);
  const hasAllowedExt = file.type.length === 0 && ALLOWED_MEDIA_EXTENSIONS.has(ext);

  if (!hasAllowedMime && !hasAllowedExt) {
    return {
      ok: false,
      error: `Unsupported file format "${file.type || ext || 'unknown'}". Allowed: MP4, WebM, MOV videos or JPG, PNG, WebP images.`,
    };
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return { ok: false, error: 'Uploaded file is empty.' };
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return {
      ok: false,
      error: `File exceeds maximum allowed size of 25 MB (${(
        file.size /
        (1024 * 1024)
      ).toFixed(2)} MB).`,
    };
  }
  return { ok: true };
}

export const detectionRecordSchema = z.object({
  id: z.string().min(1).max(64),
  object_class: z.enum(['person', 'vehicle', 'building', 'boat', 'other']),
  raw_label: z.string().min(1).max(80),
  confidence: z.number().min(0).max(1),
  bbox_px: z.tuple([
    z.number().finite(),
    z.number().finite(),
    z.number().nonnegative().finite(),
    z.number().nonnegative().finite(),
  ]),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  altitude_m: z.number().finite(),
  positional_error_m: z.number().nonnegative().finite(),
  damage_severity: z.enum(['Low', 'Moderate', 'Severe', 'Critical']),
  source: z.enum(['mediapipe-edge-upload', 'mediapipe-edge-harness']),
  timestamp: z.string().min(10).max(64),
});

export const resourceInventorySchema = z.object({
  rescueBoats: z.number().int().min(0).max(200),
  ambulances: z.number().int().min(0).max(200),
  reconUavs: z.number().int().min(0).max(200),
  medicalTeams: z.number().int().min(0).max(200),
  reliefKits: z.number().int().min(0).max(50000),
});

export const geoJsonPolygonSchema = z.object({
  type: z.literal('Feature'),
  properties: z.record(z.union([z.string(), z.number(), z.boolean()])),
  geometry: z.object({
    type: z.literal('Polygon'),
    coordinates: z.array(z.array(z.array(z.number().finite()))),
  }),
});

export const gisContextSchema = z.object({
  scenarioId: z.string().min(1).max(120),
  name: z.string().min(1).max(200),
  hazardType: z.enum([
    'Flood',
    'Landslide',
    'Cyclone',
    'Earthquake',
    'Wildfire',
    'Storm',
  ]),
  center: z.object({
    lat: z.number().min(-90).max(90),
    lon: z.number().min(-180).max(180),
  }),
  preDate: z.string().max(32),
  postDate: z.string().max(32),
  elevationM: z.number().nullable(),
  elevationSource: z.string().max(160),
  hydrology: z.object({
    currentDischargeM3s: z.number().nullable(),
    meanDischargeM3s: z.number().nullable(),
    maxDischargeM3s: z.number().nullable(),
    dischargeRatio: z.number().nullable(),
    source: z.string().max(160),
  }),
  weather: z.object({
    temperatureC: z.number().nullable(),
    currentPrecipitationMm: z.number().nullable(),
    windSpeedKmh: z.number().nullable(),
    sevenDayRainMm: z.number().nullable(),
    source: z.string().max(160),
  }),
  facilities: z.array(
    z.object({
      id: z.string().max(80),
      name: z.string().max(200),
      type: z.enum(['hospital', 'clinic', 'fire_station', 'police', 'shelter']),
      lat: z.number().min(-90).max(90),
      lon: z.number().min(-180).max(180),
      distance_km: z.number().nonnegative(),
      source: z.string().max(160),
    })
  ),
  facilitiesSource: z.string().max(160),
  floodPolygon: geoJsonPolygonSchema.nullable(),
  earthquakeMeta: z
    .object({
      magnitude: z.number(),
      depthKm: z.number(),
      place: z.string().max(200),
      sourceUrl: z.string().max(400),
    })
    .optional(),
  populationDensityNote: z.string().max(500),
  sources: z.array(z.string().max(160)),
  fetchedAt: z.string().max(64),
});

export const routeItemSchema = z.object({
  origin: z.object({
    lat: z.number().min(-90).max(90),
    lon: z.number().min(-180).max(180),
    name: z.string().max(200).optional(),
  }),
  destination: z.object({
    lat: z.number().min(-90).max(90),
    lon: z.number().min(-180).max(180),
    name: z.string().max(200).optional(),
  }),
  distanceKm: z.number().nonnegative(),
  etaMin: z.number().nonnegative(),
  geometry: z.object({
    type: z.literal('LineString'),
    coordinates: z.array(z.tuple([z.number().finite(), z.number().finite()])),
  }),
  provider: z.enum(['OSRM Public Router', 'Geodesic Fallback (OSRM Busy)']),
  intersectsFlood: z.boolean(),
});

/**
 * In-memory sliding-window rate limiter (30 requests/minute per IP).
 */
export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, number[]>();

  constructor(
    private readonly maxRequests = 30,
    private readonly windowMs = 60_000
  ) {}

  check(ip: string, now = Date.now()): {
    allowed: boolean;
    remaining: number;
    retryAfterSec: number;
  } {
    const key = ip || 'unknown';
    const cutoff = now - this.windowMs;
    const timestamps = (this.buckets.get(key) ?? []).filter((t) => t > cutoff);

    if (timestamps.length >= this.maxRequests) {
      const oldest = timestamps[0] ?? now;
      const retryAfterSec = Math.max(
        1,
        Math.ceil((oldest + this.windowMs - now) / 1000)
      );
      this.buckets.set(key, timestamps);
      return { allowed: false, remaining: 0, retryAfterSec };
    }

    timestamps.push(now);
    this.buckets.set(key, timestamps);
    return {
      allowed: true,
      remaining: this.maxRequests - timestamps.length,
      retryAfterSec: 0,
    };
  }

  reset(): void {
    this.buckets.clear();
  }
}

export const agentRateLimiter = new SlidingWindowRateLimiter(30, 60_000);

/**
 * Extracts best-effort client IP address from reverse-proxy headers.
 */
export function getClientIp(headers: Headers): string {
  const forwarded = headers.get('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0]?.trim() || 'unknown';
  }
  return headers.get('x-real-ip') || '127.0.0.1';
}
