import type { Metadata } from 'next';
import 'leaflet/dist/leaflet.css';
import './globals.css';

export const metadata: Metadata = {
  title: 'AegisISRO | Disaster Assessment & Emergency Response',
  description:
    'ISRO Disaster Management Support Programme (DMSP) aligned multimodal GIS, drone video vision AI, 3D GPS mapping, and emergency response planner.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased selection:bg-sky-100 selection:text-sky-900">
        <a href="#main-content" className="skip-link">
          Skip to main command center
        </a>
        {children}
      </body>
    </html>
  );
}
