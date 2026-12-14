import { unstable_cache } from "next/cache";

import { prisma } from "@/lib/prisma";

// Moneda de la empresa default, usada por el JSON-LD de producto. Se cachea
// porque la página de producto también se cachea (revalidate 7 días) y no
// queremos una consulta extra por request.
export const getPublicCompanyCurrency = unstable_cache(
    async (): Promise<string> => {
        try {
            const company = await prisma.company.findFirst({
                orderBy: [
                    { isDefault: "desc" },
                    { isActive: "desc" },
                    { createdAt: "asc" },
                ],
                select: { currency: true },
            });

            return company?.currency?.trim() || "ARS";
        } catch (error) {
            console.error("Error fetching company currency:", error);
            return "ARS";
        }
    },
    ["public-company-currency"],
    { revalidate: 3600, tags: ["company-currency"] }
);

export interface PublicCompanyBrand {
    name: string;
    logo: string | null;
    phone: string | null;
    email: string | null;
    instagramUrl: string | null;
    tiktokUrl: string | null;
    xUrl: string | null;
}

// Datos de marca para el JSON-LD de Organization/WebSite del root layout.
// Cacheado como la moneda: el layout se comparte en todo el sitio y no queremos
// una consulta por request. Ante un error de BD caemos a valores seguros.
export const getPublicCompanyBrand = unstable_cache(
    async (): Promise<PublicCompanyBrand> => {
        const fallback: PublicCompanyBrand = {
            name: "iOS Pro",
            logo: null,
            phone: null,
            email: null,
            instagramUrl: null,
            tiktokUrl: null,
            xUrl: null,
        };

        try {
            const company = await prisma.company.findFirst({
                orderBy: [
                    { isDefault: "desc" },
                    { isActive: "desc" },
                    { createdAt: "asc" },
                ],
                select: {
                    name: true,
                    logo: true,
                    phone: true,
                    email: true,
                    instagramUrl: true,
                    tiktokUrl: true,
                    xUrl: true,
                },
            });

            if (!company) return fallback;

            return {
                name: company.name?.trim() || fallback.name,
                logo: company.logo?.trim() || null,
                phone: company.phone?.trim() || null,
                email: company.email?.trim() || null,
                instagramUrl: company.instagramUrl?.trim() || null,
                tiktokUrl: company.tiktokUrl?.trim() || null,
                xUrl: company.xUrl?.trim() || null,
            };
        } catch (error) {
            console.error("Error fetching company brand:", error);
            return fallback;
        }
    },
    ["public-company-brand"],
    { revalidate: 3600, tags: ["company-brand"] }
);
