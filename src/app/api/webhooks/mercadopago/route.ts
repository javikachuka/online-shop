import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { MercadoPagoConfig, Payment } from 'mercadopago';
import { sendOrderPaymentConfirmationEmail, sendPaidSaleNotificationEmail } from '@/lib/order-email';
import { applyStockChange } from '@/lib/stock-movements';
import { StockMovementType } from '@prisma/client';
import { verifyMercadoPagoSignature } from '@/lib/mercadopago/signature';

const mercadopago = new MercadoPagoConfig({
    accessToken: process.env.MERCADO_PAGO_ACCESS_TOKEN!
});

/**
 * Webhook idempotente de MercadoPago
 * Procesa notificaciones de pago y actualiza estados de orden
 */
export async function POST(request: NextRequest) {
    let body: any;

    try {
        body = await request.json();
    } catch {
        console.error('❌ Webhook MP con body inválido');
        return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    const { searchParams } = request.nextUrl;

    // MP firma el id del recurso: si viene en el query string se usa ese, si no el del body.
    const dataId =
        searchParams.get('data.id') ??
        searchParams.get('id') ??
        (body?.data?.id !== undefined && body?.data?.id !== null ? String(body.data.id) : null);

    const signatureCheck = verifyMercadoPagoSignature({
        xSignature: request.headers.get('x-signature'),
        xRequestId: request.headers.get('x-request-id'),
        dataId,
    });

    if (!signatureCheck.ok) {
        const isConfigError = signatureCheck.reason === 'missing_secret';

        console.error('🔒 Webhook MP rechazado:', signatureCheck.reason, { dataId });

        return NextResponse.json(
            { error: isConfigError ? 'Webhook secret no configurado' : 'Invalid signature' },
            { status: isConfigError ? 500 : 401 }
        );
    }

    try {
        console.log('🔔 Webhook MP recibido:', JSON.stringify(body, null, 2));

        // Verificar que sea una notificación de pago
        if (body.type !== 'payment') {
            console.log('ℹ️  Notificación no es de pago, ignorando');
            return NextResponse.json({ status: 'ignored' });
        }

        const paymentId = body.data?.id;
        if (!paymentId) {
            console.error('❌ Payment ID no encontrado en webhook');
            return NextResponse.json({ error: 'Payment ID required' }, { status: 400 });
        }

        // Procesar el pago de forma idempotente
        const result = await processPaymentWebhook(paymentId);

        return NextResponse.json(result);

    } catch (error) {
        console.error('❌ Error procesando webhook MP:', error);
        return NextResponse.json(
            { error: 'Internal server error' }, 
            { status: 500 }
        );
    }
}

/**
 * Procesa un pago de forma idempotente - FLUJO HÍBRIDO
 * Verifica si el frontend ya procesó el pago antes de procesar
 */
async function processPaymentWebhook(paymentId: string) {
    console.log('🔍 Procesando pago webhook (flujo híbrido):', paymentId);

    try {
        // 1. VERIFICAR SI YA FUE PROCESADO POR FRONTEND O WEBHOOK PREVIO (idempotencia)
        const existingOrderByTransaction = await prisma.order.findFirst({
            where: { 
                transactionId: paymentId,
                paymentStatus: 'approved',
                isPaid: true
            }
        });

        if (existingOrderByTransaction) {
            console.log('✅ Pago ya procesado por frontend/webhook anterior:', paymentId);
            return { 
                status: 'already_processed_by_frontend', 
                orderId: existingOrderByTransaction.id,
                orderStatus: existingOrderByTransaction.orderStatus
            };
        }

        // 2. Obtener información del pago desde MercadoPago
        const payment = await new Payment(mercadopago).get({ id: paymentId });
        
        if (!payment) {
            throw new Error(`Pago ${paymentId} no encontrado en MercadoPago`);
        }

        console.log('💳 Información del pago MP:', {
            id: payment.id,
            status: payment.status,
            external_reference: payment.external_reference,
            transaction_amount: payment.transaction_amount
        });

        const sessionTokenOrOrderId = payment.external_reference;
        if (!sessionTokenOrOrderId) {
            throw new Error('External reference (sessionToken o orderID) no encontrado');
        }

        // 3. Buscar orden existente por transactionId o crear desde sesión
        let order = await prisma.order.findFirst({
            where: { transactionId: paymentId },
            include: {
                OrderItem: {
                    include: {
                        variant: true
                    }
                }
            }
        });

        // Si no hay orden, intentar crearla desde OrderSession
        if (!order) {
            console.log('📄 Orden no encontrada, intentando crear desde OrderSession...');
            const { createOrderFromSession } = await import('@/actions/checkout/create-order-from-session');
            const result = await createOrderFromSession(sessionTokenOrOrderId, paymentId);
            
            if (result.ok && result.orderId) {
                order = await prisma.order.findUnique({
                    where: { id: result.orderId },
                    include: {
                        OrderItem: {
                            include: {
                                variant: true
                            }
                        }
                    }
                });
            }
        }

        if (!order) {
            throw new Error(`No se pudo crear/encontrar orden para ${sessionTokenOrOrderId}`);
        }

        // 4. VERIFICAR SI EL FRONTEND YA PROCESÓ ESTA ORDEN ESPECÍFICA
        if (order.paymentStatus === 'approved' && order.isPaid) {
            console.log('✅ Orden ya procesada por frontend - webhook descartado');
            return { 
                status: 'already_processed_by_frontend', 
                orderId: order.id,
                message: 'Orden ya procesada por el frontend'
            };
        }

        // 5. Verificar que la orden esté en estado válido para actualizar
        if (order.orderStatus === 'cancelled' || order.orderStatus === 'expired') {
            console.log('⚠️  Orden está cancelada o expirada, no se puede procesar pago');
            return { 
                status: 'order_invalid', 
                orderId: order.id,
                orderStatus: order.orderStatus
            };
        }

        // 6. Verificar que los montos coincidan
        if (Math.abs(order.total - payment.transaction_amount!) > 0.01) {
            console.error('❌ Monto no coincide:', {
                orderTotal: order.total,
                paymentAmount: payment.transaction_amount
            });
            throw new Error('Monto del pago no coincide con la orden');
        }

        // 7. PROCESAR SOLO SI EL FRONTEND NO LO HIZO
        console.log('🔄 Frontend no procesó - webhook procesando pago');
        const result = await processPaymentByStatusHybrid(
            order,
            payment,
            paymentId
        );

        if (result.status === 'approved_by_webhook' && result.orderId) {
            const emailResult = await sendOrderPaymentConfirmationEmail(result.orderId);
            if (!emailResult.ok) {
                console.error(`⚠️ No se pudo enviar el email de confirmación para la orden ${result.orderId}: ${emailResult.message}`);
            }

            const sellerEmailResult = await sendPaidSaleNotificationEmail(result.orderId);
            if (!sellerEmailResult.ok) {
                console.error(`⚠️ No se pudo notificar al equipo la venta ${result.orderId}: ${sellerEmailResult.message}`);
            }
        }

        console.log('✅ Pago procesado exitosamente por webhook:', result);
        return result;

    } catch (error: any) {
        console.error('❌ Error procesando webhook:', error);
        
        // Log del error para debugging
        await logPaymentWebhookError(paymentId, error.message);
        
        throw error;
    }
}

/**
 * Procesa el pago según su estado en MercadoPago - FLUJO HÍBRIDO
 * Actualiza órdenes que no fueron procesadas por el frontend
 */
async function processPaymentByStatusHybrid(order: any, payment: any, paymentId: string) {
    return await prisma.$transaction(async (tx) => {
        
        switch (payment.status) {
            case 'approved':
                console.log('✅ Pago aprobado por webhook, actualizando orden a paid');
                
                // Actualizar orden a paid
                await tx.order.update({
                    where: { id: order.id },
                    data: {
                        orderStatus: 'paid',
                        isPaid: true,
                        paidAt: payment.date_approved ? new Date(payment.date_approved) : new Date(),
                        paymentStatus: 'approved',
                        transactionId: paymentId
                    }
                });

                // Descontar stock definitivamente y completar reservas
                await completeStockReservation(tx, order, payment.external_reference);

                return { 
                    status: 'approved_by_webhook', 
                    orderId: order.id,
                    message: 'Pago aprobado por webhook y stock actualizado'
                };

            case 'rejected':
            case 'cancelled':
                console.log('❌ Pago rechazado/cancelado por webhook');
                
                // Actualizar orden a cancelled
                await tx.order.update({
                    where: { id: order.id },
                    data: {
                        orderStatus: 'cancelled',
                        isPaid: false,
                        paymentStatus: payment.status,
                        transactionId: paymentId
                    }
                });

                // Liberar stock reservado
                await releaseStockReservation(tx, order, payment.external_reference);

                return { 
                    status: 'cancelled_by_webhook', 
                    orderId: order.id,
                    message: 'Pago cancelado por webhook y stock liberado'
                };

            case 'pending':
            case 'in_process':
                console.log('⏳ Pago pendiente por webhook');
                
                // Solo actualizar el payment ID para tracking
                await tx.order.update({
                    where: { id: order.id },
                    data: {
                        paymentStatus: payment.status,
                        transactionId: paymentId
                    }
                });

                return { 
                    status: 'pending_by_webhook', 
                    orderId: order.id,
                    message: 'Pago en proceso de validación por webhook'
                };

            default:
                console.log('⚠️  Estado de pago desconocido por webhook:', payment.status);
                
                await tx.order.update({
                    where: { id: order.id },
                    data: {
                        paymentStatus: payment.status,
                        transactionId: paymentId
                    }
                });

                return { 
                    status: 'unknown_by_webhook', 
                    orderId: order.id,
                    paymentStatus: payment.status
                };
        }
    });
}

/**
 * Completa la reserva de stock y descuenta definitivamente
 */
async function completeStockReservation(tx: any, order: any, fallbackKey?: string) {
    const reservationKeys = [order.id];
    if (fallbackKey && fallbackKey !== order.id) {
        reservationKeys.push(fallbackKey);
    }

    // Completar reservas de stock activas asociadas a la orden
    await tx.stockReservation.updateMany({
        where: {
            orderKey: { in: reservationKeys },
            status: 'ACTIVE'
        },
        data: {
            status: 'COMPLETED',
            completedAt: new Date()
        }
    });

    // Descontar stock definitivamente
    for (const item of order.OrderItem) {
        await applyStockChange({
            tx,
            variantId: item.variantId,
            type: StockMovementType.SALE,
            quantityDelta: -item.quantity,
            reason: 'MercadoPago webhook approved payment',
            orderId: order.id,
        });
    }

    console.log('📦 Stock descontado definitivamente para orden:', order.id);
}

/**
 * Libera la reserva de stock
 */
async function releaseStockReservation(tx: any, order: any, fallbackKey?: string) {
    const reservationKeys = [order.id];
    if (fallbackKey && fallbackKey !== order.id) {
        reservationKeys.push(fallbackKey);
    }

    await tx.stockReservation.updateMany({
        where: {
            orderKey: { in: reservationKeys },
            status: 'ACTIVE'
        },
        data: {
            status: 'RELEASED',
            releasedAt: new Date()
        }
    });

    console.log('🔓 Stock liberado para orden:', order.id);
}

/**
 * Log de errores de webhook para debugging
 */
async function logPaymentWebhookError(paymentId: string, error: string) {
    try {
        // Podrías crear una tabla de logs si quieres persistir esto
        console.error('📝 Log de error webhook:', {
            paymentId,
            error,
            timestamp: new Date().toISOString()
        });
    } catch (logError) {
        console.error('Error logging webhook error:', logError);
    }
}