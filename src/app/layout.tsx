import type { Metadata } from 'next';
import 'leaflet/dist/leaflet.css';
import './globals.css';

export const metadata: Metadata = {
  title: 'AegisISRO | Agentic AI Disaster Assessment & Emergency Response',
  description:
    'ISRO Disaster Management Support Programme (DMSP) aligned multimodal GIS, edge UAV computer vision, 3D pinhole georeferencing, and 5-micro-agent emergency dispatch platform.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="antialiased selection:bg-cyan-500/30 selection:text-cyan-100">
        <a href="#main-content" className="skip-link">
          Skip to main command center
        </a>
        {children}
      </body>
    </html>
  );
}
