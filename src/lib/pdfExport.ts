import { jsPDF } from 'jspdf';
import type {
  DispatchPlan,
  ResourceInventory,
  TelemetryResponse,
  VisualAssessment,
} from '@/types/aegis';

export interface ExecutivePdfInput {
  telemetry: TelemetryResponse;
  assessment: VisualAssessment | null;
  inventory: ResourceInventory;
  dispatchPlan: DispatchPlan | null;
}

/**
 * Generates and builds a crisp 1-2 page executive Situation Report using pure
 * client-side jsPDF (100% reliable on Vercel with zero server binary/font deps).
 */
export function buildExecutivePdfDoc(input: ExecutivePdfInput): jsPDF {
  const { telemetry, assessment, inventory, dispatchPlan } = input;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 15;
  const contentWidth = pageWidth - margin * 2;
  let y = 0;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageHeight - 16) {
      doc.addPage();
      y = 18;
    }
  };

  const addSectionHeader = (title: string) => {
    ensureSpace(14);
    y += 4;
    doc.setFillColor(241, 245, 249);
    doc.rect(margin, y, contentWidth, 7, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    doc.text(title, margin + 2.5, y + 4.9);
    y += 10.5;
  };

  const addWrappedLine = (text: string, bold = false, size = 9.5) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    doc.setTextColor(30, 41, 59);
    const wrapped = doc.splitTextToSize(text, contentWidth - 2) as string[];
    for (const line of wrapped) {
      ensureSpace(5.2);
      doc.text(line, margin + 1, y);
      y += 4.6;
    }
  };

  // Top Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 26, 'F');
  doc.setFillColor(2, 132, 199);
  doc.rect(0, 26, pageWidth, 1.5, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(255, 255, 255);
  doc.text('AegisResponse — Emergency Situation Report', margin, 11.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(186, 230, 253);
  doc.text(
    `District Emergency Operations Brief  |  Generated: ${new Date().toISOString().slice(0, 19).replace('T', ' ')} UTC`,
    margin,
    19
  );

  y = 35;

  // 1. Incident & Weather Summary
  addSectionHeader('1. INCIDENT LOCATION & LIVE CONDITIONS');
  addWrappedLine(`Active Zone: ${telemetry.zoneName}`, true);
  addWrappedLine(
    `Coordinates: ${telemetry.center.lat.toFixed(4)} N, ${telemetry.center.lon.toFixed(4)} E`
  );
  addWrappedLine(
    `Weather: ${telemetry.weather.condition} | Temp: ${telemetry.weather.temperatureC} C | Rain: ${telemetry.weather.precipitationMm} mm | Wind: ${telemetry.weather.windSpeedKmh} km/h (${telemetry.weather.source})`
  );

  // 2. Nearby Emergency Hubs & Routes
  addSectionHeader(`2. NEARBY EMERGENCY HUBS & ACCESS (${telemetry.hubs.length} MAPPED)`);
  if (telemetry.hubs.length === 0) {
    addWrappedLine('No mapped emergency hubs within radius.');
  } else {
    for (const hub of telemetry.hubs.slice(0, 6)) {
      addWrappedLine(
        `- ${hub.name} [${hub.category.replace('_', ' ').toUpperCase()}] — ${hub.distanceKm} km road dist | ETA ${hub.etaMin} min`
      );
    }
  }

  // 3. Visual Intelligence Assessment
  addSectionHeader('3. VISUAL INCIDENT ASSESSMENT');
  if (!assessment) {
    addWrappedLine('No media uploaded or analyzed yet in Visual Intel tab.');
  } else if (!assessment.isDisaster) {
    addWrappedLine('Status: NON-DISASTER MEDIA FLAGGED', true);
    addWrappedLine(
      `Details: ${assessment.rejectionReason ?? assessment.summary}`
    );
  } else {
    addWrappedLine(
      `Hazard: ${assessment.hazardType}  |  Severity: ${assessment.severity.toUpperCase()}  |  Confidence: ${assessment.confidencePct}%  |  Exposed People Est.: ~${assessment.exposedPeopleEstimate}`,
      true
    );
    addWrappedLine(`Summary: ${assessment.summary}`);
    if (assessment.affectedInfrastructure.length > 0) {
      addWrappedLine(
        `Affected Infrastructure: ${assessment.affectedInfrastructure.join(', ')}`
      );
    }
    addWrappedLine(`Immediate Action: ${assessment.recommendedAction}`);
  }

  // 4. Field Resource Inventory & Dispatch Plan
  addSectionHeader('4. FIELD RESOURCES & DISPATCH PLAN');
  addWrappedLine(
    `Available Inventory: Rescue Boats: ${inventory.rescueBoats} | Ambulances: ${inventory.ambulances} | Medical Teams: ${inventory.medicalTeams} | Relief Kits: ${inventory.reliefKits}`,
    true
  );

  if (!dispatchPlan) {
    addWrappedLine('Dispatch Plan has not been generated yet.');
  } else {
    y += 1.5;
    addWrappedLine(
      `Risk Score: ${dispatchPlan.overallRiskScore}/100 (${dispatchPlan.priorityLevel})  |  Engine: ${dispatchPlan.engineUsed}`,
      true
    );
    addWrappedLine(`Commander Brief: ${dispatchPlan.commanderBrief}`);

    for (const ord of dispatchPlan.orders) {
      ensureSpace(11);
      addWrappedLine(
        `• [${ord.priority.toUpperCase()}] ${ord.orderId}: Dispatch ${ord.unitsAssigned}x ${ord.unitType} from ${ord.originHubName} (${ord.distanceKm} km, ETA ${ord.etaMin} min)`,
        true
      );
      addWrappedLine(`  Orders: ${ord.instructions}`);
    }

    if (dispatchPlan.shortages.length > 0) {
      ensureSpace(12);
      y += 2;
      addWrappedLine('RESOURCE SHORTAGES FLAGGED:', true);
      for (const sh of dispatchPlan.shortages) {
        addWrappedLine(
          `- ${sh.resource}: Required ${sh.required}, Available ${sh.available} (Shortfall: ${sh.deficit}) — ${sh.mitigation}`
        );
      }
    }
  }

  return doc;
}

/** Downloads the Executive PDF Report directly in the user's browser. */
export function downloadExecutivePdf(input: ExecutivePdfInput): string {
  const doc = buildExecutivePdfDoc(input);
  const slug = input.telemetry.zoneName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 32);
  const filename = `aegis-response-${slug || 'incident'}.pdf`;
  doc.save(filename);
  return filename;
}
