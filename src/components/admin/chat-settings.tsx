"use client";
import { startTransition, useActionState, useEffect, useState, type FormEvent } from "react";
import { Alert, Badge, Button, Checkbox, Field, Input, Spinner } from "@/components/ui";
import { saveChatKeyAction } from "@/lib/admin/actions/api-keys";
import { saveChatSettingsAction, testChatAiAction } from "@/lib/admin/actions/chats";
import type { FormState } from "@/lib/admin/actions/settings";
import type { ChatSettings } from "@/lib/livechat/settings";
import type { KeyView } from "./api-keys-form";
import { toast } from "./client";
import { SaveBar } from "./sections";
import { Panel } from "./ui";

export interface ChatSettingsProps {
  settings: ChatSettings;
  apiKey: KeyView;
  lockedReason?: string;
  usedToday: number;
  problem?: string;
  devices: number;
}

const submit = (run: (fd: FormData) => void) => (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  const fd = new FormData(e.currentTarget);
  startTransition(() => run(fd));
};

export function ChatSettingsForm(p: ChatSettingsProps) {
  const stored = JSON.stringify(p.settings);
  const [undone, setUndone] = useState(0);
  return (
    <div className="space-y-5">
      {p.devices === 0 && <Alert tone="warning" title="No phone gets chat notifications yet">Open Chats on your phone and turn on notifications there. Until then, waiting customers are sent to your alert email.</Alert>}
      <Main key={`${stored}|${undone}`} settings={p.settings} onDiscard={() => setUndone((n) => n + 1)} />
      <AiKey {...p} key={`${p.apiKey.source}:${p.apiKey.display}`} />
    </div>
  );
}

function Main({ settings: s, onDiscard }: { settings: ChatSettings; onDiscard: () => void }) {
  const [state, run, saving] = useActionState<FormState, FormData>(saveChatSettingsAction, null);
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (!state?.ok) return;
    toast(state.message ?? "Saved");
    setDirty(false);
  }, [state]);
  return (
    <form onSubmit={submit(run)} onChange={() => setDirty(true)} className="space-y-5" noValidate>
      {state?.message && !state.ok && <Alert tone="error">{state.message}</Alert>}
      <Panel title="Website chat" sub="Replaces Chatwoot on the website while it is on.">
        <Checkbox name="on" defaultChecked={s.on} label="Show this chat to customers" />
        <div className="mt-5 grid gap-4 sm:grid-cols-3">
          <Field label="Staff answer from" error={state?.errors?.from}><Input type="time" name="from" defaultValue={s.from} aria-label="Staff answer from" /></Field>
          <Field label="Until" hint="India time. The same time twice means all day." error={state?.errors?.to}><Input type="time" name="to" defaultValue={s.to} aria-label="Staff answer until" /></Field>
          <Field label="Ask for a number after" hint="Minutes without a reply." error={state?.errors?.wait}><Input name="wait" inputMode="numeric" defaultValue={s.wait} aria-label="Minutes before asking for a number" /></Field>
        </div>
        <p className="mt-4 text-sm text-ink-600">Outside these hours the assistant still answers, phones stay quiet, and customers who want a person are asked for a number or email.</p>
        <div className="mt-5 max-w-xs">
          <Field label="AI answers a day, at most" hint="Keeps the cost in check. After that, customers get the prepared answers until midnight." error={state?.errors?.aiPerDay}><Input name="aiPerDay" inputMode="numeric" defaultValue={s.aiPerDay} aria-label="AI answers a day, at most" /></Field>
        </div>
      </Panel>
      <SaveBar dirty={dirty} saving={saving} label="Save chat settings" onDiscard={onDiscard} />
    </form>
  );
}

function AiKey({ apiKey, lockedReason, usedToday, problem, settings }: ChatSettingsProps) {
  const [state, run, saving] = useActionState<FormState, FormData>(saveChatKeyAction, null);
  const [tested, test, testing] = useActionState<FormState, FormData>(testChatAiAction, null);
  const set = apiKey.source !== "none" && !apiKey.unreadable;
  return (
    <Panel
      title="AI answers (Claude Haiku 5.5)"
      sub="Without a key, customers get prepared answers to common questions and everything else goes to staff."
      action={<Badge tone={!set ? "neutral" : problem ? "negative" : "positive"} dot className="whitespace-nowrap">{!set ? "Off" : problem ? "Not answering" : "On"}</Badge>}
    >
      <div className="space-y-4">
        {set && problem && <Alert tone="error">{problem}</Alert>}
        {apiKey.unreadable && <Alert tone="error">The saved key can&apos;t be read because the server&apos;s secret changed. Enter it again.</Alert>}
        {lockedReason ? (
          <Alert tone="warning">{lockedReason}</Alert>
        ) : (
          <form onSubmit={submit(run)} className="flex flex-col gap-3 sm:flex-row sm:items-start">
            <Field className="flex-1" error={state?.errors?.ANTHROPIC_API_KEY} hint="Create one under API keys in the Claude Console (platform.claude.com). It is stored encrypted and never shown again.">
              <Input name="ANTHROPIC_API_KEY" type="password" autoComplete="off" placeholder={set ? `Saved: ${apiKey.display}` : "sk-ant-…"} aria-label="Claude API key" />
            </Field>
            <Button type="submit" disabled={saving}>{saving && <Spinner className="h-4 w-4" />} Save key</Button>
          </form>
        )}
        {state?.message && <Alert tone={state.ok ? "success" : "error"}>{state.message}</Alert>}
        {set && (
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" size="sm" variant="secondary" disabled={testing} onClick={() => startTransition(() => test(new FormData()))}>{testing && <Spinner className="h-4 w-4" />} Test</Button>
            {apiKey.source === "saved" && !lockedReason && (
              <Button type="button" size="sm" variant="ghost" disabled={saving} onClick={() => {
                const fd = new FormData();
                fd.set("clear", "on");
                startTransition(() => run(fd));
              }}>Remove key</Button>
            )}
            <span className="text-sm text-ink-600">{Math.min(usedToday, settings.aiPerDay)} of {settings.aiPerDay} AI answers used today</span>
          </div>
        )}
        {tested?.message && !testing && <Alert tone={tested.ok ? "success" : "error"}>{tested.message}</Alert>}
      </div>
    </Panel>
  );
}
