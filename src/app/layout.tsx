import type { Metadata } from "next";
import { inter } from "@/config/fonts";
import { SITE_INDEXABLE, SITE_URL } from "@/config/site";
import { DEFAULT_OG_IMAGE } from "@/config/og";

import "./globals.css";
import { JsonLd, Providers, GoogleAnalytics } from "@/components";
import { getPublicCompanyBrand } from "@/lib/company-cache";
import {
  buildOrganizationJsonLd,
  buildWebSiteJsonLd,
} from "@/lib/structured-data";



export const metadata: Metadata = {
  title: {
    template: '%s | iOS Pro',
    default: 'iOS Pro — Accesorios para celular en Argentina',
  },
  description:
    'iOS Pro: fundas, cargadores, auriculares y accesorios para celular. Envíos a todo el país. Las mejores marcas al mejor precio.',
  metadataBase: new URL(SITE_URL),
  openGraph: {
    siteName: 'iOS Pro',
    locale: 'es_AR',
    type: 'website',
    images: [DEFAULT_OG_IMAGE],
  },
  twitter: {
    card: 'summary_large_image',
  },
  // Staging, local y previews no se indexan; producción sí (ver src/config/site.ts).
  robots: SITE_INDEXABLE
    ? { index: true, follow: true }
    : { index: false, follow: false },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const company = await getPublicCompanyBrand();

  return (
    <html lang="es-AR">
      <body className={inter.className}>
        <JsonLd data={buildOrganizationJsonLd(company)} />
        <JsonLd data={buildWebSiteJsonLd(company)} />
        {/* Google Analytics 4 */}
        <GoogleAnalytics 
          measurementId={process.env.NEXT_PUBLIC_GA4_MEASUREMENT_ID || ''} 
        />
        
        <Providers>
          {children}
        </Providers>
      </body>
    </html>
  );
}
