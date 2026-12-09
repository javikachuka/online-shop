'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { duplicateProduct } from '@/actions';

interface Props {
    productId: string;
    productTitle: string;
}

export const DuplicateProductButton = ({ productId, productTitle }: Props) => {
    const router = useRouter();
    const [loading, setLoading] = useState(false);

    const handleDuplicate = async () => {
        if (loading) return;

        setLoading(true);
        try {
            const result = await duplicateProduct(productId);

            if (!result.ok) {
                toast.error(result.error || 'No se pudo duplicar el producto');
                return;
            }

            toast.success(
                `Copia de "${productTitle}" creada desactivada. Revisá los datos, asigná stock y SKU, y activala al guardar.`
            );
            router.push(`/admin/product/${result.slug}`);
        } catch {
            toast.error('Ocurrió un error al duplicar el producto');
        } finally {
            setLoading(false);
        }
    };

    return (
        <button
            type="button"
            onClick={handleDuplicate}
            disabled={loading}
            className="text-blue-600 hover:underline disabled:cursor-not-allowed disabled:opacity-50"
            title="Crea una copia desactivada, sin stock ni SKU"
        >
            {loading ? 'Duplicando...' : 'Duplicar'}
        </button>
    );
};
