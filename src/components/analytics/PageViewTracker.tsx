'use client';

import { useEffect } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { useAnalytics } from '@/hooks/useAnalytics';

const NO_TRACK_PREFIXES = ['/admin'];

const isNoTrackPath = (pathname: string | null) =>
  NO_TRACK_PREFIXES.some((prefix) => pathname === prefix || pathname?.startsWith(`${prefix}/`));

export const PageViewTracker = () => {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { trackPageView } = useAnalytics();

  useEffect(() => {
    if (isNoTrackPath(pathname)) return;

    const url = pathname + (searchParams?.toString() ? `?${searchParams.toString()}` : '');
    trackPageView(url);
  }, [pathname, searchParams, trackPageView]);

  return null;
};