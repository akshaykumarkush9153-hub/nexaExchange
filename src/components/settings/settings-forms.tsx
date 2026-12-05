"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ImagePlus, Save, Trash2 } from "lucide-react";
import { Button, Field, Input, Select, Textarea } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { changePasswordAction, setRecoveryPhraseAction } from "@/app/actions/auth";
import {
  updateBusinessAction,
  updateExchangeAction,
  updateFinancialAction,
  updateProfileAction,
} from "@/app/actions/settings";
import { PAYMENT_METHODS, ROUNDING_MODE_LABELS, ROUNDING_MODES, type RoundingMode } from "@/lib/constants";
import type { SettingsRow } from "@/lib/types";

const MAX_LOGO_BYTES = 300 * 1024;

function moneyInput(minor: number): string {
  return (minor / 100).toFixed(2);
}

export function BusinessForm({ settings }: { settings: SettingsRow }) {
  const router = useRouter();
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [businessName, setBusinessName] = useState(settings.business_name);
  const [contactNumber, setContactNumber] = useState(settings.contact_number);
  const [address, setAddress] = useState(settings.address);
  const [receiptFooter, setReceiptFooter] = useState(settings.receipt_footer);
  const [logoDataUrl, setLogoDataUrl] = useState<string | null>(settings.logo_data_url);
  const [saving, setSaving] = useState(false);

  const pickLogo = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Choose an image file", "PNG, JPG or SVG up to 300 KB.");
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      toast.error("Logo is too large", "Please use an image under 300 KB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setLogoDataUrl(String(reader.result));
    reader.onerror = () => toast.error("Could not read the image");
    reader.readAsDataURL(file);
  };

  const submit = async () => {
    setSaving(true);
    try {
      const result = await updateBusinessAction({
        businessName,
        contactNumber,
        address,
        receiptFooter,
        logoDataUrl,
      });
      if (!result.ok) {
        toast.error("Could not save business details", result.error);
        return;
      }
      toast.success(result.message ?? "Saved");
      router.refresh();
    } catch {
      toast.error("Network error", "Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3.5">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Business name" htmlFor="business-name">
          <Input
            id="business-name"
            value={businessName}
            maxLength={120}
            onChange={(event) => setBusinessName(event.target.value)}
          />
        </Field>
        <Field label="Contact number" htmlFor="business-contact" hint="Shown on receipts">
          <Input
            id="business-contact"
            value={contactNumber}
            maxLength={60}
            placeholder="+977 98XXXXXXXX"
            onChange={(event) => setContactNumber(event.target.value)}
          />
        </Field>
      </div>
      <Field label="Address" htmlFor="business-address">
        <Input
          id="business-address"
          value={address}
          maxLength={300}
          placeholder="Shop address, city"
          onChange={(event) => setAddress(event.target.value)}
        />
      </Field>
      <Field label="Receipt footer" htmlFor="receipt-footer" hint="Thank-you message printed at the bottom of receipts">
        <Textarea
          id="receipt-footer"
          value={receiptFooter}
          maxLength={500}
          className="min-h-16"
          onChange={(event) => setReceiptFooter(event.target.value)}
        />
      </Field>
      <Field label="Logo" hint="PNG, JPG or SVG, up to 300 KB. Used on receipts.">
        <div className="flex items-center gap-3">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-line bg-[#f6f9f7]">
            {logoDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logoDataUrl} alt="Business logo preview" className="h-full w-full object-contain" />
            ) : (
              <ImagePlus size={19} className="text-ink-mute" />
            )}
          </span>
          <div className="flex flex-wrap gap-2">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(event) => pickLogo(event.target.files?.[0])}
            />
            <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
              Upload logo
            </Button>
            {logoDataUrl ? (
              <Button variant="ghost" size="sm" onClick={() => setLogoDataUrl(null)}>
                <Trash2 size={14} /> Remove
              </Button>
            ) : null}
          </div>
        </div>
      </Field>
      <div className="flex justify-end">
        <Button size="sm" loading={saving} onClick={submit}>
          <Save size={14} /> Save business details
        </Button>
      </div>
    </div>
  );
}

export function ExchangeDefaultsForm({ settings }: { settings: SettingsRow }) {
  const router = useRouter();
  const toast = useToast();
  const [defaultRate, setDefaultRate] = useState(settings.default_rate);
  const [customerRate, setCustomerRate] = useState(settings.default_customer_rate);
  const [precision, setPrecision] = useState(String(settings.currency_precision));
  const [rounding, setRounding] = useState<RoundingMode>(settings.rounding_mode);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setSaving(true);
    try {
      const result = await updateExchangeAction({
        defaultRate: defaultRate.trim(),
        defaultCustomerRate: customerRate.trim(),
        currencyPrecision: Number(precision),
        roundingMode: rounding,
      });
      if (!result.ok) {
        toast.error("Could not save exchange defaults", result.error);
        return;
      }
      toast.success(result.message ?? "Saved");
      router.refresh();
    } catch {
      toast.error("Network error", "Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3.5">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          label="Default market rate"
          htmlFor="default-rate"
          hint="NPR per INR — e.g. 1.6. 1,000 NPR ÷ 1.6 = ₹625"
        >
          <Input
            id="default-rate"
            value={defaultRate}
            inputMode="decimal"
            onChange={(event) => setDefaultRate(event.target.value)}
          />
        </Field>
        <Field
          label="Default customer rate (with batta)"
          htmlFor="default-customer-rate"
          hint="Rate quoted to customers — e.g. 1.615. Must be ≥ market rate"
        >
          <Input
            id="default-customer-rate"
            value={customerRate}
            inputMode="decimal"
            onChange={(event) => setCustomerRate(event.target.value)}
          />
        </Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Currency precision" htmlFor="precision" hint="Decimal places for NPR and INR">
          <Select id="precision" value={precision} onChange={(event) => setPrecision(event.target.value)}>
            <option value="0">0 — whole rupees</option>
            <option value="1">1 decimal place</option>
            <option value="2">2 decimal places (paisa)</option>
          </Select>
        </Field>
        <Field label="Rounding mode" htmlFor="rounding" hint="How INR amounts are rounded">
          <Select
            id="rounding"
            value={rounding}
            onChange={(event) => setRounding(event.target.value as RoundingMode)}
          >
            {ROUNDING_MODES.map((mode) => (
              <option key={mode} value={mode}>
                {ROUNDING_MODE_LABELS[mode]}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <p className="rounded-xl bg-brand-mist/60 px-3 py-2 text-xs leading-relaxed text-brand-dark">
        Defaults apply to new exchanges only. Historical transactions always keep the market rate and customer
        rate that were saved with them.
      </p>
      <div className="flex justify-end">
        <Button size="sm" loading={saving} onClick={submit}>
          <Save size={14} /> Save exchange defaults
        </Button>
      </div>
    </div>
  );
}

export function FinancialSettingsForm({ settings }: { settings: SettingsRow }) {
  const router = useRouter();
  const toast = useToast();
  const [openingNpr, setOpeningNpr] = useState(moneyInput(settings.opening_npr_minor));
  const [openingInr, setOpeningInr] = useState(moneyInput(settings.opening_inr_minor));
  const [paymentMethod, setPaymentMethod] = useState(settings.default_payment_method);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setSaving(true);
    try {
      const result = await updateFinancialAction({
        openingNpr,
        openingInr,
        defaultPaymentMethod: paymentMethod,
      });
      if (!result.ok) {
        toast.error("Could not save financial settings", result.error);
        return;
      }
      toast.success(result.message ?? "Saved");
      router.refresh();
    } catch {
      toast.error("Network error", "Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3.5">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Opening NPR cash" htmlFor="opening-npr" hint="Cash in the drawer at the start">
          <Input
            id="opening-npr"
            value={openingNpr}
            inputMode="decimal"
            onChange={(event) => setOpeningNpr(event.target.value)}
          />
        </Field>
        <Field label="Opening INR cash" htmlFor="opening-inr" hint="INR held at the start">
          <Input
            id="opening-inr"
            value={openingInr}
            inputMode="decimal"
            onChange={(event) => setOpeningInr(event.target.value)}
          />
        </Field>
      </div>
      <Field label="Default payment method" htmlFor="default-payment">
        <Select
          id="default-payment"
          value={paymentMethod}
          onChange={(event) => setPaymentMethod(event.target.value)}
        >
          {PAYMENT_METHODS.map((method) => (
            <option key={method} value={method}>
              {method}
            </option>
          ))}
        </Select>
      </Field>
      <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-800">
        Opening balances feed the cash management module. Change them only when your actual starting cash
        differs — every exchange and manual adjustment is added on top of these figures.
      </p>
      <div className="flex justify-end">
        <Button size="sm" loading={saving} onClick={submit}>
          <Save size={14} /> Save financial settings
        </Button>
      </div>
    </div>
  );
}

export function ProfileForm({ name, email }: { name: string; email: string }) {
  const router = useRouter();
  const toast = useToast();
  const [value, setValue] = useState(name);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setSaving(true);
    try {
      const result = await updateProfileAction({ name: value });
      if (!result.ok) {
        toast.error("Could not update profile", result.error);
        return;
      }
      toast.success(result.message ?? "Saved");
      router.refresh();
    } catch {
      toast.error("Network error", "Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3.5">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Your name" htmlFor="profile-name">
          <Input
            id="profile-name"
            value={value}
            maxLength={80}
            onChange={(event) => setValue(event.target.value)}
          />
        </Field>
        <Field label="Email" htmlFor="profile-email" hint="Used for signing in">
          <Input id="profile-email" value={email} readOnly disabled />
        </Field>
      </div>
      <div className="flex justify-end">
        <Button size="sm" loading={saving} onClick={submit}>
          <Save size={14} /> Save profile
        </Button>
      </div>
    </div>
  );
}

export function PasswordForm() {
  const toast = useToast();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (newPassword !== confirmPassword) {
      toast.error("Passwords do not match");
      return;
    }
    setSaving(true);
    try {
      const result = await changePasswordAction({ currentPassword, newPassword });
      if (!result.ok) {
        toast.error("Could not change password", result.error);
        return;
      }
      toast.success(result.message ?? "Password updated");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch {
      toast.error("Network error", "Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3.5">
      <Field label="Current password" htmlFor="current-password">
        <Input
          id="current-password"
          type="password"
          value={currentPassword}
          autoComplete="current-password"
          onChange={(event) => setCurrentPassword(event.target.value)}
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="New password" htmlFor="new-password" hint="At least 8 characters">
          <Input
            id="new-password"
            type="password"
            value={newPassword}
            autoComplete="new-password"
            onChange={(event) => setNewPassword(event.target.value)}
          />
        </Field>
        <Field label="Confirm new password" htmlFor="confirm-password">
          <Input
            id="confirm-password"
            type="password"
            value={confirmPassword}
            autoComplete="new-password"
            onChange={(event) => setConfirmPassword(event.target.value)}
          />
        </Field>
      </div>
      <div className="flex justify-end">
        <Button size="sm" loading={saving} onClick={submit} disabled={!currentPassword || !newPassword}>
          Change password
        </Button>
      </div>
    </div>
  );
}

export function RecoveryPhraseForm({ hasRecovery }: { hasRecovery: boolean }) {
  const toast = useToast();
  const [phrase, setPhrase] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setSaving(true);
    try {
      const result = await setRecoveryPhraseAction({ phrase });
      if (!result.ok) {
        toast.error("Could not update recovery phrase", result.error);
        return;
      }
      toast.success(result.message ?? "Recovery phrase updated");
      setPhrase("");
    } catch {
      toast.error("Network error", "Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3.5">
      <p className="text-xs leading-relaxed text-ink-soft">
        {hasRecovery
          ? "A recovery phrase is set. You can replace it with a new one at any time."
          : "No recovery phrase is set yet. Add one so you can reset your password if you forget it."}{" "}
        It is stored as a secure hash and cannot be viewed later — keep it somewhere safe.
      </p>
      <Field label={hasRecovery ? "New recovery phrase" : "Recovery phrase"} htmlFor="recovery-phrase" hint="At least 6 characters">
        <Input
          id="recovery-phrase"
          value={phrase}
          maxLength={120}
          autoComplete="off"
          placeholder="e.g. NEXA-DEMO-2026"
          onChange={(event) => setPhrase(event.target.value)}
        />
      </Field>
      <div className="flex justify-end">
        <Button size="sm" loading={saving} onClick={submit} disabled={phrase.trim().length < 6}>
          Save recovery phrase
        </Button>
      </div>
    </div>
  );
}
