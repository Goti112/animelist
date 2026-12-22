import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ResetPasswordForm } from "@/components/auth/PasswordResetForms";
import { canResetPassword } from "@/server/auth/auth";

export const metadata: Metadata = { title: "Choose a new password", robots: { index: false } };

export default function ResetPasswordPage() {
  if (!canResetPassword) notFound();
  return <ResetPasswordForm />;
}
