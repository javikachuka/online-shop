// Agregar a todas las páginas de admin que usen headers
export const dynamic = 'force-dynamic';
// O alternativamente:
export const revalidate = 0;
import { getAllAtributes, getAllEnabledCategories, getProductBySlug } from "@/actions";
import { Title } from "@/components";
import { notFound } from "next/navigation";
import { ProductForm } from "./ui/ProductForm";

interface Props {
    params: Promise<{
        slug: string;
    }>;
}

export default async function ProductPage({ params }: Props) {
    const { slug } = await params;

    const [product, {categories}, {attributes}] = await Promise.all([
        getProductBySlug(slug, { includeDisabledVariants: true, includeDisabledProduct: true }),
        getAllEnabledCategories(),
        getAllAtributes()
    ]);
    

    if(!product && slug !== 'new') {
        return notFound();
    }

    const categoriesTyped = categories as any[];
    

    const title = (slug === 'new') ? 'Nuevo Producto' : 'Editar Producto';
    return (
        <>
            <Title title={`${title}`} />
            <ProductForm key={product?.id ?? 'new'} product={product!} categories={categoriesTyped ?? []} attributes={attributes ?? []} />
        </>
    );
};
