"use client";

import * as Sentry from "@sentry/nextjs";
import NextError from "next/error";
import { useEffect } from "react";

export default function GlobalError({
  error,
}: {
  error: Error & { digest?: string };
}) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="es-AR">
      <body>
        {/* NextError requiere statusCode; App Router no expone status para errores renderizados aquí. */}
        <NextError statusCode={0} />
      </body>
    </html>
  );
}
