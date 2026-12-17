import type { Metadata } from "next";
import { auth } from "@/auth.config";
import { redirect } from "next/navigation";
import { Toaster } from "sonner";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();

  if (!session?.user) {
    redirect("/auth/login?redirectTo=/admin");
  }

  if (session.user.role !== "admin") {
    redirect("/");
  }

  return (
    <>
      {children}
      {/* Un único Toaster por layout: así los toasts sobreviven a la
          navegación entre pantallas del admin (ej. duplicar producto). */}
      <Toaster position="bottom-right" />
    </>
  );
}