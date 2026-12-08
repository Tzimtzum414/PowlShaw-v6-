import type { Metadata } from "next";
import { connection } from "next/server";
import { LoginForm } from "@/components/auth/AuthForms";
import { SITE_COPY } from "@/config/site-copy";

export const instant = false;

export const metadata: Metadata = {
  title: SITE_COPY.pages.auth.loginTitle,
  description: SITE_COPY.pages.auth.loginLead,
  robots: { index: false, follow: false },
};

export default async function LoginPage() {
  await connection();
  return (
    <div className="py-[var(--spacing-1)]">
      <LoginForm />
    </div>
  );
}
