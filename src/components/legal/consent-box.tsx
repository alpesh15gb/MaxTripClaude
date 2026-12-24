"use client";
import type { ReactNode } from "react";

const link = "font-semibold text-ink-800 underline underline-offset-2 hover:text-brand-700";
export const TermsLink = () => <a href="/terms" target="_blank" rel="noopener" className={link}>terms of use</a>;
export const PrivacyLink = () => <a href="/privacy" target="_blank" rel="noopener" className={link}>privacy policy</a>;

/** The consent box on every form that collects personal details. Never ticked in advance: the E-Commerce
 * Rules and the DPDP Act both want a clear action by the person. */
export function ConsentBox({ children, error, defaultChecked, required, onChange }: { children: ReactNode; error?: string | null; defaultChecked?: boolean; required?: boolean; onChange?: () => void }) {
  return (
    <div>
      <label className="flex cursor-pointer items-start gap-3 text-sm leading-relaxed text-ink-700">
        <input
          type="checkbox"
          name="consent"
          data-err="consent"
          required={required}
          defaultChecked={defaultChecked}
          onChange={onChange}
          aria-invalid={!!error}
          aria-describedby={error ? "consent-error" : undefined}
          className="mt-0.5 h-5 w-5 shrink-0 rounded accent-brand-600"
        />
        <span>{children}</span>
      </label>
      {error && <p id="consent-error" role="alert" className="mt-1.5 text-xs font-medium text-rose-600">{error}</p>}
    </div>
  );
}
