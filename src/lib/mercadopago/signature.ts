import crypto from 'node:crypto';

/**
 * Verificación de la firma HMAC que Mercado Pago envía en el header `x-signature`.
 *
 * Mercado Pago no firma el body: firma un "manifest" armado con el id del recurso,
 * el `x-request-id` y el timestamp:
 *
 *   id:<data.id>;request-id:<x-request-id>;ts:<ts>;
 *
 * El header llega como `ts=<timestamp>,v1=<hmac-sha256-hex>`.
 *
 * @see https://www.mercadopago.com.ar/developers/es/docs/your-integrations/notifications/webhooks#editor_5
 */

type VerificationFailureReason =
    | 'missing_secret'
    | 'missing_signature'
    | 'missing_data_id'
    | 'malformed_signature'
    | 'invalid_signature';

export type MercadoPagoSignatureResult =
    | { ok: true }
    | { ok: false; reason: VerificationFailureReason };

interface VerifyMercadoPagoSignatureParams {
    xSignature: string | null;
    xRequestId: string | null;
    dataId: string | number | null | undefined;
}

const parseSignatureHeader = (header: string): { ts?: string; v1?: string } => {
    return header.split(',').reduce<{ ts?: string; v1?: string }>((acc, part) => {
        const separatorIndex = part.indexOf('=');
        if (separatorIndex === -1) {
            return acc;
        }

        const key = part.slice(0, separatorIndex).trim();
        const value = part.slice(separatorIndex + 1).trim();

        if (key === 'ts' || key === 'v1') {
            acc[key] = value;
        }

        return acc;
    }, {});
};

/**
 * Verifica la firma del webhook de Mercado Pago. Fail closed: si falta el secreto
 * o la firma, la notificación se rechaza.
 */
export const verifyMercadoPagoSignature = ({
    xSignature,
    xRequestId,
    dataId,
}: VerifyMercadoPagoSignatureParams): MercadoPagoSignatureResult => {
    const secret = process.env.MERCADOPAGO_WEBHOOK_SECRET;

    if (!secret) {
        return { ok: false, reason: 'missing_secret' };
    }

    if (!xSignature) {
        return { ok: false, reason: 'missing_signature' };
    }

    if (dataId === null || dataId === undefined || dataId === '') {
        return { ok: false, reason: 'missing_data_id' };
    }

    const { ts, v1 } = parseSignatureHeader(xSignature);

    if (!ts || !v1) {
        return { ok: false, reason: 'malformed_signature' };
    }

    // MP pide pasar el id a minúsculas cuando es alfanumérico; para ids numéricos es inocuo.
    const manifest = `id:${String(dataId).toLowerCase()};request-id:${xRequestId ?? ''};ts:${ts};`;
    const expectedSignature = crypto
        .createHmac('sha256', secret)
        .update(manifest)
        .digest('hex');

    const expectedBuffer = Buffer.from(expectedSignature, 'hex');
    const receivedBuffer = Buffer.from(v1.toLowerCase(), 'hex');

    if (
        expectedBuffer.length === 0 ||
        expectedBuffer.length !== receivedBuffer.length ||
        !crypto.timingSafeEqual(expectedBuffer, receivedBuffer)
    ) {
        return { ok: false, reason: 'invalid_signature' };
    }

    return { ok: true };
};
