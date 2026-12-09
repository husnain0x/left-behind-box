"use client";

import Image from "next/image";
import { useState } from "react";
import { Button } from "@/components/ui/button";

export function PrintLabel({ id }: { id: string }) {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  return <>
    <Image src={`/api/items/${id}/label`} width={256} height={256} unoptimized
      alt={`Staff QR code for ${id}`} onLoad={() => setReady(true)} onError={() => setFailed(true)} />
    {failed && <p className="label-instructions field-error" role="alert">The QR code couldn’t load. Refresh to try again.</p>}
    <Button type="button" className="print-label-button" disabled={!ready} onClick={() => window.print()}>Print label</Button>
  </>;
}
