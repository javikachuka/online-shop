import { validateMercadoPagoPayment } from "@/actions";
import { verifyMercadoPagoSignature } from "@/lib/mercadopago/signature";

export async function POST(request: Request) {
    let body: any;

    try {
        body = await request.json();
    } catch {
        return new Response("Invalid JSON body", { status: 400 });
    }

    const { searchParams } = new URL(request.url);

    // MP firma el id del recurso: si viene en el query string se usa ese, si no el del body.
    const dataId =
        searchParams.get("data.id") ??
        searchParams.get("id") ??
        (body?.data?.id !== undefined && body?.data?.id !== null ? String(body.data.id) : null);

    const signatureCheck = verifyMercadoPagoSignature({
        xSignature: request.headers.get("x-signature"),
        xRequestId: request.headers.get("x-request-id"),
        dataId,
    });

    if (!signatureCheck.ok) {
        const isConfigError = signatureCheck.reason === "missing_secret";

        console.error("🔒 Endpoint de pagos MP rechazado:", signatureCheck.reason, { dataId });

        return new Response(
            isConfigError ? "Webhook secret no configurado" : "Invalid signature",
            { status: isConfigError ? 500 : 401 }
        );
    }

    if (body.type !== "payment") {
        return new Response(null, { status: 200 });
    }

    const paymentId = body.data?.id;
    if (!paymentId) {
        return new Response("Payment ID required", { status: 400 });
    }

    try {
        await validateMercadoPagoPayment(paymentId);
    } catch (error) {
        console.error("Error processing Mercado Pago webhook:", error);
    }

    return new Response(null, { status: 200 });
}
