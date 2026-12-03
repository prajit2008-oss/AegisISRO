import { NextResponse } from 'next/server';
import { fetchLiveEonetEvents } from '@/lib/telemetryService';

export const dynamic = 'force-dynamic';

export async function GET() {
  const events = await fetchLiveEonetEvents();
  return NextResponse.json({ events });
}
