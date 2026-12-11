"use client";
// Tiny form that turns a selected search result into a booking draft and sends the shopper to checkout.
import { useActionState } from "react";
import { startBookingAction, type ActionState } from "@/app/actions/booking";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/format";
import { AlertCircle } from "lucide-react";
import type { ReactNode } from "react";

export function StartBookingButton({
  fields,
  children,
  pendingText = "Holding your price…",
  variant = "primary",
  size = "md",
  className,
  buttonClassName,
  ariaLabel,
}: {
  fields: Record<string, string>;
  children: ReactNode;
  pendingText?: string;
  variant?: "primary" | "accent" | "secondary" | "outline";
  size?: "sm" | "md" | "lg";
  className?: string;
  buttonClassName?: string;
  ariaLabel?: string;
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(startBookingAction, undefined);
  return (
    <form action={action} className={cn("flex flex-col items-stretch", className)}>
      {Object.entries(fields).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <Button type="submit" variant={variant} size={size} disabled={pending} aria-busy={pending} aria-label={ariaLabel} className={buttonClassName}>
        {pending ? (
          <>
            <Spinner className="h-4 w-4" />
            {pendingText}
          </>
        ) : (
          children
        )}
      </Button>
      {state?.error && (
        <p role="alert" className="mt-2 flex items-start gap-1.5 text-left text-xs font-medium text-rose-600">
          <AlertCircle className="mt-px h-3.5 w-3.5 shrink-0" />
          {state.error}
        </p>
      )}
    </form>
  );
}
