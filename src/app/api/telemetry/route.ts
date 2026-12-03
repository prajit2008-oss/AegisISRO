import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { isValidWgs84 } from '@/lib/geoUtils';
import { fetchSynchronizedTelemetry } from '@/lib/telemetryService';
import { HAZARD_VALUES, type HazardType } from '@/lib/types';

export const maxDuration = 30;
export const dynamic = 'force-dynamic';

const querySchema = z.object({
  lat: z.coerce.number().finite(),
  lon: z.coerce.number().finite(),
  zone: z.string().trim().max(140).optional(),
  hazard: z.enum(HAZARD_VALUES).optional(),
});

/** Fast 4s-bounded server proxy returning Open-Meteo weather/cloud + OSM emergency hubs. */
export async function GET(req: NextRequest) {
  const raw = Object.fromEntries(req.nextUrl.searchParams.entries());
  const parsed = querySchema.safeParse(raw);

  if (!parsed.success || !isValidWgs84(parsed.data.lat, parsed.data.lon)) {
    return NextResponse.json(
      { error: 'Valid lat [-90..90] and lon [-180..180] are required.' },
      { status: 400 }
    );
  }

  const { lat, lon } = parsed.data;
  const zoneName =
    parsed.data.zone || `Incident Pin (${lat.toFixed(4)}, ${lon.toFixed(4)})`;
  const hazard: HazardType = parsed.data.hazard ?? 'Flood';

  const telemetry = await fetchSynchronizedTelemetry({
    lat,
    lon,
    zoneName,
    hazard,
  });
  return NextResponse.json(telemetry);
}
