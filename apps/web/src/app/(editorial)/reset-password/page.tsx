import type { Metadata } from "next";
import { ResetPasswordForm } from "@/components/auth/AuthForms";
import { SITE_COPY } from "@/config/site-copy";

export const metadata: Metadata = {
  title: SITE_COPY.pages.auth.resetTitle,
  description: SITE_COPY.pages.auth.resetLead,
  robots: { index: false, follow: false },
};

export default function ResetPasswordPage() {
  return (
    <div className="py-[var(--spacing-1)]">
      <ResetPasswordForm />
    </div>
  );
}
