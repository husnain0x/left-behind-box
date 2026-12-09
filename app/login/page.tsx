import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/login-form";
import { isAuthConfigured } from "@/lib/auth";
import { getStaff } from "@/lib/staff-session";
import { itemIdPattern } from "@/lib/claims";

export const metadata: Metadata = { title: "Staff login" };
export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ item?: string }> }) {
  const { item } = await searchParams;
  const destination = typeof item === "string" && itemIdPattern.test(item) ? `/?item=${item}` : "/";
  if (await getStaff()) redirect(destination);

  return (
    <main className="shell page login-page">
      <section className="login-card" aria-labelledby="login-title">
        <div className="login-intro">
          <div className="hero-pattern" aria-hidden="true"><span /><span /><span /></div>
          <h1 id="login-title">Staff login</h1>
          <p>Sign in to open the lost property register.</p>
        </div>
        {isAuthConfigured() ? <LoginForm destination={destination} /> : (
          <p className="database-notice login-notice" role="alert">
            Staff login needs to be set up. Run npm.cmd run db:setup and npm.cmd run staff:setup, then restart the preview.
          </p>
        )}
      </section>
    </main>
  );
}
