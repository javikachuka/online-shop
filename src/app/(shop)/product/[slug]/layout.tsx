import { Suspense } from "react";
import { notFound } from "next/navigation";
import { isProductVisible } from "@/actions";
import { ProductDetailSkeleton } from "./product-detail-skeleton";

interface Props {
  children: React.ReactNode;
  params: Promise<{
    slug: string;
  }>;
}

// El chequeo de visibilidad corre en el layout, antes de la frontera de
// Suspense. Si estuviera en la page, el fallback ya habría iniciado el stream y
// el status quedaría fijo en 200 (soft 404). Acá un producto inexistente o
// desactivado responde 404 real.
export default async function ProductLayout({ children, params }: Props) {
  const { slug } = await params;
  const isVisible = await isProductVisible(slug);

  if (!isVisible) {
    notFound();
  }

  return (
    <Suspense fallback={<ProductDetailSkeleton />}>
      {children}
    </Suspense>
  );
}
