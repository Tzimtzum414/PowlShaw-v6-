import type { Metadata } from "next";
import { connection } from "next/server";
import { RegisterForm } from "@/components/auth/AuthForms";
import { SITE_COPY } from "@/config/site-copy";

export const instant = false;

export const metadata: Metadata = {
  title: SITE_COPY.pages.auth.registerTitle,
  description: SITE_COPY.pages.auth.registerLead,
  robots: { index: false, follow: false },
};

export default async function RegisterPage() {
  await connection();
  return (
    <div className="py-[var(--spacing-1)]">
      <RegisterForm />
    </div>
  );
}
