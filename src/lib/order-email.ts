import { prisma } from '@/lib/prisma';
import { EmailService } from '@/lib/email';

function buildShippingAddress(order: {
  OrderAddress: {
    firstName: string;
    lastName: string;
    address: string;
    address2: string | null;
    city: string;
    postalCode: string;
  } | null;
}) {
  if (!order.OrderAddress) return undefined;

  const { firstName, lastName, address, address2, city, postalCode } = order.OrderAddress;

  return [
    `${firstName} ${lastName}`.trim(),
    address,
    address2,
    city,
    postalCode,
  ]
    .filter(Boolean)
    .join(', ');
}

async function getOrderEmailContext(orderId: string) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      user: true,
      company: true,
      paymentMethod: true,
      OrderItem: {
        include: {
          product: true,
        },
      },
      OrderAddress: true,
    },
  });

  if (!order) {
    throw new Error('Orden no encontrada');
  }

  return {
    order,
    customerName: `${order.user.firstName} ${order.user.lastName}`.trim(),
    customerEmail: order.user.email,
    customerPhone: order.OrderAddress?.phone ?? null,
    items: order.OrderItem.map((item) => ({
      name: item.product.title,
      quantity: item.quantity,
      price: item.price,
    })),
    shippingAddress: buildShippingAddress(order),
  };
}

function buildOrderEmailPayload(context: Awaited<ReturnType<typeof getOrderEmailContext>>) {
  const { order, customerName, items, shippingAddress } = context;

  return {
    orderId: order.id,
    customerName,
    items,
    subTotal: order.subTotal,
    discounts: order.discounts,
    shippingCost: order.shippingCost,
    freeShipping: order.freeShipping,
    deliveryMethod: order.deliveryMethod,
    total: order.total,
    shippingAddress,
    paymentMethodName: order.paymentMethod?.name ?? undefined,
  };
}

function buildSellerPayload(context: Awaited<ReturnType<typeof getOrderEmailContext>>) {
  return {
    ...buildOrderEmailPayload(context),
    customerEmail: context.customerEmail,
    customerPhone: context.customerPhone,
  };
}

async function notifySeller(
  orderId: string,
  eventLabel: string,
  options: { claimPaidNotification?: boolean } = {}
): Promise<{ ok: boolean; message: string }> {
  try {
    if (options.claimPaidNotification) {
      // Claim atómico: solo el primer proceso (frontend o webhook) marca la orden
      // como notificada y envía el mail, evitando duplicados por concurrencia.
      const claim = await prisma.order.updateMany({
        where: {
          id: orderId,
          isPaid: true,
          sellerPaidNotifiedAt: null,
        },
        data: { sellerPaidNotifiedAt: new Date() },
      });

      if (claim.count === 0) {
        return { ok: true, message: 'El mail interno ya fue enviado para esta orden' };
      }
    }

    const context = await getOrderEmailContext(orderId);
    const emailService = EmailService.getInstance();
    const result = await emailService.sendSellerOrderNotificationEmail(
      buildSellerPayload(context),
      eventLabel
    );

    return {
      ok: true,
      message: result.sent
        ? result.message
        : `${result.message} (notificación omitida)`,
    };
  } catch (error) {
    console.error('Error in notifySeller:', error);
    return { ok: false, message: 'Error enviando notificación interna de venta' };
  }
}

export async function sendNewOfflineOrderNotificationEmail(orderId: string) {
  return notifySeller(orderId, 'Nuevo pedido offline pendiente');
}

export async function sendPaidSaleNotificationEmail(orderId: string) {
  return notifySeller(orderId, 'Pago confirmado - Venta', { claimPaidNotification: true });
}

export async function sendOrderPaymentConfirmationEmail(orderId: string): Promise<{
  ok: boolean;
  message: string;
}> {
  try {
    const context = await getOrderEmailContext(orderId);
    const emailService = EmailService.getInstance();
    await emailService.sendOrderConfirmationEmail(
      context.customerEmail,
      buildOrderEmailPayload(context)
    );

    return {
      ok: true,
      message: 'Email de confirmación de pago enviado correctamente',
    };
  } catch (error) {
    console.error('Error in sendOrderPaymentConfirmationEmail:', error);

    return {
      ok: false,
      message: 'Error enviando email de confirmación de pago',
    };
  }
}

export async function sendOrderTransferInstructionsEmail(orderId: string): Promise<{
  ok: boolean;
  message: string;
}> {
  try {
    const context = await getOrderEmailContext(orderId);
    const emailService = EmailService.getInstance();
    await emailService.sendTransferInstructionsEmail(context.customerEmail, {
      ...buildOrderEmailPayload(context),
      paymentMethodName: context.order.paymentMethod?.name ?? 'Transferencia bancaria',
    }, {
      bankName: context.order.company?.bankName ?? undefined,
      accountHolder: context.order.company?.accountHolder ?? undefined,
      cbu: context.order.company?.cbu ?? undefined,
      cvu: context.order.company?.cvu ?? undefined,
      alias: context.order.company?.alias ?? undefined,
      accountNumber: context.order.company?.accountNumber ?? undefined,
      reservationHours: 12,
    });

    return {
      ok: true,
      message: 'Email con instrucciones de transferencia enviado correctamente',
    };
  } catch (error) {
    console.error('Error in sendOrderTransferInstructionsEmail:', error);

    return {
      ok: false,
      message: 'Error enviando email con instrucciones de transferencia',
    };
  }
}
