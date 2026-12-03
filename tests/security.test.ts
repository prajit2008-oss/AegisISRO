import { describe, expect, it } from 'vitest';
import {
  coordinatesQuerySchema,
  routePostBodySchema,
  sanitizeText,
  SlidingWindowRateLimiter,
  validateBase64ImageSize,
  validateUploadedFileMeta,
} from '@/lib/security';

describe('Security Validation & Rate Limiting', () => {
  it('rejects out-of-range coordinates and validates route POST payloads', () => {
    expect(
      coordinatesQuerySchema.safeParse({ lat: 95, lon: 80 }).success
    ).toBe(false);
    expect(
      coordinatesQuerySchema.safeParse({ lat: 12.9, lon: 185 }).success
    ).toBe(false);
    expect(
      coordinatesQuerySchema.safeParse({
        lat: 12.9756,
        lon: 80.2207,
        preset: 'chennai-flood-2023',
      }).success
    ).toBe(true);
    expect(
      routePostBodySchema.safeParse({
        origin: { lat: 12.98, lon: 80.22 },
        destination: { lat: 12.97, lon: 80.21 },
      }).success
    ).toBe(true);
    expect(
      routePostBodySchema.safeParse({
        origin: { lat: 99, lon: 80.22 },
        destination: { lat: 12.97, lon: 80.21 },
      }).success
    ).toBe(false);
  });

  it('rejects unsupported upload MIME types, >25MB uploads, and >4MB inline base64 frames', () => {
    const badMime = validateUploadedFileMeta({
      type: 'application/x-msdownload',
      size: 1024,
    });
    expect(badMime.ok).toBe(false);

    const tooBig = validateUploadedFileMeta({
      type: 'image/jpeg',
      size: 26 * 1024 * 1024,
    });
    expect(tooBig.ok).toBe(false);

    const valid = validateUploadedFileMeta({
      type: 'image/png',
      size: 512_000,
    });
    expect(valid.ok).toBe(true);

    const mp4EmptyMime = validateUploadedFileMeta({
      type: '',
      size: 2_000_000,
      name: 'uav_flood.mp4',
    });
    expect(mp4EmptyMime.ok).toBe(true);

    const badExt = validateUploadedFileMeta({
      type: '',
      size: 2048,
      name: 'payload.exe',
    });
    expect(badExt.ok).toBe(false);

    const validBase64 = validateBase64ImageSize('data:image/jpeg;base64,/9j/4AAQ');
    expect(validBase64.ok).toBe(true);

    const oversizedBase64 = validateBase64ImageSize('A'.repeat(6_000_000));
    expect(oversizedBase64.ok).toBe(false);
  });

  it('strips HTML/XSS tags and control characters from user text', () => {
    const cleaned = sanitizeText('<script>alert(1)</script>Chennai\u0007 Basin');
    expect(cleaned).toBe('alert(1)Chennai  Basin');
    expect(cleaned).not.toContain('<script>');
  });

  it('enforces sliding-window 30 req/min rate limit per IP', () => {
    const limiter = new SlidingWindowRateLimiter(30, 60_000);
    const t0 = 1_700_000_000_000;

    for (let i = 0; i < 30; i++) {
      const res = limiter.check('10.0.0.42', t0 + i * 100);
      expect(res.allowed).toBe(true);
    }

    const blocked = limiter.check('10.0.0.42', t0 + 4000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBeGreaterThan(0);

    // Different IP still allowed
    const otherIp = limiter.check('10.0.0.99', t0 + 4000);
    expect(otherIp.allowed).toBe(true);
  });
});
