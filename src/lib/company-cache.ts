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
