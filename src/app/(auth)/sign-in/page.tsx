import type { Metadata } from "next";
import { AuthForm } from "@/components/auth/AuthForm";
import { canResetPassword, googleSignIn } from "@/server/auth/auth";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage() {
  return <AuthForm mode="sign-in" google={googleSignIn !== null} reset={canResetPassword} />;
}
