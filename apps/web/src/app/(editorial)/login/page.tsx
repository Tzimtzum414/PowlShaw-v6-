import type { Metadata } from "next";
import { LoginForm } from "@/components/auth/AuthForms";
import { SITE_COPY } from "@/config/site-copy";

export const metadata: Metadata = {
  title: SITE_COPY.pages.auth.loginTitle,
  description: SITE_COPY.pages.auth.loginLead,
  robots: { index: false, follow: false },
};

export default function LoginPage() {
  return (
    <div className="py-[var(--spacing-1)]">
      <LoginForm />
    </div>
  );
}
