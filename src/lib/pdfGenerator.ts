import { jsPDF } from 'jspdf';
import type {
  Coordinates,
  ExtractedKeyframe,
  PipelineBundle,
  TelemetryResponse,
} from '@/lib/types';
import { renderAnnotatedKeyframeDataUrl } from '@/lib/videoProcessor';

export interface PdfExportInput {
  zoneName: string;
  center: Coordinates;
  telemetry: TelemetryResponse;
  frames: ExtractedKeyframe[];
  pipeline: PipelineBundle | null;
}

const PAGE_W = 210;
const MARGIN = 14;
const CONTENT_W = PAGE_W - MARGIN * 2;

function sanitizeAscii(value: string): string {
  return value.replace(/[^\x20-\x7E]/g, ' ').replace(/\s+/g, ' ').trim();
}

function drawSectionHeading(doc: jsPDF, title: string, y: number): number {
  doc.setFillColor(241, 245, 249);
  doc.rect(MARGIN, y, CONTENT_W, 7, 'F');
  doc.setDrawColor(203, 213, 225);
  doc.line(MARGIN, y + 7, MARGIN + CONTENT_W, y + 7);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(sanitizeAscii(title), MARGIN + 2.5, y + 4.8);
  return y + 10.5;
}

function writeWrapped(
  doc: jsPDF,
  text: string,
  x: number,
  y: number,
  maxW: number,
  lineHeight = 4.3
): number {
  const lines = doc.splitTextToSize(sanitizeAscii(text), maxW) as string[];
  doc.text(lines, x, y);
  return y + lines.length * lineHeight;
}

function addPageFooter(doc: jsPDF, pageNum: number, totalPages: number): void {
  doc.setDrawColor(226, 232, 240);
  doc.line(MARGIN, 284, PAGE_W - MARGIN, 284);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'AegisISRO v2 — Multi-Agent Disaster Assessment & Dispatch Brief',
    MARGIN,
    289
  );
  doc.text(`Page ${pageNum} of ${totalPages}`, PAGE_W - MARGIN, 289, {
    align: 'right',
  });
}

/**
 * Generates a crisp 2-page executive PDF situation & dispatch brief.
 * Page 1 covers incident location, live telemetry, visual assessment, and annotated keyframes.
 * Page 2 covers prioritized hubs, coupled rescue orders, shortages, ISRO tasking, and Agent 5 audit.
 */
export async function buildAegisPdfDoc(input: PdfExportInput): Promise<jsPDF> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const { zoneName, center, telemetry, frames, pipeline } = input;
  const vision = pipeline?.vision;
  const geo = pipeline?.geospatial;
  const dispatch = pipeline?.dispatch;
  const isro = pipeline?.isro;
  const audit = pipeline?.audit;

  const weather = geo?.weather ?? telemetry.weather;
  const hubs = geo?.prioritizedHubs ?? telemetry.hubs;

  // === PAGE 1 ===
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, PAGE_W, 24, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(255, 255, 255);
  doc.text('AegisISRO v2 — Incident & Visual Brief', MARGIN, 11);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(
    sanitizeAscii(
      `${zoneName} (${center.lat.toFixed(4)} N, ${center.lon.toFixed(4)} E) | Generated ${new Date().toLocaleString()}`
    ),
    MARGIN,
    18.5
  );

  let y = 31;
  y = drawSectionHeading(doc, '1. Live Atmospheric & Geospatial Baseline', y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(30, 41, 59);
  y = writeWrapped(
    doc,
    `Weather (${weather.source}): ${weather.condition} | Temp ${weather.temperatureC} C | Rain ${weather.precipitationMm} mm | Wind ${weather.windSpeedKmh} km/h | Cloud Cover ${weather.cloudCoverPct}%`,
    MARGIN,
    y,
    CONTENT_W
  );
  y += 1.5;
  y = writeWrapped(
    doc,
    `Hub Directory (${geo?.hubsSource ?? telemetry.hubsSource}): ${hubs.length} verified hubs mapped around incident pin.`,
    MARGIN,
    y,
    CONTENT_W
  );
  y += 4;

  y = drawSectionHeading(doc, '2. Agent 1 — Multimodal Visual Intelligence', y);
  if (!vision) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    y = writeWrapped(
      doc,
      '5-Agent pipeline has not been executed for this session yet. Telemetry baseline exported.',
      MARGIN,
      y,
      CONTENT_W
    );
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(vision.isDisaster ? 2 : 185, vision.isDisaster ? 132 : 28, vision.isDisaster ? 199 : 28);
    const statusLine = vision.isDisaster
      ? `CONFIRMED ${vision.hazardType.toUpperCase()} | Severity: ${vision.severity} | Confidence: ${vision.confidencePct}%`
      : `NON-DISASTER HALT | ${vision.rejectionReason || 'No active hazard detected in media.'}`;
    y = writeWrapped(doc, statusLine, MARGIN, y, CONTENT_W);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(30, 41, 59);
    y += 1;
    y = writeWrapped(
      doc,
      `Metrics: Hazard Coverage ${vision.hazardCoveragePct}% | Exposed People ${vision.exposedPeopleEstimate} | Exposed Vehicles ${vision.exposedVehiclesEstimate} | Avg Motion ${vision.avgMotionScore}/100 | Engine ${vision.engineUsed}`,
      MARGIN,
      y,
      CONTENT_W
    );
    y += 1.5;
    y = writeWrapped(doc, `Summary: ${vision.summary}`, MARGIN, y, CONTENT_W);
    y += 1.5;
    y = writeWrapped(
      doc,
      `Timeline: ${vision.timelineProgression}`,
      MARGIN,
      y,
      CONTENT_W
    );
    y += 1.5;
    y = writeWrapped(
      doc,
      `Immediate Action: ${vision.recommendedImmediateAction}`,
      MARGIN,
      y,
      CONTENT_W
    );
  }

  y += 5;
  y = drawSectionHeading(
    doc,
    '3. Keyframe Evidence with AI 2D Bounding Boxes',
    y
  );

  if (frames.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    writeWrapped(
      doc,
      'No drone photo or video frames uploaded. Zone-level baseline telemetry applied.',
      MARGIN,
      y,
      CONTENT_W
    );
  } else {
    const picked = frames.slice(0, 2);
    const imgW = 86;
    const imgH = 52;
    for (let idx = 0; idx < picked.length; idx += 1) {
      const frame = picked[idx];
      if (!frame) continue;
      const boxList = (vision?.detections ?? []).filter(
        (d) => d.frameIndex === frame.index
      );
      const annotatedUrl = await renderAnnotatedKeyframeDataUrl(
        frame.dataUrl,
        boxList
      );
      const xPos = MARGIN + idx * (imgW + 10);
      if (
        typeof document !== 'undefined' &&
        annotatedUrl.startsWith('data:image/jpeg')
      ) {
        try {
          doc.addImage(annotatedUrl, 'JPEG', xPos, y, imgW, imgH);
        } catch {
          doc.rect(xPos, y, imgW, imgH);
        }
      } else {
        doc.setDrawColor(203, 213, 225);
        doc.rect(xPos, y, imgW, imgH);
        doc.setFontSize(8);
        doc.text(`Keyframe #${frame.index + 1}`, xPos + 4, y + 8);
      }
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(71, 85, 105);
      doc.text(
        `Frame ${frame.index + 1} @ ${frame.timestampSec.toFixed(1)}s | Motion ${frame.motionScore}/100 | Boxes: ${boxList.length}`,
        xPos,
        y + imgH + 5
      );
    }
  }

  addPageFooter(doc, 1, 2);

  // === PAGE 2 ===
  doc.addPage();
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, PAGE_W, 20, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(255, 255, 255);
  doc.text('AegisISRO v2 — Dispatch Plan, ISRO Tasking & Audit', MARGIN, 12.5);

  let y2 = 28;
  y2 = drawSectionHeading(
    doc,
    '4. Prioritized Emergency Hubs & Road ETAs (1.35x Road Factor)',
    y2
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(30, 41, 59);
  for (const hub of hubs.slice(0, 5)) {
    y2 = writeWrapped(
      doc,
      `- ${hub.name} [${hub.category.replace('_', ' ')}] — ${hub.distanceKm.toFixed(1)} km | ETA ~${hub.etaMin} min | Relevance ${hub.relevanceScore}`,
      MARGIN,
      y2,
      CONTENT_W,
      4.1
    );
  }
  y2 += 4;

  y2 = drawSectionHeading(
    doc,
    '5. Agent 3 — Hazard-Coupled Rescue Dispatch Orders & Shortages',
    y2
  );
  if (!dispatch) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    y2 = writeWrapped(
      doc,
      'Run the 5-Agent pipeline to generate hazard-matched dispatch orders.',
      MARGIN,
      y2,
      CONTENT_W
    );
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    y2 = writeWrapped(
      doc,
      `Hazard: ${dispatch.hazardType} | Risk Score: ${dispatch.overallRiskScore}/100 | Priority: ${dispatch.priorityLevel}`,
      MARGIN,
      y2,
      CONTENT_W
    );
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    y2 = writeWrapped(doc, dispatch.commanderBrief, MARGIN, y2 + 1, CONTENT_W);
    y2 += 2;

    if (dispatch.orders.length === 0) {
      y2 = writeWrapped(
        doc,
        'Zero field dispatch orders issued (Non-disaster verification halt or zero demand).',
        MARGIN,
        y2,
        CONTENT_W
      );
    } else {
      for (const order of dispatch.orders) {
        y2 = writeWrapped(
          doc,
          `[${order.orderId}] ${order.unitsAssigned}x ${order.unitType} from ${order.originHubName} (ETA ${order.etaMin}m, ${order.priority}) — ${order.instructions}`,
          MARGIN,
          y2,
          CONTENT_W,
          4
        );
      }
    }

    y2 += 2;
    doc.setFont('helvetica', 'bold');
    doc.text('Resource Shortage Check:', MARGIN, y2);
    y2 += 4.2;
    doc.setFont('helvetica', 'normal');
    if (dispatch.shortages.length === 0) {
      y2 = writeWrapped(
        doc,
        'No deficits detected — current district inventory covers projected demand.',
        MARGIN,
        y2,
        CONTENT_W
      );
    } else {
      for (const s of dispatch.shortages) {
        y2 = writeWrapped(
          doc,
          `SHORTAGE ${s.resourceLabel}: Required ${s.required}, Available ${s.available} (Deficit ${s.deficit}) — ${s.mitigation}`,
          MARGIN,
          y2,
          CONTENT_W
        );
      }
    }
  }

  y2 += 4;
  y2 = drawSectionHeading(
    doc,
    '6. Agent 4 — Dynamic ISRO DMSP Satellite Tasking',
    y2
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(30, 41, 59);
  if (!isro) {
    y2 = writeWrapped(
      doc,
      'Pending pipeline execution for dynamic cloud-gated satellite selection.',
      MARGIN,
      y2,
      CONTENT_W
    );
  } else {
    y2 = writeWrapped(
      doc,
      `Primary: ${isro.primarySatellite} | Backup: ${isro.secondarySatellite} | Mode: ${isro.sensorMode} | Cloud Cover: ${isro.cloudCoverPct}% | Swath: ${isro.swathPriorityKm2} km2`,
      MARGIN,
      y2,
      CONTENT_W
    );
    y2 = writeWrapped(doc, isro.taskingRationale, MARGIN, y2 + 1, CONTENT_W);
  }

  y2 += 4;
  y2 = drawSectionHeading(
    doc,
    '7. Agent 5 — Hallucination & Cross-Agent Grounding Audit',
    y2
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  if (!audit) {
    writeWrapped(
      doc,
      'Pending pipeline execution for mathematical grounding verification.',
      MARGIN,
      y2,
      CONTENT_W
    );
  } else {
    doc.setFont('helvetica', 'bold');
    y2 = writeWrapped(
      doc,
      `Verdict: ${audit.auditorVerdict} | Grounding Score: ${audit.groundedScorePct}%`,
      MARGIN,
      y2,
      CONTENT_W
    );
    doc.setFont('helvetica', 'normal');
    y2 = writeWrapped(doc, audit.summary, MARGIN, y2 + 1, CONTENT_W);
    for (const chk of audit.consistencyChecks) {
      y2 = writeWrapped(
        doc,
        `${chk.passed ? '[PASS]' : '[FAIL]'} ${chk.checkName}: ${chk.detail}`,
        MARGIN,
        y2,
        CONTENT_W,
        4
      );
    }
  }

  addPageFooter(doc, 2, 2);
  return doc;
}

/** Builds and triggers browser download of the 2-page AegisISRO v2 PDF brief. */
export async function downloadAegisPdf(input: PdfExportInput): Promise<void> {
  const doc = await buildAegisPdfDoc(input);
  const slug = input.zoneName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);
  doc.save(`aegis-isro-v2-${slug || 'incident'}-brief.pdf`);
}
