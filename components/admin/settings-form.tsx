"use client";

import { useRef, useState } from "react";
import { ImageUp, QrCode } from "lucide-react";
import { ErrorBanner, FieldError, Spinner } from "@/components/ui";
import { QR_BUCKET } from "@/lib/config";
import { friendlyError } from "@/lib/errors";
import { getBrowserClient } from "@/lib/supabase/client";
import type { AdminSettings } from "@/lib/types";
import { validateUpiId } from "@/lib/validation";

const MAX_BYTES = 2 * 1024 * 1024;
const TYPES = ["image/png", "image/jpeg", "image/webp"];

/** Path of a file inside our bucket, from its public URL. */
function storagePath(url: string | null): string | null {
  if (!url) return null;
  const marker = `/storage/v1/object/public/${QR_BUCKET}/`;
  const i = url.indexOf(marker);
  return i === -1 ? null : decodeURIComponent(url.slice(i + marker.length));
}

export function SettingsForm({ initial }: { initial: AdminSettings }) {
  const [upiId, setUpiId] = useState(initial.upi_id ?? "");
  const [payee, setPayee] = useState(initial.payee_name ?? "");
  const [price, setPrice] = useState(String(initial.default_slot_price));
  const [instructions, setInstructions] = useState(initial.payment_instructions ?? "");
  const [qrUrl, setQrUrl] = useState(initial.qr_code_url);

  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [qrError, setQrError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const upiError = validateUpiId(upiId);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    if (upiError) return setError(upiError);
    const p = Number(price);
    if (!Number.isFinite(p) || p < 0) return setError("Enter a default price of 0 or more.");

    setSaving(true);
    setError(null);
    const { error } = await getBrowserClient()
      .from("admin_settings")
      .update({
        upi_id: upiId.trim() || null,
        payee_name: payee.trim() || null,
        default_slot_price: p,
        payment_instructions: instructions.trim() || null,
      })
      .eq("id", 1);
    setSaving(false);
    if (error) setError(friendlyError(error));
    else setMessage("Settings saved.");
  }

  async function uploadQr(file: File) {
    setQrError(null);
    setMessage(null);
    if (!TYPES.includes(file.type)) return setQrError("Upload a PNG, JPG or WebP image.");
    if (file.size > MAX_BYTES) return setQrError("The image must be 2 MB or smaller.");

    setUploading(true);
    const supabase = getBrowserClient();
    const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
    const path = `upi-qr-${Date.now()}.${ext}`;

    const { error: upErr } = await supabase.storage.from(QR_BUCKET).upload(path, file, {
      contentType: file.type,
      cacheControl: "31536000",
      upsert: false,
    });
    if (upErr) {
      setUploading(false);
      return setQrError(friendlyError(upErr, "The upload failed. Try again."));
    }

    const { data } = supabase.storage.from(QR_BUCKET).getPublicUrl(path);
    const { error: dbErr } = await supabase.from("admin_settings").update({ qr_code_url: data.publicUrl }).eq("id", 1);
    if (dbErr) {
      await supabase.storage.from(QR_BUCKET).remove([path]);
      setUploading(false);
      return setQrError(friendlyError(dbErr));
    }

    // Remove the previous QR image so only the current one is stored.
    const oldPath = storagePath(qrUrl);
    if (oldPath) await supabase.storage.from(QR_BUCKET).remove([oldPath]);

    setQrUrl(data.publicUrl);
    setUploading(false);
    setMessage("QR code updated. Customers will see the new one straight away.");
    if (fileRef.current) fileRef.current.value = "";
  }

  return (
    <div className="mt-6 grid gap-5 lg:grid-cols-[18rem_1fr]">
      <section className="panel h-fit p-5" aria-labelledby="qr-heading">
        <h2 id="qr-heading" className="font-semibold">
          UPI QR code
        </h2>
        <div className="mt-4 flex aspect-square items-center justify-center rounded-xl bg-white p-3">
          {qrUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={qrUrl} alt="Current UPI QR code" className="h-full w-full object-contain" />
          ) : (
            <div className="text-center text-sm text-gray-500">
              <QrCode className="mx-auto mb-2 h-10 w-10" aria-hidden />
              No QR code yet
            </div>
          )}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept={TYPES.join(",")}
          className="sr-only"
          id="qr-file"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) uploadQr(f);
          }}
        />
        <label htmlFor="qr-file" className={`btn btn-secondary mt-4 w-full cursor-pointer ${uploading ? "pointer-events-none opacity-60" : ""}`}>
          {uploading ? <Spinner /> : <ImageUp className="h-4 w-4" aria-hidden />}
          {uploading ? "Uploading…" : qrUrl ? "Replace QR code" : "Upload QR code"}
        </label>
        <p className="mt-2 text-xs text-mist">PNG, JPG or WebP, up to 2 MB. Download it from your UPI app&rsquo;s &ldquo;Receive money&rdquo; screen.</p>
        <FieldError id="qr-error" message={qrError} />
      </section>

      <form onSubmit={save} className="panel space-y-5 p-5 sm:p-6" noValidate>
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor="upi" className="label">
              UPI ID
            </label>
            <input
              id="upi"
              className="input"
              placeholder="yourname@okaxis"
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              aria-invalid={!!upiError}
              aria-describedby="upi-help"
            />
            {upiError ? (
              <FieldError id="upi-help" message={upiError} />
            ) : (
              <p id="upi-help" className="mt-1.5 text-xs text-mist">
                Shown under the QR code and used for the &ldquo;Open a UPI app&rdquo; button on phones.
              </p>
            )}
          </div>
          <div>
            <label htmlFor="payee" className="label">
              Payee name
            </label>
            <input
              id="payee"
              className="input"
              maxLength={80}
              placeholder="Name on your UPI account"
              value={payee}
              onChange={(e) => setPayee(e.target.value)}
            />
          </div>
        </div>

        <div className="sm:max-w-xs">
          <label htmlFor="default-price" className="label">
            Default slot price (₹)
          </label>
          <input
            id="default-price"
            type="number"
            min={0}
            step="1"
            inputMode="decimal"
            className="input"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
          />
          <p className="mt-1.5 text-xs text-mist">Pre-filled when you add new slots. Existing slots keep their price.</p>
        </div>

        <div>
          <label htmlFor="instructions" className="label">
            Payment instructions
          </label>
          <textarea
            id="instructions"
            className="input min-h-[7rem]"
            maxLength={1000}
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
          />
          <p className="mt-1.5 text-xs text-mist">{instructions.length}/1000</p>
        </div>

        {error && <ErrorBanner message={error} />}
        {message && (
          <p role="status" className="rounded-xl border border-gold/40 bg-gold/10 px-4 py-3 text-sm text-gold">
            {message}
          </p>
        )}

        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving && <Spinner />} Save settings
        </button>
      </form>
    </div>
  );
}
