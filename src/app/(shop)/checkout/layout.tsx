import type { Metadata } from "next";
import { auth } from "@/auth.config";
import { redirect } from "next/navigation";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default async function CheckoutLayout({
 children
}: {
 children: React.ReactNode;
}) {
    const session = await auth();

    if (!session?.user) {
        redirect("/auth/login?redirectTo=/checkout/address");
    }

    return (
        <>
            {children}
        </>
    );
}