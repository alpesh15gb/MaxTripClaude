"use client";
import { useFormStatus } from "react-dom";
import { Button } from "./button";
import { Spinner } from "./spinner";
import type { ComponentProps } from "react";

export function SubmitButton({ children, pendingText, ...p }: ComponentProps<typeof Button> & { pendingText?: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending || p.disabled} aria-busy={pending} {...p}>
      {pending ? (
        <>
          <Spinner className="h-4 w-4" />
          {pendingText ?? children}
        </>
      ) : (
        children
      )}
    </Button>
  );
}
