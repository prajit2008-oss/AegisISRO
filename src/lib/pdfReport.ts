import type {
  DetectionRecord,
  PipelineExecutionResult,
  ResourceInventory,
  RouteResult,
  VerifiedGISContext,
} from '@/types/aegis';

export interface PdfReportInput {
  gisContext: VerifiedGISContext;
  detections: DetectionRecord[];
  routes: RouteResult[];
  inventory: ResourceInventory;
  pipeline: PipelineExecutionResult | null;
}

interface PdfLine {
  text: string;
  size: number;
  bold?: boolean;
  color?: [number, number, number];
  spaceBefore?: number;
}

const PAGE_WIDTH = 595.28; // A4 portrait width in pt
const PAGE_HEIGHT = 841.89; // A4 portrait height in pt
const MARGIN_X = 42;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2;
const TOP_Y = 795;
const BOTTOM_Y = 48;

function escapePdfText(raw: string): string {
  // Strip non-printable/non-Latin1 glyphs so Type1 Helvetica renders cleanly
  const ascii = raw
    .replace(/[^\x20-\x7E]/g, (ch) => {
      if (ch === '°') return ' deg';
      if (ch === '±') return '+/-';
      if (ch === '→') return '->';
      if (ch === '•') return '-';
      if (ch === '³') return '3';
      return ' ';
    })
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
  return ascii;
}

function wrapText(text: string, maxChars: number): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ');
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [''];
}

function buildReportLines(input: PdfReportInput): PdfLine[] {
  const { gisContext, detections, routes, inventory, pipeline } = input;
  const lines: PdfLine[] = [];

  const addHeading = (title: string) => {
    lines.push({
      text: title,
      size: 13,
      bold: true,
      color: [0.06, 0.45, 0.56],
      spaceBefore: 10,
    });
  };

  const addBody = (text: string, bold = false) => {
    const wrapped = wrapText(text, bold ? 82 : 88);
    for (const part of wrapped) {
      lines.push({
        text: part,
        size: 10,
        bold,
        color: [0.12, 0.16, 0.24],
      });
    }
  };

  addHeading('1. DISASTER SITUATION SUMMARY');
  addBody(`Incident / Theatre: ${gisContext.name} (${gisContext.hazardType})`, true);
  addBody(
    `Coordinates: ${gisContext.center.lat.toFixed(4)} N, ${gisContext.center.lon.toFixed(4)} E   |   Generated: ${new Date().toISOString().slice(0, 19).replace('T', ' ')} UTC`
  );
  addBody(`Settlement Profile: ${gisContext.populationDensityNote}`);

  addHeading('2. LIVE TELEMETRY & CRITICAL INFRASTRUCTURE');
  const flow =
    gisContext.hydrology.currentDischargeM3s !== null
      ? `${gisContext.hydrology.currentDischargeM3s} m3/s (${gisContext.hydrology.dischargeRatio ?? '-'}x mean)`
      : 'Unavailable';
  const rain =
    gisContext.weather.sevenDayRainMm !== null
      ? `${gisContext.weather.sevenDayRainMm} mm`
      : 'N/A';
  const wind =
    gisContext.weather.windSpeedKmh !== null
      ? `${gisContext.weather.windSpeedKmh} km/h`
      : 'N/A';
  const elev =
    gisContext.elevationM !== null ? `${gisContext.elevationM} m ASL` : 'N/A';

  addBody(`River Flow (GloFAS v4): ${flow}   |   Terrain Elevation: ${elev}`);
  addBody(`7-Day Rainfall: ${rain}   |   Wind Speed: ${wind}`);
  addBody(
    `Mapped Emergency Facilities (8 km): ${gisContext.facilities.length} (${gisContext.facilitiesSource})`
  );

  for (const fac of gisContext.facilities.slice(0, 6)) {
    addBody(
      `- ${fac.name} [${fac.type.replace('_', ' ').toUpperCase()}] - ${fac.distance_km} km away`
    );
  }

  if (routes.length > 0) {
    addHeading('3. EMERGENCY ACCESS ROUTES');
    for (const rt of routes) {
      const status = rt.intersectsFlood
        ? 'CAUTION: Intersects hazard zone'
        : 'Clear corridor';
      addBody(
        `- From ${rt.origin.name ?? 'Staging Hub'}: ${rt.distanceKm} km, ETA ${rt.etaMin} min (${status})`
      );
    }
  }

  addHeading(`4. AERIAL & UAV DETECTIONS (${detections.length})`);
  if (detections.length === 0) {
    addBody('No UAV detections captured in current session.');
  } else {
    for (const det of detections.slice(0, 12)) {
      addBody(
        `- ${det.id} [${det.object_class.toUpperCase()} | ${det.damage_severity}] Conf ${(det.confidence * 100).toFixed(0)}% @ ${det.latitude.toFixed(5)}, ${det.longitude.toFixed(5)} (Err +/-${det.positional_error_m.toFixed(1)}m)`
      );
    }
  }

  addHeading('5. AVAILABLE REGIONAL RESOURCES');
  addBody(
    `Rescue Boats: ${inventory.rescueBoats} | Ambulances: ${inventory.ambulances} | Recon UAVs: ${inventory.reconUavs} | Medical Teams: ${inventory.medicalTeams} | Relief Kits: ${inventory.reliefKits}`
  );

  addHeading('6. AI TRIAGE & EMERGENCY DISPATCH PLAN');
  if (!pipeline) {
    addBody(
      'AI Response Plan has not been executed yet. Click "Run AI Assessment" in the Command Center and re-download this PDF for deployment orders.'
    );
  } else {
    addBody(`Commander Brief: ${pipeline.dispatch.output.mission_commander_brief}`, true);
    addBody(
      `Engine Used: ${pipeline.dispatch.engine} (${pipeline.dispatch.modelUsed}) | Total Time: ${pipeline.totalLatencyMs} ms`
    );

    for (const zone of pipeline.triage.output.priority_zones) {
      addBody(
        `- Zone ${zone.zone_id} (${zone.label}): ${zone.priority_level.toUpperCase()} (${zone.composite_score}/100) - ${zone.explainable_rationale}`
      );
    }

    for (const ord of pipeline.dispatch.output.deployment_orders) {
      addBody(
        `- Order ${ord.order_id}: Deploy ${ord.units_assigned}x ${ord.unit_type} from ${ord.origin_facility} -> ${ord.target_zone_id} (ETA ${ord.route_eta_min} min)`,
        true
      );
      addBody(`  Rationale: ${ord.explainability_why}`);
    }

    if (pipeline.dispatch.output.unmet_resource_gaps.length > 0) {
      addBody(
        `Resource Gaps Flagged: ${pipeline.dispatch.output.unmet_resource_gaps.join('; ')}`,
        true
      );
    }
    addBody(
      `ISRO DMSP Satellite Tasking: ${pipeline.dispatch.output.isro_satellite_tasking_recommendation}`
    );
  }

  return lines;
}

/**
 * Generates a downloadable, multi-page PDF 1.4 Mission Report summarizing live GIS
 * telemetry, UAV detections, triage zones, and AI dispatch orders with zero external deps.
 */
export function buildPdfMissionReport(input: PdfReportInput): Uint8Array {
  const reportLines = buildReportLines(input);
  const pagesContent: string[] = [];

  const startNewPageStream = (pageNumber: number): string[] => {
    const ops: string[] = [];
    // Dark navy top header banner
    ops.push(`0.043 0.067 0.125 rg 0 ${PAGE_HEIGHT - 56} ${PAGE_WIDTH} 56 re f`);
    ops.push(`0.133 0.827 0.933 rg 0 ${PAGE_HEIGHT - 58} ${PAGE_WIDTH} 2 re f`);
    ops.push('BT');
    ops.push(`/F2 15 Tf 0.97 0.98 0.99 rg ${MARGIN_X} ${PAGE_HEIGHT - 30} Td (AEGIS-ISRO MISSION SITUATION REPORT) Tj`);
    ops.push(`/F1 9 Tf 0.58 0.85 0.95 rg 0 -15 Td (Incident Assessment & Emergency Dispatch Summary  |  Page ${pageNumber}) Tj`);
    ops.push('ET');
    return ops;
  };

  let currentOps = startNewPageStream(1);
  let y = PAGE_HEIGHT - 84;
  let pageCount = 1;

  for (const line of reportLines) {
    const stepY = line.size + 4 + (line.spaceBefore ?? 0);
    if (y - stepY < BOTTOM_Y) {
      pagesContent.push(currentOps.join('\n'));
      pageCount += 1;
      currentOps = startNewPageStream(pageCount);
      y = TOP_Y;
    }

    y -= line.spaceBefore ?? 0;
    const [r, g, b] = line.color ?? [0.1, 0.12, 0.16];
    const fontKey = line.bold ? '/F2' : '/F1';

    if (line.spaceBefore && line.spaceBefore >= 10) {
      currentOps.push(
        `0.82 0.86 0.90 RG 0.6 w ${MARGIN_X} ${y + 12} m ${MARGIN_X + CONTENT_WIDTH} ${y + 12} l S`
      );
    }

    currentOps.push(
      `BT ${fontKey} ${line.size} Tf ${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} rg ${MARGIN_X} ${y.toFixed(2)} Td (${escapePdfText(line.text)}) Tj ET`
    );
    y -= line.size + 4;
  }
  pagesContent.push(currentOps.join('\n'));

  // Assemble deterministic PDF 1.4 object table
  const objects: string[] = [];
  const fontRegularObj = 3;
  const fontBoldObj = 4;
  const firstPageObj = 5;

  // Placeholder catalog (1) and pages (2) filled after creating page objects
  objects.push(''); // 1
  objects.push(''); // 2
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'); // 3
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>'); // 4

  const pageIds: number[] = [];
  for (const streamBody of pagesContent) {
    const contentId = firstPageObj + pageIds.length * 2;
    const pageId = contentId + 1;
    pageIds.push(pageId);

    objects.push(
      `<< /Length ${streamBody.length} >>\nstream\n${streamBody}\nendstream`
    );
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 ${fontRegularObj} 0 R /F2 ${fontBoldObj} 0 R >> >> /Contents ${contentId} 0 R >>`
    );
  }

  objects[0] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) {
    pdf += `${String(off).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return new TextEncoder().encode(pdf);
}
