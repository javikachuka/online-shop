'use client';

import Script from 'next/script';
import { usePathname } from 'next/navigation';

interface Props {
  measurementId: string;
}

const NO_TRACK_PREFIXES = ['/admin'];

const isNoTrackPath = (pathname: string | null) =>
  NO_TRACK_PREFIXES.some((prefix) => pathname === prefix || pathname?.startsWith(`${prefix}/`));

export const GoogleAnalytics = ({ measurementId }: Props) => {
  const pathname = usePathname();

  // No cargar GA en backoffice/admin para no contaminar métricas con tráfico interno.
  if (!measurementId || isNoTrackPath(pathname)) return null;

  return (
    <>
      <Script
        strategy="afterInteractive"
        src={`https://www.googletagmanager.com/gtag/js?id=${measurementId}`}
      />
      <Script
        id="google-analytics"
        strategy="afterInteractive"
        dangerouslySetInnerHTML={{
          __html: `
            window.dataLayer = window.dataLayer || [];
            function gtag(){dataLayer.push(arguments);}
            gtag('js', new Date());
            gtag('config', '${measurementId}', {
              page_title: document.title,
              page_location: window.location.href,
            });
          `,
        }}
      />
    </>
  );
};