import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function Forbidden() {
  return (
    <main className="shell page">
      <div className="access-denied form-panel">
        <span className="section-icon"><ShieldAlert aria-hidden="true" size={19} /></span>
        <h1>Access denied</h1>
        <p>Your account role doesn’t have access to this page.</p>
        <Button asChild variant="outline"><Link href="/dashboard">Back to dashboard</Link></Button>
      </div>
    </main>
  );
}
