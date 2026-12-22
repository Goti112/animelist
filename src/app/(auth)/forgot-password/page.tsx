import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ForgotPasswordForm } from "@/components/auth/PasswordResetForms";
import { canResetPassword } from "@/server/auth/auth";

export const metadata: Metadata = { title: "Forgot your password?", robots: { index: false } };

export default function ForgotPasswordPage() {
  if (!canResetPassword) notFound();
  return <ForgotPasswordForm />;
}
