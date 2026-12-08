"use client";

import {
    AttributeWithValues,
    Category,
    Product,
    ProductImage
} from "@/interfaces";
import { useState, useEffect } from "react";
import { CategoryCheckboxTree } from "./CategoryCheckboxTree";
import { useForm } from "react-hook-form";
import { IoCloseOutline } from "react-icons/io5";
import { saveOrUpdateProduct, addAttributeValue } from "@/actions";
import { Toaster, toast } from 'sonner';
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/modal/Modal"; // Asume que tienes un componente Modal reutilizable
import { isGeneralProductImage } from "@/utils/product-image-utils";
import { generateSlug } from "@/utils/slug";

interface ComboAttribute {
    attributeId: string;
    value: string;
}
interface Props {
    product: Partial<Product> & { ProductImage?: ProductImage[] };
    categories: Category[];
    attributes: AttributeWithValues[];
}

interface FormInputs {
    title: string;
    slug: string;
    description: string;
    tags: string;
    diffPrice: boolean;
    basePrice: string;
    isEnabled: boolean;
}

interface NewGroupedImage {
    id: string;
    file: File;
}

export const ProductForm = ({
    product,
    categories = [],
    attributes: attributesProp = [],
}: Props) => {
    const MAX_IMAGE_SIZE_BYTES = 2 * 1024 * 1024; // 2MB
    const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];

    const router = useRouter()

    // Copia local editable de los atributos: permite reflejar al instante los valores
    // que el usuario crea desde este mismo formulario, sin recargar la página.
    const [attributes, setAttributes] = useState<AttributeWithValues[]>(attributesProp);
    const [creatingValueFor, setCreatingValueFor] = useState<string | null>(null);
    const [newValueDraft, setNewValueDraft] = useState("");
    const [isCreatingValue, setIsCreatingValue] = useState(false);

    useEffect(() => {
        setAttributes(attributesProp);
    }, [attributesProp]);

    const openCreateValueFor = (attributeId: string) => {
        setCreatingValueFor(attributeId);
        setNewValueDraft("");
    };

    const cancelCreateValue = () => {
        setCreatingValueFor(null);
        setNewValueDraft("");
    };

    // Crea el nuevo valor en el backend y lo agrega a la copia local de atributos
    // para que quede disponible de inmediato en todos los selectores del formulario.
    const handleCreateAttributeValue = async (attributeId: string, onCreated?: (value: string) => void) => {
        const trimmed = newValueDraft.trim();
        if (!trimmed) {
            toast.error("Ingresa un valor válido");
            return;
        }
        setIsCreatingValue(true);
        try {
            const result = await addAttributeValue(attributeId, trimmed);
            if (!result.ok || !result.value) {
                toast.error(result.error || "No se pudo crear el valor");
                return;
            }
            const createdValue = result.value;
            setAttributes((prev) =>
                prev.map((attr) =>
                    attr.id === attributeId
                        ? { ...attr, values: [...attr.values, createdValue] }
                        : attr
                )
            );
            toast.success(`Valor "${createdValue.value}" agregado`);
            onCreated?.(createdValue.value);
            cancelCreateValue();
        } finally {
            setIsCreatingValue(false);
        }
    };
    const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>(
        []
    );

    // Estado para variantes
    const [variants, setVariants] = useState<
        Array<{
            id: string;
            price: string;
            stock: string;
            sku: string;
            attributes: Array<{ id?: string; attributeId: string; value: string; valueId: string }>;
            discountPercent: string;
            order: number;
            isEnabled: boolean;
            pendingRemoval?: boolean;
        }>
    >([]);
    const [variantToRemove, setVariantToRemove] = useState<{ id: string; label: string } | null>(null);
    

    const [slug, setSlug] = useState<string>(product?.slug || "");
    const [slugManuallyEdited, setSlugManuallyEdited] = useState(false);

        // --- NUEVOS ESTADOS SENIOR ---
    const [visualAttributeId, setVisualAttributeId] = useState<string | null>(product?.imageGroupingAttributeId || null);
    // Agrupamos las imágenes nuevas por el valor del atributo (ej: { "Negro": [File, File], "Plata": [File] })
    const [groupedNewImages, setGroupedNewImages] = useState<Record<string, NewGroupedImage[]>>({});
    const [existingImageOrderByGroup, setExistingImageOrderByGroup] = useState<Record<string, string[]>>({});

    const [selectedValuesForMatrix, setSelectedValuesForMatrix] = useState<Record<string, string[]>>({});

    const handleTitleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const value = e.target.value;
        setValue("title", value);
        if (!slugManuallyEdited) {
            setSlug(generateSlug(value));
            setValue("slug", generateSlug(value));
        }
    };

    const handleSlugChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const value = e.target.value;
        setSlug(value);
        setSlugManuallyEdited(true);
        setValue("slug", value);
    };

    const validateSlug = (slug: string) => {
        // Must be non-empty, only lowercase letters, numbers, and hyphens
        return /^[a-z0-9-]+$/.test(slug) && slug.length > 0;
    };

    useEffect(() => {
        if (product?.variants && product.variants.length > 0) {
            setVariants(
                product.variants.map(variant => ({
                    id: variant.id,
                    price: variant.price.toString(),
                    stock: variant.stock.toString(),
                    sku: variant.sku || "",
                    discountPercent: variant.discountPercent?.toString() || "",
                    order: variant.order || 0,
                    isEnabled: variant.isEnabled ?? true,
                    attributes: (variant.attributes || []).map(attr => ({
                        id: attr.id ?? '', // Use attr.id if available, fallback to empty string
                        attributeId: attr.attributeId,
                        valueId: attr.valueId,
                        value: typeof attr.value === "object" && attr.value !== null
                            ? String(attr.value.value)
                            : String(attr.value)
                    }))
                }))
            );
            // Setear atributos seleccionados según la primera variante
            const firstVariantAttrs = product.variants[0].attributes?.map(attr => attr.attributeId) || [];
            const categoriesSelected = product.categories?.map(cat => cat.categoryId) || [];
            setSelectedAttributeIds(firstVariantAttrs);
            setSelectedCategoryIds(categoriesSelected);
        }
        setVisualAttributeId(product?.imageGroupingAttributeId || null);
    }, [product]);

    useEffect(() => {
        if (!product?.ProductImage) {
            setExistingImageOrderByGroup({});
            return;
        }

        const groupedImages = product.ProductImage.reduce<Record<string, ProductImage[]>>((accumulator, image) => {
            let groupName = "General";

            if (visualAttributeId && !isGeneralProductImage(image)) {
                const matchingAssignment = image.variantAssignments?.find((assignment) =>
                    assignment.variant.attributes.some((attribute) => attribute.attributeId === visualAttributeId)
                );

                groupName = matchingAssignment?.variant.attributes.find(
                    (attribute) => attribute.attributeId === visualAttributeId
                )?.value.value || "General";
            }

            if (!accumulator[groupName]) {
                accumulator[groupName] = [];
            }

            accumulator[groupName].push(image);
            return accumulator;
        }, {});

        const nextOrderByGroup = Object.fromEntries(
            Object.entries(groupedImages).map(([groupName, images]) => {
                const sortedImages = [...images].sort((left, right) => {
                    if (groupName === "General") {
                        return (left.sortOrder ?? 0) - (right.sortOrder ?? 0);
                    }

                    const leftAssignment = left.variantAssignments?.find((assignment) =>
                        assignment.variant.attributes.some(
                            (attribute) =>
                                attribute.attributeId === visualAttributeId &&
                                attribute.value.value === groupName
                        )
                    );
                    const rightAssignment = right.variantAssignments?.find((assignment) =>
                        assignment.variant.attributes.some(
                            (attribute) =>
                                attribute.attributeId === visualAttributeId &&
                                attribute.value.value === groupName
                        )
                    );

                    return (leftAssignment?.sortOrder ?? left.sortOrder ?? 0) - (rightAssignment?.sortOrder ?? right.sortOrder ?? 0);
                });

                return [groupName, sortedImages.map((image) => image.id)];
            })
        );

        setExistingImageOrderByGroup(nextOrderByGroup);
    }, [product?.ProductImage, visualAttributeId]);

    // Estado para atributos seleccionados
    const [selectedAttributeIds, setSelectedAttributeIds] = useState<string[]>(
        []
    );

    const {
        handleSubmit,
        register,
        formState: { isValid, isSubmitting },
        getValues,
        setValue,
        watch,
    } = useForm<FormInputs>({
        defaultValues: {
            ...product,
            tags: product?.tags?.join(", ") || "",
            diffPrice: product?.diffPrice || false,
            basePrice: product?.variants?.[0]?.price?.toString() || "",
        }
    })

    const hasDifferentPrices = watch("diffPrice");
    const basePrice = watch("basePrice");

    const getDefaultVariantPrice = () => {
        return (
            basePrice ||
            variants[0]?.price ||
            product?.variants?.[0]?.price?.toString() ||
            "0"
        );
    };

    const handleBasePriceChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const value = e.target.value;
        setValue("basePrice", value, { shouldDirty: true });

        if (!hasDifferentPrices) {
            setVariants((prev) =>
                prev.map((variant) => ({
                    ...variant,
                    price: value,
                }))
            );
        }
    };

    const handleDiffPriceToggle = (checked: boolean) => {
        setValue("diffPrice", checked, { shouldDirty: true });

        if (!checked) {
            const unifiedPrice = getDefaultVariantPrice();
            setValue("basePrice", unifiedPrice, { shouldDirty: true });
            setVariants((prev) =>
                prev.map((variant) => ({
                    ...variant,
                    price: unifiedPrice,
                }))
            );
        }
    };

    // Estado para imágenes existentes
    const [imagesToDelete, setImagesToDelete] = useState<string[]>([]);

    // Eliminar imagen existente (marcar para borrar)
    const handleRemoveImage = (imageId: string) => {
        setImagesToDelete(prev => [...prev, imageId]);
        setExistingImageOrderByGroup(prev =>
            Object.fromEntries(
                Object.entries(prev).map(([groupName, imageIds]) => [
                    groupName,
                    imageIds.filter((id) => id !== imageId)
                ])
            )
        );
    };

        // Manejador para cuando cambian las imágenes de un grupo específico
    const handleGroupedImagesChange = (groupValue: string, files: FileList | null) => {
        if (!files) return;
        const fileArray = Array.from(files).filter((file) => {
            if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
                toast.error(`Formato no permitido: ${file.name}. Usa JPG, PNG, WEBP o AVIF.`);
                return false;
            }

            if (file.size > MAX_IMAGE_SIZE_BYTES) {
                toast.error(`La imagen ${file.name} supera 2MB.`);
                return false;
            }

            return true;
        });

        if (fileArray.length === 0) return;

        const newImages = fileArray.map((file, index) => ({
            id: `${groupValue}-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 8)}`,
            file,
        }));

        setGroupedNewImages(prev => ({
            ...prev,
            [groupValue]: [...(prev[groupValue] || []), ...newImages]
        }));
    };

    const removeImageFromGroup = (groupValue: string, imageId: string) => {
        setGroupedNewImages(prev => ({
            ...prev,
            [groupValue]: (prev[groupValue] || []).filter((image) => image.id !== imageId)
        }));
    };

    const moveExistingImage = (groupValue: string, imageId: string, direction: 'up' | 'down') => {
        setExistingImageOrderByGroup((prev) => {
            const groupImages = [...(prev[groupValue] || [])];
            const currentIndex = groupImages.indexOf(imageId);
            if (currentIndex === -1) return prev;

            const targetIndex = direction === 'up' ? currentIndex - 1 : currentIndex + 1;
            if (targetIndex < 0 || targetIndex >= groupImages.length) return prev;

            [groupImages[currentIndex], groupImages[targetIndex]] = [groupImages[targetIndex], groupImages[currentIndex]];

            return {
                ...prev,
                [groupValue]: groupImages,
            };
        });
    };

    const moveNewImage = (groupValue: string, imageId: string, direction: 'up' | 'down') => {
        setGroupedNewImages((prev) => {
            const groupImages = [...(prev[groupValue] || [])];
            const currentIndex = groupImages.findIndex((image) => image.id === imageId);
            if (currentIndex === -1) return prev;

            const targetIndex = direction === 'up' ? currentIndex - 1 : currentIndex + 1;
            if (targetIndex < 0 || targetIndex >= groupImages.length) return prev;

            [groupImages[currentIndex], groupImages[targetIndex]] = [groupImages[targetIndex], groupImages[currentIndex]];

            return {
                ...prev,
                [groupValue]: groupImages,
            };
        });
    };

    // Validar que todos los variantes tengan los mismos tipos de atributos
    const validateVariantAttributes = () => {
        if (variants.length === 0) return true;
        const baseAttrIds = variants[0].attributes.map(a => a.attributeId).sort().join(',');
        return variants.every(v => v.attributes.map(a => a.attributeId).sort().join(',') === baseAttrIds);
    };

    // Campos para nueva variante
    const [newVariant, setNewVariant] = useState({
        price: "",
        stock: "1",
        sku: "",
        attributes: [] as Array<{ id: string; attributeId: string; value: string }>, // ← FIX: Inicializar vacío
        discountPercent: "",
        order: 0,
        isEnabled: true,
    });

    // Actualizar valor de atributo en nueva variante
    const handleAttributeValueChange = (attributeId: string, value: string) => {
        
        setNewVariant((prev) => ({
            ...prev,
            attributes: prev.attributes.map((attr) =>
                attr.attributeId === attributeId ? { ...attr, value } : attr
            ),
        }));
    };

    // Manejar selección de atributos
    const handleAttributeCheckbox = (attributeId: string, checked: boolean) => {
        setSelectedAttributeIds((prev) => {
            const newSelected = checked
                ? [...prev, attributeId]
                : prev.filter((id) => id !== attributeId);
            
            // ← FIX: Actualizar newVariant basándose en los nuevos selectedAttributeIds
            setNewVariant((prevVariant) => ({
                ...prevVariant,
                attributes: attributes
                    .filter((attr) => newSelected.includes(attr.id))
                    .map((attr) => {
                        // Preservar el valor existente si ya estaba seleccionado
                        const existing = prevVariant.attributes.find(a => a.attributeId === attr.id);
                        return {
                            id: existing?.id || "",
                            attributeId: attr.id,
                            value: existing?.value || "",
                        };
                    }),
            }));
            
            return newSelected;
        });
    };

    const [variantModalOpen, setVariantModalOpen] = useState(false);
    const [editVariantIndex, setEditVariantIndex] = useState<number | null>(null);

    const openAddVariantModal = () => {
        setEditVariantIndex(null);
        // ← FIX: Inicializar correctamente los atributos basándose en selectedAttributeIds
        setNewVariant({
            price: getDefaultVariantPrice(),
            stock: "1",
            sku: "",
            attributes: attributes
                .filter((attr) => selectedAttributeIds.includes(attr.id))
                .map((attr) => ({
                    id: "",
                    attributeId: attr.id,
                    value: "",
                })),
            discountPercent: "",
            order: 0,
            isEnabled: true,
        });
        setVariantModalOpen(true);
    };
    const openEditVariantModal = (idx: number) => {
        setEditVariantIndex(idx);
        // Cargar datos de la variante a editar
        const v = variants[idx];
        
        setNewVariant({
            price: v.price,
            stock: v.stock,
            sku: v.sku,
            discountPercent: v.discountPercent,
            order: v.order || 0,
            isEnabled: v.isEnabled ?? true,
            attributes: attributes.map(attr => {
                const found = v.attributes.find(a => a.attributeId === attr.id);
                return {
                    id: found ? found.id || "" : "",
                    attributeId: found ? found?.attributeId : "",
                    value: found ? found.value : "",
                };
            }),
        });
        setVariantModalOpen(true);
    };
    const closeVariantModal = () => {
        setVariantModalOpen(false);
        cancelCreateValue();
        setNewVariant({
            price: getDefaultVariantPrice(),
            stock: "1",
            sku: "",
            attributes: attributes
                .filter((attr) => selectedAttributeIds.includes(attr.id))
                .map((attr) => ({
                    id: "",
                    attributeId: attr.id, // ← FIX: Usar attr.id en lugar de string vacío
                    value: "",
                })),
            discountPercent: "",
            order: 0,
            isEnabled: true,
        });
    };

    const handleSaveVariant = () => {
        // Validación igual que antes
        if (selectedAttributeIds.length === 0) {
            alert("Debes seleccionar al menos un atributo para la variante.");
            return;
        }
        const allFilled = selectedAttributeIds.every(attrId => {
            const attr = newVariant.attributes.find(a => a.attributeId === attrId);
            return attr && attr.value.trim() !== "";
        });
        if (!allFilled) {
            alert("Completa todos los atributos seleccionados para la variante");
            return;
        }

        const variantPrice = hasDifferentPrices ? newVariant.price : getDefaultVariantPrice();

        const variantData = {
            id: editVariantIndex !== null ? variants[editVariantIndex].id : Math.random().toString(36).slice(2),
            price: variantPrice,
            stock: newVariant.stock,
            sku: newVariant.sku,
            discountPercent: newVariant.discountPercent,
            order: newVariant.order,
            isEnabled: editVariantIndex !== null ? (variants[editVariantIndex].isEnabled ?? true) : (newVariant.isEnabled ?? true),
            attributes: newVariant.attributes
                .filter(attr => selectedAttributeIds.includes(attr.attributeId))
                .map(attr => ({
                    id: attr.id,
                    attributeId: attr.attributeId,
                    value: attr.value,
                    valueId: (attributes.find(a => a.id === attr.attributeId)?.values?.find(v => v.value === attr.value)?.id) || "",
                })),
        };
        
        if (editVariantIndex !== null) {
            setVariants(prev => prev.map((v, idx) => idx === editVariantIndex ? variantData : v));
        } else {
            setVariants(prev => [...prev, variantData]);
        }
        closeVariantModal();
    };

    const isPersistedVariantId = (id: string) => Boolean(id) && id.length >= 20;

    const getVariantLabel = (variant: { sku?: string; attributes: Array<{ attributeId: string; value: string }> }) => {
        if (variant.sku?.trim()) return variant.sku;
        const attrs = (variant.attributes || [])
            .map((attr) => {
                const attrObj = attributes.find((a) => a.id === attr.attributeId);
                return attrObj ? `${attrObj.name}: ${attr.value}` : attr.value;
            })
            .filter(Boolean)
            .join(", ");
        return attrs || "esta variante";
    };

    // Solicitar eliminación de variante (confirmación)
    const handleRemoveVariant = (id: string) => {
        const variant = variants.find((v) => v.id === id);
        if (!variant) return;
        setVariantToRemove({ id, label: getVariantLabel(variant) });
    };

    const confirmRemoveVariant = () => {
        if (!variantToRemove) return;
        const variant = variants.find((v) => v.id === variantToRemove.id);
        if (!variant) {
            setVariantToRemove(null);
            return;
        }

        if (!isPersistedVariantId(variant.id)) {
            // Variante nueva (aún no guardada): se quita del formulario.
            setVariants((prev) => prev.filter((v) => v.id !== variant.id));
        } else {
            // Variante persistida: se marca como pendiente para que el usuario vea el cambio
            // y deba guardar para aplicarlo. Al guardar se omite del payload y el backend
            // la eliminará si no tiene relaciones, o la desactivará si tiene historial.
            setVariants((prev) =>
                prev.map((v) => v.id === variant.id ? { ...v, pendingRemoval: true } : v)
            );
        }

        setVariantToRemove(null);
    };

    const handleUndoRemoveVariant = (id: string) => {
        setVariants((prev) =>
            prev.map((v) => v.id === id ? { ...v, pendingRemoval: false } : v)
        );
    };

    const handleReactivateVariant = (id: string) => {
        setVariants((prev) => prev.map((v) => v.id === id ? { ...v, isEnabled: true } : v));
    };

    const handleCategoryChange = (id: string, checked: boolean) => {
        setSelectedCategoryIds((prev) => {
            if (checked) {
                return [...prev, id];
            } else {
                return prev.filter((catId) => catId !== id);
            }
        });
    };

    const [formErrors, setFormErrors] = useState<Record<string, string>>({});

    const validateProductForm = () => {
        let valid = true;
        let errors: Record<string, string> = {};
        const titleValue = getValues("title");
        if (!titleValue || !titleValue.trim()) {
            errors.title = "Title is required.";
            valid = false;
        }
        if (!validateSlug(slug)) {
            errors.slug = "Slug must contain only lowercase letters, numbers, and hyphens.";
            valid = false;
        }
        if (!selectedCategoryIds.length) {
            errors.categories = "At least one category must be selected.";
            valid = false;
        }
        if (!hasDifferentPrices && !getValues("basePrice")?.trim()) {
            errors.basePrice = "Debes definir un precio base para las variantes.";
            valid = false;
        }
        const effectiveVariants = variants.filter((v) => !v.pendingRemoval);
        const hasPendingRemovals = variants.some((v) => v.pendingRemoval);
        if (!effectiveVariants.length && !hasPendingRemovals) {
            errors.variants = "Al menos una variante es requerida.";
            valid = false;
        }
        // Validate attributes consistency across variants
        if (effectiveVariants.length > 1) {
            const firstAttrs = effectiveVariants[0].attributes.map(a => a.attributeId).sort();
            for (let v of effectiveVariants) {
                const attrs = v.attributes.map(a => a.attributeId).sort();
                if (JSON.stringify(attrs) !== JSON.stringify(firstAttrs)) {
                    errors.variants = "All variants must have the same attribute types.";
                    valid = false;
                    break;
                }
            }
        }
        setFormErrors(errors);
        return valid;
    };

    const handleSubmitForm = async (data: FormInputs) => {
        if(!isValid || isSubmitting) return;
        if (!validateProductForm()) return;
        if (!validateVariantAttributes()) {
            alert('Todos los variantes deben tener los mismos tipos de atributos.');
            return;
        }
        // Limpiar ids autogenerados de variantes nuevas antes de enviar al backend
        // Las variantes marcadas como pendientes de eliminación se omiten del payload:
        // al guardar, el backend las eliminará si no tienen relaciones o las desactivará si las tienen.
        const cleanVariants = variants
            .filter((variant) => !variant.pendingRemoval)
            .map((variant) => {
                const { pendingRemoval, ...variantData } = variant as typeof variant & { pendingRemoval?: boolean };

                // Si el id no es un UUID (por ejemplo, menos de 20 caracteres), lo eliminamos
                if (!variantData.id || variantData.id.length < 20) {
                    const { id, ...rest } = variantData;
                    return rest;
                }
                return variantData;
            });

        // Construir FormData
        const formData = new FormData();
        if(product?.id) {
            formData.append('id', product.id);
        }
        formData.append('title', data.title);
        formData.append('slug', slug);
        formData.append('description', data.description);
        formData.append('tags', data.tags);
        formData.append('diffPrice', String(data.diffPrice));
        formData.append('isEnabled', String(data.isEnabled));
        selectedCategoryIds.forEach(cat => formData.append('categories[]', cat));

        formData.append('variants', JSON.stringify(cleanVariants));
        // Solo IDs de imágenes a borrar
        imagesToDelete.forEach(id => formData.append('imagesToDelete[]', id));
        formData.append('existingImageOrderByGroup', JSON.stringify(existingImageOrderByGroup));

                // Enviamos la relación de qué imagen pertenece a qué grupo
        // Estructura: groupedNewImages = { "Rojo": [File1, File2], "Azul": [File3] }
        Object.entries(groupedNewImages).forEach(([groupValue, images]) => {
            images.forEach(({ file }) => {
                formData.append(`images_${groupValue}`, file); 
            });
        });

        formData.append('visualAttributeId', visualAttributeId || "");

        // Enviar a server action o API
        const result = await saveOrUpdateProduct(formData);
        // Manejar respuesta, mostrar notificación, etc.
        if(!result.ok){
            toast.error(result.error || `Error al guardar el producto`);
            return;
        }

        const updatedProduct = result.product;

        if(product?.id){
            toast.success("Producto actualizado con éxito")
            if(updatedProduct?.slug && updatedProduct?.slug !== product.slug){
                router.push(`/admin/product/${updatedProduct?.slug}`)
            } else {
                router.refresh()
            }
        }else{
            toast.success("Producto creado con éxito")
            if (result.slugAdjusted) {
                const owner = result.slugConflict
                    ? ` ya lo usa «${result.slugConflict.title}»${result.slugConflict.isEnabled ? '' : ' (desactivado)'}.`
                    : ' ya estaba en uso.';
                toast.info(`El slug "${slug}"${owner} Se guardó como "${updatedProduct?.slug}".`)
            }
            // Volver al listado: el admin confirma de un vistazo que el producto
            // se creó (y evita reintentar creyendo que el guardado falló).
            router.push('/admin/products')
        }
        // Opcional: redirigir o limpiar formulario

    }
    const generateMatrix = () => {
        const selectedAttrs = attributes.filter(attr => selectedAttributeIds.includes(attr.id));
        
        // Tipamos el acumulador como un array de arrays de ComboAttribute
        const combinations = selectedAttrs.reduce((acc: ComboAttribute[][], attr) => {
            const values = selectedValuesForMatrix[attr.id] || [];
            
            if (acc.length === 0) {
                return values.map(v => [{ attributeId: attr.id, value: v }]);
            }
            
            return acc.flatMap(combo => 
                values.map(v => [...combo, { attributeId: attr.id, value: v }])
            );
        }, []);

        const newVariants = combinations.map(combo => ({
            id: Math.random().toString(36).substring(7),
            price: getDefaultVariantPrice(),
            stock: "1",
            // Aquí 'c' ya sabe que tiene .value gracias al tipado de combinations
            sku: `${getValues("slug").toUpperCase()}-${combo.map((c: ComboAttribute) => c.value.substring(0,3).toUpperCase()).join("-")}`,
            isEnabled: true,
            attributes: combo.map((c: ComboAttribute) => ({
                attributeId: c.attributeId,
                value: c.value,
                valueId: attributes
                    .find(a => a.id === c.attributeId)
                    ?.values?.find(v => v.value === c.value)?.id || ""
            })),
            discountPercent: "0",
            order: 0
        }));

        setVariants([...variants, ...newVariants]);
    };

    // Esta función filtra las imágenes que ya pertenecen al producto según el grupo
    const getExistingImagesByGroup = (groupName: string) => {
        if (!product?.ProductImage) return [];

        // Si el grupo es "General", mostramos imágenes que NO tienen variantes asociadas
        if (groupName === "General") {
            return product.ProductImage.filter((img) => isGeneralProductImage(img));
        }

        if (!visualAttributeId) return [];

        // Si hay un atributo visual, filtramos imágenes cuya variante coincida con el nombre del grupo
        return product.ProductImage.filter(img => 
            img.variantAssignments?.some(assignment => 
                assignment.variant.attributes.some(attr => attr.attributeId === visualAttributeId && attr.value.value === groupName)
            )
        );
    };

    const getVisibleExistingImagesByGroup = (groupName: string) => {
        const existingImages = getExistingImagesByGroup(groupName).filter(img => !imagesToDelete.includes(img.id));
        const orderForGroup = existingImageOrderByGroup[groupName] || existingImages.map((image) => image.id);

        return orderForGroup
            .map((imageId) => existingImages.find((image) => image.id === imageId))
            .filter((image): image is ProductImage => Boolean(image));
    };

    const variantGroups = Array.from(new Set(variants.map(v => 
        v.attributes.find(a => a.attributeId === visualAttributeId)?.value || "General"
    )));

    const groupsWithExistingImages = Object.keys(existingImageOrderByGroup).filter(
        (groupName) => getVisibleExistingImagesByGroup(groupName).length > 0
    );
    const groupsWithNewImages = Object.entries(groupedNewImages)
        .filter(([, images]) => images.length > 0)
        .map(([groupName]) => groupName);

    const groupsToRender = visualAttributeId
        ? Array.from(new Set([
            ...variantGroups,
            ...groupsWithExistingImages,
            ...groupsWithNewImages,
        ]))
        : Array.from(new Set(["General", ...groupsWithNewImages]));

    const isEditingPersistedVariant =
        editVariantIndex !== null &&
        Boolean(variants[editVariantIndex]?.id) &&
        variants[editVariantIndex].id.length >= 20;

    return (
        <form onSubmit={handleSubmit(handleSubmitForm)} className="grid px-5 pb-24 grid-cols-1 sm:px-0 sm:grid-cols-2 gap-3">
            {/* Textos */}
            <div className="space-y-6">
                <section className="bg-white p-4 border rounded-md">
                    <h3 className="text-lg font-bold mb-4">1. Datos Generales</h3>
                    {/* ... (Título, Slug, Descripción) ... */}
                    <div className="flex flex-col mb-2">
                        <span className="text-lg">Título</span>
                        <input
                            type="text"
                            className="p-2 border rounded-md bg-gray-200"
                            {...register("title", { required: true })}
                            onChange={handleTitleChange}
                        />
                        {formErrors.title && <span className="text-red-500 text-xs">{formErrors.title}</span>}
                    </div>

                    <div className="flex flex-col mb-2">
                        <span className="text-lg">Slug</span>
                        <input
                            type="text"
                            className="p-2 border rounded-md bg-gray-200"
                            value={slug}
                            onChange={handleSlugChange}
                        />
                        {formErrors.slug && <span className="text-red-500 text-xs">{formErrors.slug}</span>}
                        <span className="text-xs text-gray-500">Identificador URL. Autogenerada basada en el titulo, se puede editar manualmente.</span>
                    </div>

                    <div className="flex flex-col mb-2">
                        <span className="text-lg">Descripción</span>
                        <textarea
                            rows={5}
                            className="p-2 border rounded-md bg-gray-200"
                            {...register("description", { required: true })}
                        ></textarea>
                    </div>

                    <div className="flex flex-col mb-2">
                        <span className="text-lg">Habilitar producto</span>
                        <div className="inline-flex items-center mb-4">
                            <label className="flex items-center gap-2">
                                <input
                                    type="checkbox"
                                    {...register("isEnabled")}
                                />
                                <span>{`Producto habilitado?`}</span>
                            </label>
                        </div>
                    </div>

                    <div className="flex flex-col mb-2">
                        <span className="text-lg">Tags</span>
                        <input
                            type="text"
                            className="p-2 border rounded-md bg-gray-200"
                            {...register("tags")}
                        />
                    </div>

                    <div className="flex flex-col mb-4">
                        <span className="text-lg">Precio de variantes</span>
                        <label className="mt-2 flex items-center gap-2">
                            <input
                                type="checkbox"
                                checked={Boolean(hasDifferentPrices)}
                                onChange={(e) => handleDiffPriceToggle(e.target.checked)}
                            />
                            <span>Permitir precios diferentes por variante</span>
                        </label>
                        <span className="text-xs text-gray-500">
                            Si no lo activas, todas las variantes usarán el mismo precio.
                        </span>
                    </div>

                    {!hasDifferentPrices && (
                        <div className="flex flex-col mb-2">
                            <span className="text-lg">Precio base</span>
                            <input
                                type="number"
                                min="0"
                                step="0.01"
                                className="p-2 border rounded-md bg-gray-200"
                                value={basePrice || ""}
                                onChange={handleBasePriceChange}
                            />
                            {formErrors.basePrice && <span className="text-red-500 text-xs">{formErrors.basePrice}</span>}
                            <span className="text-xs text-gray-500">Este valor se aplicará automáticamente a todas las variantes.</span>
                        </div>
                    )}

                    <div className="flex flex-col mb-2">
                        <span className="text-lg">Categorías</span>
                        <CategoryCheckboxTree
                            categories={categories}
                            selectedIds={selectedCategoryIds}
                            onChange={handleCategoryChange}
                        />
                        {formErrors.categories && <span className="text-red-500 text-xs">{formErrors.categories}</span>}
                    </div>
                    {/* --- BLOQUE NUEVO: CONFIGURACIÓN DE ESTRUCTURA --- */}
                    <div className="bg-gray-50 p-4 border rounded-md mb-6">
                    <h3 className="text-sm font-bold uppercase text-gray-600 mb-4">Estructura de Atributos</h3>
                    
                    {/* Checkboxes de selección de atributos (esto ya lo tenías, mantenlo pero agrúpalo aquí) */}
                    <div className="flex flex-wrap gap-3 mb-6">
                        {attributes.map((attr) => (
                        <label key={attr.id} className="flex items-center gap-2 bg-white border p-2 rounded-md cursor-pointer hover:shadow-sm">
                            <input
                            type="checkbox"
                            checked={selectedAttributeIds.includes(attr.id)}
                            onChange={(e) => handleAttributeCheckbox(attr.id, e.target.checked)}
                            />
                            <span className="text-sm">{attr.name}</span>
                        </label>
                        ))}
                    </div>

                    {/* NUEVO: Selectores múltiples para generar la matriz */}
                    {selectedAttributeIds.map(id => {
                        const attr = attributes.find(a => a.id === id);
                        return (
                        <div key={id} className="mb-4">
                            <label className="text-xs font-bold text-gray-500 mb-1 block">VALORES PARA {attr?.name}:</label>
                            <select
                            multiple
                            className="w-full border p-2 rounded-md h-32 text-sm focus:ring-2 focus:ring-blue-500"
                            value={selectedValuesForMatrix[id] || []}
                            onChange={(e) => {
                                const vals = Array.from(e.target.selectedOptions).map(o => o.value);
                                setSelectedValuesForMatrix(prev => ({ ...prev, [id]: vals }));
                            }}
                            >
                            {attr?.values.map(v => <option key={v.id} value={v.value}>{v.value}</option>)}
                            </select>
                            <p className="text-[10px] text-gray-400 mt-1">Mantén presionado Ctrl (o Cmd) para seleccionar varios</p>

                            {creatingValueFor === id ? (
                                <div className="mt-2 flex items-center gap-2">
                                    <input
                                        type="text"
                                        autoFocus
                                        placeholder={`Nuevo valor para ${attr?.name}`}
                                        className="flex-1 p-1.5 border rounded-md text-sm"
                                        value={newValueDraft}
                                        onChange={(e) => setNewValueDraft(e.target.value)}
                                        onKeyDown={(e) => {
                                            if (e.key === "Enter") {
                                                e.preventDefault();
                                                handleCreateAttributeValue(id, (value) => {
                                                    setSelectedValuesForMatrix(prev => ({
                                                        ...prev,
                                                        [id]: [...(prev[id] || []), value],
                                                    }));
                                                });
                                            }
                                            if (e.key === "Escape") cancelCreateValue();
                                        }}
                                        disabled={isCreatingValue}
                                    />
                                    <button
                                        type="button"
                                        className="bg-green-600 text-white text-xs font-bold px-3 py-1.5 rounded-md hover:bg-green-700 disabled:bg-gray-400"
                                        disabled={isCreatingValue}
                                        onClick={() => handleCreateAttributeValue(id, (value) => {
                                            setSelectedValuesForMatrix(prev => ({
                                                ...prev,
                                                [id]: [...(prev[id] || []), value],
                                            }));
                                        })}
                                    >
                                        {isCreatingValue ? "..." : "Guardar"}
                                    </button>
                                    <button
                                        type="button"
                                        className="text-xs text-gray-500 hover:text-gray-700"
                                        onClick={cancelCreateValue}
                                        disabled={isCreatingValue}
                                    >
                                        Cancelar
                                    </button>
                                </div>
                            ) : (
                                <button
                                    type="button"
                                    className="mt-2 text-xs font-semibold text-blue-600 hover:text-blue-800"
                                    onClick={() => openCreateValueFor(id)}
                                >
                                    + ¿No está el valor que buscas? Agregar uno nuevo
                                </button>
                            )}
                        </div>
                        );
                    })}
                    
                    <button 
                        type="button" 
                        onClick={generateMatrix} 
                        className="w-full bg-blue-600 text-white text-sm font-bold p-3 rounded-md hover:bg-blue-700 transition-colors"
                    >
                        GENERAR COMBINACIONES AUTOMÁTICAMENTE
                    </button>
                    </div>
                </section>
                <section className="bg-white p-4 border rounded-md">
                    <h3 className="text-lg font-bold mb-4">2. Configuración de Variantes</h3>
                    {/* Selector de qué atributo es visual */}
                    <div className="mb-4">
                        <label className="text-sm font-medium">¿Qué atributo define las fotos?</label>
                        <select 
                            className="w-full p-2 border rounded-md"
                            value={visualAttributeId || ""}
                            onChange={(e) => setVisualAttributeId(e.target.value || null)}
                        >
                            <option value="">Ninguno (Fotos generales)</option>
                            {attributes
                                .filter(a => selectedAttributeIds.includes(a.id))
                                .map(a => <option key={a.id} value={a.id}>{a.name}</option>)
                            }
                        </select>
                    </div>

                    <button type="button" 
                        className={`btn-primary mb-4 ${selectedAttributeIds.length === 0 ? 'btn-disabled' : ''}`}
                        disabled={selectedAttributeIds.length === 0} 
                        onClick={openAddVariantModal}>
                        + Agregar Variante
                    </button>

                    {/* Tu Tabla de Variantes Actualizada */}
                    <div className="overflow-x-auto">
                        {variants.some((v) => v.pendingRemoval) && (
                            <div className="mb-3 p-3 rounded-md border border-amber-300 bg-amber-50 text-amber-900 text-sm">
                                Hay variantes marcadas como pendientes de eliminar. Los cambios se aplicarán cuando guardes el producto.
                                Si la variante tiene relaciones o historial se desactivará; si no tiene relaciones se eliminará por completo.
                            </div>
                        )}
                        {/* Tabla de variantes */}
                        <table className="w-full text-sm border mb-2">
                            <thead>
                                <tr className="bg-gray-100">
                                    <th className="p-2">Precio</th>
                                    <th className="p-2">Stock</th>
                                    <th className="p-2">SKU</th>
                                    <th className="p-2">Atributos</th>
                                    <th className="p-2">Descuento (%)</th>
                                    <th className="p-2">Estado</th>
                                    <th className="p-2">Acciones</th>
                                </tr>
                            </thead>
                            <tbody>
                                {variants.map((variant, idx) => {
                                    const variantEnabled = variant.isEnabled ?? true;
                                    const isPendingRemoval = Boolean(variant.pendingRemoval);
                                    return (
                                    <tr
                                        key={variant.id}
                                        className={`border-b ${
                                            isPendingRemoval
                                                ? 'bg-amber-50 opacity-80'
                                                : variantEnabled
                                                    ? ''
                                                    : 'bg-gray-50 opacity-70'
                                        }`}
                                    >
                                        <td className="p-2">{variant.price}</td>
                                        <td className="p-2">{variant.stock}</td>
                                        <td className="p-2">{variant.sku}</td>
                                        <td className="p-2">
                                            {variant.attributes.map((attr) => {
                                                const attrObj = attributes.find(
                                                    (a) =>
                                                        a.id ===
                                                        attr.attributeId
                                                );
                                                return (
                                                    <div key={attr.attributeId}>
                                                        <strong>
                                                            {attrObj?.name}:
                                                        </strong>{" "}
                                                        {attr.value}
                                                    </div>
                                                );
                                            })}
                                        </td>
                                        <td className="p-2">
                                            {variant.discountPercent}
                                        </td>
                                        <td className="p-2">
                                            {isPendingRemoval ? (
                                                <div>
                                                    <span className="text-amber-800 font-medium">Pendiente de eliminar</span>
                                                    <div className="text-xs text-amber-700">Guardar para aplicar</div>
                                                </div>
                                            ) : variantEnabled ? (
                                                <span className="text-green-700 font-medium">Activa</span>
                                            ) : (
                                                <span className="text-gray-600 font-medium">Desactivada</span>
                                            )}
                                        </td>
                                        <td className="p-2">
                                            <div className="flex flex-wrap gap-2">
                                                {isPendingRemoval ? (
                                                    <button
                                                        type="button"
                                                        className="text-blue-600 underline"
                                                        onClick={() => handleUndoRemoveVariant(variant.id)}
                                                    >
                                                        Deshacer
                                                    </button>
                                                ) : (
                                                    <>
                                                        <button
                                                            type="button"
                                                            className={`text-blue-600 underline ${selectedAttributeIds.length === 0 ? 'disabled:cursor-not-allowed': ''}`}
                                                            onClick={() => openEditVariantModal(idx)}
                                                            disabled={selectedAttributeIds.length === 0}
                                                        >
                                                            Editar
                                                        </button>
                                                        {variantEnabled ? (
                                                            <button
                                                                type="button"
                                                                className="text-red-600 underline"
                                                                onClick={() => handleRemoveVariant(variant.id)}
                                                            >
                                                                Eliminar
                                                            </button>
                                                        ) : (
                                                            <button
                                                                type="button"
                                                                className="text-green-700 underline"
                                                                onClick={() => handleReactivateVariant(variant.id)}
                                                            >
                                                                Reactivar
                                                            </button>
                                                        )}
                                                    </>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                        {formErrors.variants && <span className="text-red-500 text-xs">{formErrors.variants}</span>}
                    </div>
                </section>
            </div>

            {/* COLUMNA DERECHA: Activos Visuales */}
            <div className="space-y-6">
                <section className="bg-gray-50 p-4 border rounded-md sticky top-4">
                   {/* --- BLOQUE NUEVO: GALERÍA POR VARIANTE --- */}
                    <div className="flex flex-col mb-4 p-4 bg-gray-50 rounded-lg border-2 border-dashed border-gray-200">
                        <h3 className="text-sm font-bold uppercase text-gray-600 mb-4">3. Galería de Fotos</h3>

                        {/* Selector de Atributo Visual */}
                        <div className="mb-6">
                            <label className="text-xs font-bold text-blue-700 mb-2 block">¿QUÉ ATRIBUTO CAMBIA LA FOTO?</label>
                            <select 
                            className="w-full p-2 border rounded-md bg-white text-sm"
                            value={visualAttributeId || ""}
                            onChange={(e) => setVisualAttributeId(e.target.value || null)}
                            >
                            <option value="">Ninguno (Fotos generales únicamente)</option>
                            {attributes
                                .filter(a => selectedAttributeIds.includes(a.id))
                                .map(a => <option key={a.id} value={a.id}>{a.name}</option>)
                            }
                            </select>
                        </div>

                        {/* Zonas de carga dinámicas basadas en las variantes de la tabla */}
                        <div className="space-y-6">
                            {groupsToRender.map(groupName => (
                            <div key={groupName} className="p-3 bg-white border rounded-md shadow-sm">
                                <div className="flex justify-between items-center mb-2">
                                <span className="text-sm font-bold text-gray-700">Fotos: {groupName}</span>
                                <span className="text-[10px] bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full uppercase">Grupo</span>
                                </div>
                                
                                <input 
                                type="file" 
                                multiple 
                                accept="image/*"
                                className="text-xs w-full mb-3 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-xs file:font-semibold file:bg-blue-50 file:text-blue-700"
                                onChange={(e) => handleGroupedImagesChange(groupName, e.target.files)} 
                                />

                                {/* imagenes a mostar */}
                                <div className="grid grid-cols-4 gap-2">
                                    
                                    {/* A. IMÁGENES QUE YA ESTÁN EN EL SERVIDOR */}
                                    {getVisibleExistingImagesByGroup(groupName).map((img, index, groupImages) => (
                                        <div key={img.id} className="relative aspect-square">
                                        <img 
                                            src={img.url} 
                                            className="w-full h-full object-cover rounded-md border-2 border-blue-200" 
                                            alt="server-image"
                                        />
                                        <div className="absolute left-1 top-1 flex gap-1">
                                            <button
                                                type="button"
                                                onClick={() => moveExistingImage(groupName, img.id, 'up')}
                                                disabled={index === 0}
                                                className="bg-white/90 text-xs px-1 rounded disabled:opacity-40"
                                            >
                                                ↑
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => moveExistingImage(groupName, img.id, 'down')}
                                                disabled={index === groupImages.length - 1}
                                                className="bg-white/90 text-xs px-1 rounded disabled:opacity-40"
                                            >
                                                ↓
                                            </button>
                                        </div>
                                        <button 
                                            type="button"
                                            onClick={() => handleRemoveImage(img.id)}
                                            className="absolute -top-1 -right-1 bg-red-500 text-white rounded-full p-0.5 shadow-md"
                                        >
                                            <IoCloseOutline size={12}/>
                                        </button>
                                        </div>
                                    ))}

                                </div>

                                {/* Preview de imágenes del grupo */}
                                <div className="grid grid-cols-4 gap-2">
                                    {groupedNewImages[groupName]?.map((image, idx, groupImages) => (
                                        <div key={image.id} className="relative aspect-square">
                                        <img 
                                            src={URL.createObjectURL(image.file)} 
                                            className="w-full h-full object-cover rounded-md border" 
                                            alt="preview"
                                        />
                                        <div className="absolute left-1 top-1 flex gap-1">
                                            <button
                                                type="button"
                                                onClick={() => moveNewImage(groupName, image.id, 'up')}
                                                disabled={idx === 0}
                                                className="bg-white/90 text-xs px-1 rounded disabled:opacity-40"
                                            >
                                                ↑
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => moveNewImage(groupName, image.id, 'down')}
                                                disabled={idx === groupImages.length - 1}
                                                className="bg-white/90 text-xs px-1 rounded disabled:opacity-40"
                                            >
                                                ↓
                                            </button>
                                        </div>
                                        <button 
                                            type="button"
                                            onClick={() => removeImageFromGroup(groupName, image.id)}
                                            className="absolute -top-1 -right-1 bg-red-500 text-white rounded-full p-0.5 shadow-md"
                                        >
                                            <IoCloseOutline size={12}/>
                                        </button>
                                        </div>
                                    ))}
                                </div>
                            </div>
                            ))}
                        </div>
                    </div>
                </section>
            </div>
            <div className="fixed inset-x-0 bottom-0 z-50 border-t border-gray-200 bg-white/95 px-5 py-3 shadow-[0_-4px_12px_rgba(0,0,0,0.08)] backdrop-blur sm:px-8">
                <button
                    type="submit"
                    className="btn-primary block px-6 py-3 text-lg disabled:cursor-not-allowed disabled:opacity-60"
                    disabled={isSubmitting}
                >
                    {isSubmitting ? "Guardando..." : "Guardar"}
                </button>
            </div>
            <Toaster
                    position="bottom-right"
                />
            {/* Modal para agregar/editar variante */}
            <Modal open={variantModalOpen} onClose={closeVariantModal} title={editVariantIndex !== null ? "Editar variante" : "Agregar variante"}>
                <div className="flex flex-wrap gap-2 mb-2">
                    <div className="flex flex-col w-full">
                        <label className="text-xs font-semibold mb-1">SKU</label>
                        <input
                            type="text"
                            placeholder="SKU"
                            className="p-2 border rounded-md w-full"
                            value={newVariant.sku}
                            onChange={(e) => setNewVariant((v) => ({ ...v, sku: e.target.value }))}
                        />
                    </div>
                    {hasDifferentPrices && (
                        <div className="flex flex-col w-full">
                            <label className="text-xs font-semibold mb-1">Precio</label>
                            <input
                                type="number"
                                placeholder="Precio"
                                className="p-2 border rounded-md w-full"
                                value={newVariant.price}
                                onChange={(e) => setNewVariant((v) => ({ ...v, price: e.target.value }))}
                            />
                        </div>
                    )}
                    {!isEditingPersistedVariant ? (
                        <div className="flex flex-col w-full">
                            <label className="text-xs font-semibold mb-1">Stock inicial</label>
                            <input
                                type="number"
                                placeholder="Stock"
                                className="p-2 border rounded-md w-full"
                                value={newVariant.stock}
                                onChange={(e) => setNewVariant((v) => ({ ...v, stock: e.target.value }))}
                            />
                        </div>
                    ) : (
                        <div className="w-full rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800">
                            El stock de variantes existentes ya no se edita desde este formulario.
                        </div>
                    )}
                    
                    {/* Campos dinámicos para atributos en variante */}
                    {attributes
                        .filter((attr) => selectedAttributeIds.includes(attr.id))
                        .map((attr) => (
                            <div key={attr.id} className="flex flex-col w-32">
                                <label className="text-xs font-semibold mb-1">{attr.name}</label>
                                <select
                                    className="p-2 border rounded-md"
                                    value={newVariant.attributes.find((a) => a.attributeId === attr.id)?.value || ""}
                                    onChange={(e) => handleAttributeValueChange(attr.id, e.target.value)}
                                >
                                    <option value="">[Seleccione]</option>
                                    {(attr.values ?? []).map((val: any) => (
                                        <option key={val.id} value={val.value}>{val.value}</option>
                                    ))}
                                </select>

                                {creatingValueFor === attr.id ? (
                                    <div className="mt-1 flex flex-col gap-1">
                                        <input
                                            type="text"
                                            autoFocus
                                            placeholder="Nuevo valor"
                                            className="p-1 border rounded-md text-xs w-32"
                                            value={newValueDraft}
                                            onChange={(e) => setNewValueDraft(e.target.value)}
                                            onKeyDown={(e) => {
                                                if (e.key === "Enter") {
                                                    e.preventDefault();
                                                    handleCreateAttributeValue(attr.id, (value) => handleAttributeValueChange(attr.id, value));
                                                }
                                                if (e.key === "Escape") cancelCreateValue();
                                            }}
                                            disabled={isCreatingValue}
                                        />
                                        <div className="flex gap-1">
                                            <button
                                                type="button"
                                                className="bg-green-600 text-white text-[10px] font-bold px-2 py-0.5 rounded disabled:bg-gray-400"
                                                disabled={isCreatingValue}
                                                onClick={() => handleCreateAttributeValue(attr.id, (value) => handleAttributeValueChange(attr.id, value))}
                                            >
                                                {isCreatingValue ? "..." : "Guardar"}
                                            </button>
                                            <button
                                                type="button"
                                                className="text-[10px] text-gray-500 hover:text-gray-700"
                                                onClick={cancelCreateValue}
                                                disabled={isCreatingValue}
                                            >
                                                Cancelar
                                            </button>
                                        </div>
                                    </div>
                                ) : (
                                    <button
                                        type="button"
                                        className="mt-1 text-[10px] font-semibold text-blue-600 hover:text-blue-800 text-left"
                                        onClick={() => openCreateValueFor(attr.id)}
                                    >
                                        + Agregar valor
                                    </button>
                                )}
                            </div>
                        ))}
                    <div className="flex flex-col w-full">
                        <label className="text-xs font-semibold mb-1">Descuento %</label>
                        <input
                            type="number"
                            placeholder="Descuento %"
                            className="p-2 border rounded-md w-full"
                            value={newVariant.discountPercent}
                            onChange={(e) => setNewVariant((v) => ({ ...v, discountPercent: e.target.value }))}
                        />
                    </div>
                    <div className="flex flex-col w-full">
                        <label className="text-xs font-semibold mb-1">Orden</label>
                        <input
                            type="number"
                            placeholder="Orden"
                            className="p-2 border rounded-md w-full"
                            min={0}
                            value={newVariant.order}
                            onChange={(e) => setNewVariant((v) => ({ ...v, order: Number(e.target.value) }))}
                        />
                    </div>
                </div>
                <div className="flex gap-2 justify-end mt-4">
                    <button type="button" className="btn-secondary" onClick={closeVariantModal}>Cancelar</button>
                    <button type="button" className="btn-primary" onClick={handleSaveVariant}>Guardar</button>
                </div>
            </Modal>

            <Modal
                open={!!variantToRemove}
                onClose={() => setVariantToRemove(null)}
                title="Eliminar variante"
            >
                <p className="text-sm text-gray-700 mb-4">
                    ¿Deseas eliminar la variante <span className="font-semibold">{variantToRemove?.label}</span>?
                    Si la variante tiene relaciones o historial (órdenes, movimientos o reservas de stock), se desactivará
                    para que no esté disponible para los clientes. Si no tiene relaciones, se eliminará por completo al guardar.
                </p>
                <div className="flex justify-end gap-2">
                    <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => setVariantToRemove(null)}
                    >
                        Cancelar
                    </button>
                    <button
                        type="button"
                        className="btn-primary bg-red-600 hover:bg-red-700"
                        onClick={confirmRemoveVariant}
                    >
                        Confirmar
                    </button>
                </div>
            </Modal>
        </form>
    );
};
