import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { RegisterForm } from "@/components/register-form";
import { isAuthConfigured } from "@/lib/auth";
import { getStaff } from "@/lib/staff-session";

export const metadata: Metadata = { title: "Create account" };
export const dynamic = "force-dynamic";

export default async function RegisterPage() {
  if (await getStaff()) redirect("/dashboard");

  return (
    <main className="shell page login-page">
      <section className="login-card" aria-labelledby="register-title">
        <div className="login-intro">
          <div className="hero-pattern" aria-hidden="true"><span /><span /><span /></div>
          <p className="eyebrow hero-eyebrow"><span /> Evaluator Onboarding</p>
          <h1 id="register-title">Create account</h1>
          <p>Register for a private sandbox workspace to test AI semantic matching, ambiguity handling, and full register workflows.</p>
        </div>
        {isAuthConfigured() ? (
          <div className="auth-form-pane">
            <RegisterForm />
            <p className="auth-switch">
              Already have an account? <Link href="/login">Sign in</Link>
            </p>
          </div>
        ) : (
          <p className="database-notice login-notice" role="alert">
            Authentication needs to be set up before accounts can be created.
          </p>
        )}
      </section>
    </main>
  );
}
