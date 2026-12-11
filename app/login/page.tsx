import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/login-form";
import { isAuthConfigured } from "@/lib/auth";
import { getStaff } from "@/lib/staff-session";
import { itemIdPattern } from "@/lib/claims";

export const metadata: Metadata = { title: "Sign in" };
export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ item?: string }> }) {
  const { item } = await searchParams;
  const destination = typeof item === "string" && itemIdPattern.test(item) ? `/items?item=${item}` : "/dashboard";
  if (await getStaff()) redirect(destination);

  return (
    <main className="shell page login-page">
      <section className="login-card" aria-labelledby="login-title">
        <div className="login-intro">
          <div className="hero-pattern" aria-hidden="true"><span /><span /><span /></div>
          <p className="eyebrow hero-eyebrow"><span /> Staff &amp; Evaluator Access</p>
          <h1 id="login-title">Sign in</h1>
          <p>Sign in to open your dashboard, found-property register, and AI matching workflow.</p>
        </div>
        {isAuthConfigured() ? (
          <div className="auth-form-pane">
            <LoginForm destination={destination} />
            <p className="auth-switch">
              New evaluator? <Link href="/register">Create an isolated workspace account</Link>
            </p>
          </div>
        ) : (
          <p className="database-notice login-notice" role="alert">
            Authentication needs to be set up. Run npm.cmd run db:setup and npm.cmd run staff:setup, then restart the preview.
          </p>
        )}
      </section>
    </main>
  );
}
