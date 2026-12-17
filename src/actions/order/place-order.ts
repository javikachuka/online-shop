'use server'

import { auth } from "@/auth.config";
import { Address, PaymentMethod } from "@/interfaces";
import { calculateShippingCost } from "@/actions/shipping/calculate-shipping";
import { prisma } from "@/lib/prisma";
import { sendNewOfflineOrderNotificationEmail, sendOrderTransferInstructionsEmail } from "@/lib/order-email";
import { applyStockChange } from "@/lib/stock-movements";
import { StockMovementType } from "@prisma/client";
import { buildOrderAnalyticsSummary } from "@/lib/analytics/order-analytics";
import * as Sentry from "@sentry/nextjs";


interface ProductToOrder {
  variantId: string;
  quantity: number;
}

export async function placeOrder(productIds: ProductToOrder[], address: Address, selectedPayment: PaymentMethod ) {
    const session = await auth();
    const userId = session?.user?.id;
    if (!userId) {
        return {
            ok: false,
            error: 'User not authenticated'
        }
    }

    if(!selectedPayment){
        return {
            ok: false,
            error: 'You must select a method payment'
        }
    }

    console.log("productsID",productIds.map(product => product.variantId));
    
    const requestedVariantIds = new Set(productIds.map(product => product.variantId));

    const [products, paymentMethod] = await Promise.all([
        prisma.productVariant.findMany({
            where: {
                id: {
                    in: productIds.map(product => product.variantId)
                },
                isEnabled: true,
                product: { isEnabled: true }
            },
            select: {
                id: true,
                sku: true,
                price: true,
                stock: true,
                discountPercent: true,
                product: {
                    select: {
                        id: true,
                        title: true,
                        slug: true,
                    }
                },
            }
        }),
        prisma.paymentMethod.findFirst({
            where: {
                id: selectedPayment.id,
                isEnabled: true
            }
        })
    ]);

    if (products.length !== requestedVariantIds.size) {
        return {
            ok: false,
            message: 'Algunos productos ya no están disponibles'
        }
    }

    if (!paymentMethod) {
        return {
            ok: false,
            message: 'El método de pago seleccionado no está disponible'
        }
    }

    console.log(products);
    

    const itemsInOrder = productIds.reduce(( count, product) => count + product.quantity, 0);

    const {subTotal, tax, total: totalSinMetodoPago, discounts: discountsPorVariante} = productIds.reduce((totals, item) => {

        const productQuantity = item.quantity;
        const product = products.find(p => p.id === item.variantId);
        
        if(!product) {
            throw new Error(`Producto ${item.variantId} no encontrado`);
        }

        const subTotal = productQuantity * product.price;
        const discount = product.discountPercent ? (product.price * (product.discountPercent / 100)) : 0

        totals.subTotal += subTotal;
        // totals.tax += subTotal * 0.21; // Assuming a tax rate of 21%
        totals.tax += 0; // TODO - Temporarily set to 0, adjust as needed
        // totals.total += subTotal + (subTotal * 0.21);

        totals.discounts = totals.discounts ? totals.discounts + (discount * productQuantity) : (discount * productQuantity)

        totals.total += subTotal + 0 - (discount * productQuantity); // subtotal + tax - discounts

        return totals;
    }, { subTotal: 0, tax: 0, discounts: 0 ,total: 0 });

    // Calcular costo de envío
    const shippingInfo = await calculateShippingCost(address, subTotal, discountsPorVariante);

    // Descuento por método de pago (SOLO sobre productos, NO sobre envío)
    let paymentDiscount = 0;
    if (paymentMethod.discountPercent && paymentMethod.discountPercent > 0) {
        paymentDiscount = ((subTotal - discountsPorVariante) * (paymentMethod.discountPercent / 100));
    }

    // Suma total de descuentos (variante + método de pago)
    const discounts = discountsPorVariante + paymentDiscount;
    const total = subTotal + tax + shippingInfo.cost - discounts;

    console.log({subTotal, tax, shippingCost: shippingInfo.cost, freeShipping: shippingInfo.isFree, total, discounts, discountsPorVariante, paymentDiscount});

    try {
        const prismaTx = await prisma.$transaction( async (tx) => {

            const defaultCompany = await tx.company.findFirst();
            if (!defaultCompany) {
                throw new Error('No se encontró una empresa configurada');
            }
            // 1. Validar stock disponible considerando reservas activas (ej: alguien en checkout MP).
            // El descuento se aplica recién cuando existe la orden, para que cada
            // StockMovement quede vinculado con su orderId (issue #23).
            const quantitiesByVariant = new Map<string, number>();
            for (const product of products) {
                const productQuantity = productIds.filter(p => p.variantId === product.id)
                    .reduce((total, p) => total + p.quantity, 0);
                if (productQuantity === 0) {
                    throw new Error(`No se pudo procesar la cantidad solicitada para "${product.product.title}".`);
                }

                const activeReservations = await tx.stockReservation.aggregate({
                    where: {
                        variantId: product.id,
                        status: 'ACTIVE',
                        expiresAt: { gt: new Date() },
                    },
                    _sum: { quantity: true },
                });
                const reservedStock = activeReservations._sum.quantity || 0;
                const availableStock = product.stock - reservedStock;

                if (availableStock < productQuantity) {
                    throw new Error(
                        `Stock insuficiente para ${product.product.title}. ` +
                        `Disponible: ${Math.max(0, availableStock)}, Solicitado: ${productQuantity}`
                    );
                }

                quantitiesByVariant.set(product.id, productQuantity);
            }

            // 2. crear orden
            // Prepara los datos de los items con descuento por variante
            const orderItemsData = productIds.map(p => {
                const product = products.find(product => product.id === p.variantId);
                const discount = product && product.discountPercent ? (product.price * (product.discountPercent / 100)) : 0;
                return {
                    quantity: p.quantity,
                    variantId: p.variantId,
                    productId: product?.product.id ?? '',
                    price: product?.price ?? 0,
                    discount: discount * p.quantity
                };
            });

            // Pedidos offline pendientes: se reservan por 12 hs antes de expirar automáticamente
            const reservationExpiresAt = paymentMethod.type === 'offline'
                ? new Date(Date.now() + 12 * 60 * 60 * 1000)
                : null;

            const order = await tx.order.create({
                data: {
                    userId: userId,
                    itemsInOrder: itemsInOrder,
                    subTotal: subTotal,
                    tax: tax,
                    discounts: discounts,
                    total: total,
                    deliveryMethod: address.deliveryMethod || 'delivery',
                    shippingCost: shippingInfo.cost,
                    freeShipping: shippingInfo.isFree,
                    shippingMethod: shippingInfo.method,
                    paymentMethodId: paymentMethod.id,
                    companyId: defaultCompany.id,
                    reservationExpiresAt,
                    OrderItem: {
                        createMany: {
                            data: orderItemsData
                        }
                    }
                }
            });

            // Obtener los OrderItems recién creados
            const orderItems = await tx.orderItem.findMany({
                where: { orderId: order.id }
            });

            // Crear registros en OrderDiscount para cada item (descuento por variante)
            const orderDiscountsVariant = orderItems.map(item => {
                const product = products.find(product => product.id === item.variantId);
                const percent = product?.discountPercent ?? 0;
                return {
                    orderId: order.id,
                    orderItemId: item.id,
                    type: 'variant',
                    amount: item.discount,
                    percent: percent,
                    description: percent > 0 ? `Descuento variante ${percent}%` : undefined
                };
            }).filter(d => d.amount > 0);

            // Crear registro en OrderDiscount para el descuento por método de pago
            let orderDiscountsPayment: any[] = [];
            if (paymentDiscount > 0) {
                orderDiscountsPayment = [{
                    orderId: order.id,
                    type: 'payment',
                    amount: paymentDiscount,
                    percent: paymentMethod.discountPercent,
                    description: `Descuento por método de pago (${paymentMethod.name})`
                }];
            }

            // Insertar todos los descuentos
            if (orderDiscountsVariant.length > 0 || orderDiscountsPayment.length > 0) {
                await tx.orderDiscount.createMany({
                    data: [...orderDiscountsVariant, ...orderDiscountsPayment]
                });
            }
    
            //3. crear direccion de orden
            
            const orderAddress = await tx.orderAddress.create({
                data: {
                    orderId: order.id,
                    firstName: address.firstName,
                    lastName: address.lastName,
                    address: address.address,
                    address2: address.address2,
                    postalCode: address.postalCode,
                    city: address.city,
                    countryId: address.country,
                    phone: address.phone
                }
            })

            // 4. Descontar stock ya con la orden persistida: los movimientos
            // quedan trazables con orderId, dentro de la misma transacción.
            const updateStockPromises = products.map((product) =>
                applyStockChange({
                    tx,
                    variantId: product.id,
                    type: StockMovementType.SALE,
                    quantityDelta: -quantitiesByVariant.get(product.id)!,
                    reason: 'Order creation with immediate stock deduction',
                    orderId: order.id,
                    actorUserId: userId,
                })
            );

            const updatedProducts = await Promise.all(updateStockPromises);

            // Verificación de seguridad post-decremento (guarda ante race conditions)
            updatedProducts.forEach(product => {
                if (product.stock < 0) {
                    const productInfo = products.find(p => p.id === product.id);
                    const productTitle = productInfo?.product.title ?? 'el producto seleccionado';
                    throw new Error(`Stock insuficiente para ${productTitle}. Por favor, revisa tu carrito e inténtalo nuevamente.`)
                }
            });

            return {
                updatedProducts,
                order,
                orderAddress
            }
    
        })

        if (paymentMethod.type === 'offline') {
            const emailResult = await sendOrderTransferInstructionsEmail(prismaTx.order.id);
            if (!emailResult.ok) {
                console.error(`⚠️ No se pudo enviar el email de transferencia para la orden ${prismaTx.order.id}: ${emailResult.message}`);
            }

            const sellerEmailResult = await sendNewOfflineOrderNotificationEmail(prismaTx.order.id);
            if (!sellerEmailResult.ok) {
                console.error(`⚠️ No se pudo notificar al equipo la orden offline ${prismaTx.order.id}: ${sellerEmailResult.message}`);
            }
        }

        return {
            ok: true,
            order: prismaTx.order,
            prismaTx: prismaTx,
            analytics: await buildOrderAnalyticsSummary(prismaTx.order.id)
        }
    } catch (error: any) {
        console.log(error?.message);

        const message = typeof error?.message === 'string' ? error.message : '';

        // Errores conocidos y seguros para mostrar al usuario
        const isKnownError =
            message.startsWith('Stock insuficiente para') ||
            message.includes('No se pudo procesar la cantidad solicitada') ||
            message.includes('No se encontrA3 una empresa configurada') ||
            message.includes('Producto');

        if (isKnownError) {
            return {
                ok: false,
                message
            };
        }

        Sentry.captureException(error, {
            tags: { action: "placeOrder" },
            extra: { userId, paymentMethodId: selectedPayment?.id, message },
        });

        // Errores de base de datos u otros
        return {
            ok: false,
            message: 'OcurriA3 un error al procesar la orden. Intenta nuevamente.'
        };
    }

}
// This function simulates placing an order by sending a POST request to an API endpoint.