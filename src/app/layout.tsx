import type { Metadata } from 'next';
import 'leaflet/dist/leaflet.css';
import './globals.css';

export const metadata: Metadata = {
  title: 'AegisISRO v2 | Multi-Agent Disaster Intelligence & Rescue Dispatch',
  description:
    'Multimodal 2D bounding-box video intelligence, live 5-agent NDJSON orchestration, geospatial hub routing, and ISRO DMSP satellite tasking.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased selection:bg-sky-100 selection:text-sky-900">
        {children}
      </body>
    </html>
  );
}
