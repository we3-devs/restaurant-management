"use client"

import { useEffect, useState } from "react"
import QRCode from "qrcode"

import { Skeleton } from "@rms/ui/skeleton"
import { BrandedQrPoster } from "@rms/ui/branded-qr-poster"
import { useBranding } from "@rms/api-client/hooks/use-branding"

/** Renders the guest self-ordering QR for a table, linking into this app's own /guest?table= page. */
export function TableQrCode({ value, tableLabel, size = 176, plain = false }: { value: string; tableLabel: string; size?: number; plain?: boolean }) {
  const [dataUrl, setDataUrl] = useState<string | null>(null)
  const branding = useBranding()

  useEffect(() => {
    let cancelled = false
    QRCode.toDataURL(value, { width: size * 2, margin: 1, errorCorrectionLevel: "M" })
      .then((url) => {
        if (!cancelled) setDataUrl(url)
      })
      .catch(() => {
        // Failed to render — nothing sensible to fall back to here.
      })
    return () => {
      cancelled = true
    }
  }, [value, size])

  if (!dataUrl) {
    return <Skeleton style={{ width: size, height: size }} className="rounded-lg" />
  }

  if (plain) return <img src={dataUrl} alt={`Guest ordering QR for ${tableLabel}`} width={size} height={size} className="block rounded-lg" />

  return <BrandedQrPoster qrDataUrl={dataUrl} tableLabel={tableLabel} branding={branding} />
}
