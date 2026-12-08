import type { Metadata } from "next";
import { connection } from "next/server";
import { ResetPasswordForm } from "@/components/auth/AuthForms";
import { SITE_COPY } from "@/config/site-copy";

export const instant = false;

export const metadata: Metadata = {
  title: SITE_COPY.pages.auth.resetTitle,
  description: SITE_COPY.pages.auth.resetLead,
  robots: { index: false, follow: false },
};

export default async function ResetPasswordPage() {
  await connection();
  return (
    <div className="py-[var(--spacing-1)]">
      <ResetPasswordForm />
    </div>
  );
}
