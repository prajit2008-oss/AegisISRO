import type { Metadata } from 'next';
import 'leaflet/dist/leaflet.css';
import './globals.css';

export const metadata: Metadata = {
  title: 'AegisISRO | Simple Disaster Assessment & Rescue Plan',
  description:
    'Upload disaster photos or videos, inspect live maps and local weather, pick the right ISRO satellite, and generate a clear rescue plan.',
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
