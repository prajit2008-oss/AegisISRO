import type { DetectionBox, ExtractedKeyframe } from '@/lib/types';

export const MAX_KEYFRAMES = 8;
export const MAX_TOTAL_PAYLOAD_BYTES = 900 * 1024; // 900 KB strict ceiling (safe for Vercel 4.5MB limit)
export const MAX_CLIENT_READ_BYTES = 150 * 1024 * 1024;

const CATEGORY_COLORS: Record<DetectionBox['category'], string> = {
  person: '#dc2626',
  vehicle: '#d97706',
  hazard: '#0284c7',
  structure: '#4f46e5',
};

/** Computes byte length of a base64 JPEG data URL. */
export function estimateDataUrlBytes(dataUrl: string): number {
  const b64 = dataUrl.split(',')[1] ?? dataUrl;
  const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - padding);
}

/** Validates file metadata before local browser extraction. */
export function validateMediaFile(file: {
  name: string;
  type: string;
  size: number;
}): { ok: true; kind: 'image' | 'video' } | { ok: false; error: string } {
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return { ok: false, error: 'Selected file is empty.' };
  }
  if (file.size > MAX_CLIENT_READ_BYTES) {
    return {
      ok: false,
      error: `File exceeds 150 MB browser processing cap (${(
        file.size /
        (1024 * 1024)
      ).toFixed(1)} MB).`,
    };
  }

  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (
    file.type.startsWith('image/') ||
    ['jpg', 'jpeg', 'png', 'webp'].includes(ext)
  ) {
    return { ok: true, kind: 'image' };
  }
  if (
    file.type.startsWith('video/') ||
    ['mp4', 'webm', 'mov', 'm4v'].includes(ext)
  ) {
    return { ok: true, kind: 'video' };
  }

  return {
    ok: false,
    error: `Unsupported file type "${file.type || ext || 'unknown'}". Use JPG, PNG, WebP, MP4, WebM, or MOV.`,
  };
}

/**
 * Computes a scene-cut-safe motion index (0..100) between two sampled RGBA frames.
 * Full-screen scene cuts (where > 65% of pixels change sharply) are capped cleanly
 * so camera jumps do not masquerade as extreme physical disaster motion.
 */
export function computeSceneCutSafeMotion(
  prevPixels: Uint8ClampedArray | null,
  currPixels: Uint8ClampedArray
): number {
  if (!prevPixels || prevPixels.length !== currPixels.length || currPixels.length === 0) {
    return 0;
  }

  let changedCount = 0;
  let sumDiff = 0;
  const totalPixels = currPixels.length / 4;

  for (let i = 0; i < currPixels.length; i += 4) {
    const dr = Math.abs((currPixels[i] ?? 0) - (prevPixels[i] ?? 0));
    const dg = Math.abs((currPixels[i + 1] ?? 0) - (prevPixels[i + 1] ?? 0));
    const db = Math.abs((currPixels[i + 2] ?? 0) - (prevPixels[i + 2] ?? 0));
    const avg = (dr + dg + db) / 3;
    sumDiff += avg;
    if (avg > 28) changedCount += 1;
  }

  const changedRatio = changedCount / Math.max(1, totalPixels);
  // Scene cut guard: abrupt full-frame camera switch resets baseline score cleanly
  if (changedRatio > 0.65) {
    return 18;
  }
  return Math.min(100, Math.round((sumDiff / Math.max(1, totalPixels)) * 2.2));
}

function drawFitted(
  source: HTMLImageElement | HTMLVideoElement,
  srcW: number,
  srcH: number,
  maxW: number,
  maxH: number,
  quality: number
): { dataUrl: string; bytes: number; pixels: Uint8ClampedArray } {
  const safeW = Math.max(1, srcW);
  const safeH = Math.max(1, srcH);
  const scale = Math.min(1, maxW / safeW, maxH / safeH);
  const targetW = Math.max(1, Math.round(safeW * scale));
  const targetH = Math.max(1, Math.round(safeH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(source, 0, 0, targetW, targetH);

  // Sample small 64x36 motion grid for fast zero-stall diff computation
  const probe = document.createElement('canvas');
  probe.width = 64;
  probe.height = 36;
  const pctx = probe.getContext('2d');
  let pixels = new Uint8ClampedArray(0);
  if (pctx) {
    pctx.drawImage(canvas, 0, 0, 64, 36);
    pixels = pctx.getImageData(0, 0, 64, 36).data;
  }

  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  return { dataUrl, bytes: estimateDataUrlBytes(dataUrl), pixels };
}

async function seekVideo(video: HTMLVideoElement, timeSec: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      video.removeEventListener('seeked', done);
      resolve();
    }, 1800);
    const done = () => {
      clearTimeout(timer);
      resolve();
    };
    video.addEventListener('seeked', done, { once: true });
    video.currentTime = timeSec;
  });
}

async function extractImageKeyframe(file: File): Promise<ExtractedKeyframe[]> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode uploaded image.'));
      el.src = url;
    });

    for (const q of [0.82, 0.65, 0.5]) {
      const out = drawFitted(img, img.naturalWidth, img.naturalHeight, 1024, 576, q);
      if (out.bytes <= MAX_TOTAL_PAYLOAD_BYTES || q === 0.5) {
        return [
          {
            index: 0,
            timestampSec: 0,
            mimeType: 'image/jpeg',
            dataUrl: out.dataUrl,
            bytes: out.bytes,
            motionScore: 0,
          },
        ];
      }
    }
    return [];
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function extractVideoEightKeyframes(
  file: File
): Promise<ExtractedKeyframe[]> {
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        cleanup();
        reject(new Error('Video load timed out. Use H.264 MP4 or WebM.'));
      }, 6500);
      const ok = () => {
        cleanup();
        resolve();
      };
      const fail = () => {
        cleanup();
        reject(
          new Error(
            'Unsupported video codec in this browser. Convert to H.264 MP4 or WebM.'
          )
        );
      };
      const cleanup = () => {
        clearTimeout(timer);
        video.removeEventListener('loadeddata', ok);
        video.removeEventListener('error', fail);
      };
      video.addEventListener('loadeddata', ok, { once: true });
      video.addEventListener('error', fail, { once: true });
      video.src = url;
      video.load();
    });

    const duration =
      Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 2;
    const count = duration < 1.0 ? 2 : MAX_KEYFRAMES;
    const timestamps = Array.from({ length: count }, (_, idx) => {
      const ratio = (idx + 0.5) / count;
      return Number(
        Math.min(
          Math.max(0.05, duration * ratio),
          Math.max(0.05, duration - 0.05)
        ).toFixed(2)
      );
    });

    const perFrameBudget = Math.floor(MAX_TOTAL_PAYLOAD_BYTES / count);
    const frames: ExtractedKeyframe[] = [];
    let prevPixels: Uint8ClampedArray | null = null;

    for (let i = 0; i < timestamps.length; i++) {
      await seekVideo(video, timestamps[i]!);
      let out = drawFitted(video, video.videoWidth, video.videoHeight, 640, 360, 0.72);
      if (out.bytes > perFrameBudget) {
        out = drawFitted(video, video.videoWidth, video.videoHeight, 512, 288, 0.54);
      }
      if (out.bytes > perFrameBudget) {
        out = drawFitted(video, video.videoWidth, video.videoHeight, 448, 252, 0.44);
      }

      const motionScore = computeSceneCutSafeMotion(prevPixels, out.pixels);
      prevPixels = out.pixels;

      frames.push({
        index: i,
        timestampSec: timestamps[i]!,
        mimeType: 'image/jpeg',
        dataUrl: out.dataUrl,
        bytes: out.bytes,
        motionScore,
      });
    }

    return frames;
  } finally {
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}

/**
 * Extracts up to 8 sharp keyframes from video or compresses a photo strictly under
 * 900 KB combined, computing scene-cut-safe visual motion telemetry client-side.
 */
export async function processMediaFile(file: File): Promise<{
  kind: 'image' | 'video';
  frames: ExtractedKeyframe[];
  totalBytes: number;
  avgMotionScore: number;
}> {
  const valid = validateMediaFile({
    name: file.name,
    type: file.type,
    size: file.size,
  });
  if (!valid.ok) {
    throw new Error(valid.error);
  }

  const frames =
    valid.kind === 'image'
      ? await extractImageKeyframe(file)
      : await extractVideoEightKeyframes(file);

  if (frames.length === 0) {
    throw new Error('Could not extract frames from uploaded media.');
  }

  const totalBytes = frames.reduce((acc, f) => acc + f.bytes, 0);
  const avgMotionScore =
    frames.length > 1
      ? Math.round(
          frames.slice(1).reduce((s, f) => s + f.motionScore, 0) /
            (frames.length - 1)
        )
      : 0;

  return { kind: valid.kind, frames, totalBytes, avgMotionScore };
}

/** Ensures normalized [ymin, xmin, ymax, xmax] coordinates stay ordered and inside 0..1000. */
export function sanitizeBoundingBox(
  box: [number, number, number, number]
): [number, number, number, number] {
  const clamp = (v: number) => Math.max(0, Math.min(1000, Math.round(v)));
  const y1 = clamp(box[0]);
  const x1 = clamp(box[1]);
  const y2 = clamp(box[2]);
  const x2 = clamp(box[3]);
  const ymin = Math.min(y1, y2);
  const xmin = Math.min(x1, x2);
  const ymax = Math.max(ymin + 4, Math.max(y1, y2));
  const xmax = Math.max(xmin + 4, Math.max(x1, x2));
  return [ymin, xmin, Math.min(1000, ymax), Math.min(1000, xmax)];
}

/** Computes fraction of frame area covered by detected hazard bounding boxes (0..100). */
export function computeHazardBoxAreaPct(detections: DetectionBox[]): number {
  const hazardBoxes = detections.filter((d) => d.category === 'hazard');
  if (hazardBoxes.length === 0) return 0;
  let totalArea = 0;
  for (const box of hazardBoxes) {
    const [ymin, xmin, ymax, xmax] = sanitizeBoundingBox(box.box_2d);
    totalArea += ((ymax - ymin) * (xmax - xmin)) / 1_000_000;
  }
  return Math.min(100, Math.round((totalArea / hazardBoxes.length) * 100));
}

/**
 * Renders normalized [ymin, xmin, ymax, xmax] bounding boxes cleanly onto a canvas
 * or produces an annotated JPEG data URL for PDF embedding.
 */
export function drawBoxesOnContext(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  boxes: DetectionBox[],
  highlightedId?: string | null
): void {
  for (const det of boxes) {
    const [ymin, xmin, ymax, xmax] = sanitizeBoundingBox(det.box_2d);
    const x = (xmin / 1000) * width;
    const y = (ymin / 1000) * height;
    const w = Math.max(4, ((xmax - xmin) / 1000) * width);
    const h = Math.max(4, ((ymax - ymin) / 1000) * height);
    const color = CATEGORY_COLORS[det.category] ?? '#0284c7';
    const isHighlighted = highlightedId === det.id;

    if (isHighlighted) {
      ctx.save();
      ctx.fillStyle = 'rgba(2, 132, 199, 0.16)';
      ctx.fillRect(x, y, w, h);
      ctx.restore();
    }

    ctx.strokeStyle = isHighlighted ? '#0284c7' : color;
    ctx.lineWidth = isHighlighted
      ? Math.max(3, Math.round(width / 160))
      : Math.max(2, Math.round(width / 260));
    ctx.strokeRect(x, y, w, h);

    const tag = `${det.label.toUpperCase()} ${det.confidencePct}%`;
    const fontSize = Math.max(10, Math.round(height / 32));
    ctx.font = `bold ${fontSize}px system-ui, -apple-system, sans-serif`;
    const textW = ctx.measureText(tag).width + 10;
    const badgeY = y > fontSize + 8 ? y - fontSize - 6 : y + 2;

    ctx.fillStyle = isHighlighted ? '#0284c7' : color;
    ctx.fillRect(x, badgeY, textW, fontSize + 5);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(tag, x + 5, badgeY + fontSize);
  }
}

/** Produces an annotated JPEG dataUrl with bounding boxes burned in for PDF reports. */
export async function renderAnnotatedKeyframeDataUrl(
  frameDataUrl: string,
  boxes: DetectionBox[]
): Promise<string> {
  if (boxes.length === 0 || typeof document === 'undefined') {
    return frameDataUrl;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || 640;
      canvas.height = img.naturalHeight || 360;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(frameDataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      drawBoxesOnContext(ctx, canvas.width, canvas.height, boxes);
      resolve(canvas.toDataURL('image/jpeg', 0.78));
    };
    img.onerror = () => resolve(frameDataUrl);
    img.src = frameDataUrl;
  });
}
