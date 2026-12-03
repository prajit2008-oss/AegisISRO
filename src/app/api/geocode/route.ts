import { NextRequest, NextResponse } from 'next/server';
import { geocodeLocationQuery } from '@/lib/telemetryService';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const query = req.nextUrl.searchParams.get('q') ?? '';
  if (query.trim().length < 2) {
    return NextResponse.json({ results: [] });
  }
  const results = await geocodeLocationQuery(query);
  return NextResponse.json({ results });
}
