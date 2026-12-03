import type { ExtractedFrame } from '@/types/aegis';

export const MAX_TOTAL_FRAMES_BYTES = 350 * 1024; // 350 KB strict Vercel-safe ceiling
export const MAX_CLIENT_FILE_BYTES = 100 * 1024 * 1024; // 100 MB client-side local read cap
export const MAX_KEYFRAMES = 4;

const ALLOWED_EXTENSIONS = new Set([
  'jpg',
  'jpeg',
  'png',
  'webp',
  'mp4',
  'webm',
  'mov',
  'm4v',
]);

/** Estimates decoded binary byte count from a `data:image/jpeg;base64,...` URL. */
export function estimateDataUrlBytes(dataUrl: string): number {
  const b64 = dataUrl.split(',')[1] ?? dataUrl;
  const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - padding);
}

/** Validates uploaded file metadata before client-side canvas frame extraction. */
export function validateClientMediaFile(file: {
  name: string;
  type: string;
  size: number;
}): { ok: true; kind: 'image' | 'video' } | { ok: false; error: string } {
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return { ok: false, error: 'Selected file is empty.' };
  }
  if (file.size > MAX_CLIENT_FILE_BYTES) {
    return {
      ok: false,
      error: `File exceeds 100 MB local processing cap (${(
        file.size /
        (1024 * 1024)
      ).toFixed(1)} MB).`,
    };
  }

  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const isImage =
    file.type.startsWith('image/') ||
    ['jpg', 'jpeg', 'png', 'webp'].includes(ext);
  const isVideo =
    file.type.startsWith('video/') ||
    ['mp4', 'webm', 'mov', 'm4v'].includes(ext);

  if (isImage) return { ok: true, kind: 'image' };
  if (isVideo) return { ok: true, kind: 'video' };

  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return {
      ok: false,
      error: `Unsupported file type "${file.type || ext || 'unknown'}". Use JPG, PNG, WebP, MP4, WebM, or MOV.`,
    };
  }
  return { ok: true, kind: 'video' };
}

function drawFittedCanvas(
  source: HTMLImageElement | HTMLVideoElement,
  srcW: number,
  srcH: number,
  maxWidth: number,
  maxHeight: number,
  quality: number
): { dataUrl: string; bytes: number } {
  const safeW = Math.max(1, srcW);
  const safeH = Math.max(1, srcH);
  const scale = Math.min(1, maxWidth / safeW, maxHeight / safeH);
  const targetW = Math.max(1, Math.round(safeW * scale));
  const targetH = Math.max(1, Math.round(safeH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D canvas rendering is unavailable in this browser.');
  }
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(source, 0, 0, targetW, targetH);

  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  return { dataUrl, bytes: estimateDataUrlBytes(dataUrl) };
}

async function extractImageFrame(file: File): Promise<ExtractedFrame[]> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () =>
        reject(new Error('Could not decode uploaded image file.'));
      el.src = objectUrl;
    });

    for (const quality of [0.78, 0.62, 0.45]) {
      const { dataUrl, bytes } = drawFittedCanvas(
        img,
        img.naturalWidth,
        img.naturalHeight,
        960,
        540,
        quality
      );
      if (bytes <= MAX_TOTAL_FRAMES_BYTES || quality === 0.45) {
        return [
          {
            index: 0,
            timestampSec: 0,
            mimeType: 'image/jpeg',
            dataUrl,
            bytes,
          },
        ];
      }
    }
    return [];
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function seekVideoTo(
  video: HTMLVideoElement,
  targetSec: number
): Promise<void> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      cleanup();
      resolve(); // Still capture current frame if seek event stalls
    }, 2000);

    const onSeeked = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error('Video frame seek failed cleanly.'));
    };
    const cleanup = () => {
      clearTimeout(timeout);
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('error', onError);
    };

    video.addEventListener('seeked', onSeeked, { once: true });
    video.addEventListener('error', onError, { once: true });
    video.currentTime = targetSec;
  });
}

async function extractVideoKeyframes(file: File): Promise<ExtractedFrame[]> {
  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        cleanup();
        reject(
          new Error(
            'Timed out loading video metadata. Try standard H.264 MP4 or WebM.'
          )
        );
      }, 6000);

      const onLoaded = () => {
        cleanup();
        resolve();
      };
      const onError = () => {
        cleanup();
        reject(
          new Error(
            'Browser could not decode this video format. Please convert to H.264 MP4 or WebM.'
          )
        );
      };
      const cleanup = () => {
        clearTimeout(timer);
        video.removeEventListener('loadeddata', onLoaded);
        video.removeEventListener('error', onError);
      };

      video.addEventListener('loadeddata', onLoaded, { once: true });
      video.addEventListener('error', onError, { once: true });
      video.src = objectUrl;
      video.load();
    });

    const duration =
      Number.isFinite(video.duration) && video.duration > 0
        ? video.duration
        : 1;
    const ratios =
      duration < 1.2 ? [0.1] : [0.08, 0.34, 0.62, 0.88];
    const timestamps = ratios.map((r) =>
      Number(Math.min(Math.max(0.05, duration * r), Math.max(0.05, duration - 0.05)).toFixed(2))
    );

    const perFrameBudget = Math.floor(
      MAX_TOTAL_FRAMES_BYTES / Math.max(1, timestamps.length)
    );
    const frames: ExtractedFrame[] = [];

    for (let i = 0; i < timestamps.length; i++) {
      const t = timestamps[i]!;
      await seekVideoTo(video, t);

      let chosen = drawFittedCanvas(
        video,
        video.videoWidth,
        video.videoHeight,
        640,
        360,
        0.65
      );
      if (chosen.bytes > perFrameBudget) {
        chosen = drawFittedCanvas(
          video,
          video.videoWidth,
          video.videoHeight,
          480,
          270,
          0.5
        );
      }

      frames.push({
        index: i,
        timestampSec: t,
        mimeType: 'image/jpeg',
        dataUrl: chosen.dataUrl,
        bytes: chosen.bytes,
      });
    }

    return frames;
  } finally {
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Extracts <= 4 compressed JPEG keyframes (< 350 KB combined) directly inside the
 * browser from an uploaded photo or video file—never uploading raw video binaries.
 */
export async function extractMediaKeyframes(file: File): Promise<{
  kind: 'image' | 'video';
  frames: ExtractedFrame[];
  totalBytes: number;
}> {
  const valid = validateClientMediaFile({
    name: file.name,
    type: file.type,
    size: file.size,
  });
  if (!valid.ok) {
    throw new Error(valid.error);
  }

  const frames =
    valid.kind === 'image'
      ? await extractImageFrame(file)
      : await extractVideoKeyframes(file);

  if (frames.length === 0) {
    throw new Error('Could not capture any frames from the selected media.');
  }

  const totalBytes = frames.reduce((sum, f) => sum + f.bytes, 0);
  return { kind: valid.kind, frames, totalBytes };
}
