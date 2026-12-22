"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import { Check, CircleCheck, Copy, KeyRound, TriangleAlert, Upload } from "lucide-react";
import { Alert, Field, Input, Select, Textarea } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { cn } from "@/lib/format";
import { bulkImportAction, resetPasswordAction, saveEmployeeAction, type EmployeeState, type ImportState } from "@/app/corporate/_actions/employees";

export interface EmployeeDraft {
  id?: string;
  name?: string;
  email?: string;
  phone?: string | null;
  role?: string;
  approverId?: string | null;
  department?: string | null;
  costCenter?: string | null;
  employeeCode?: string | null;
}
type Person = { id: string; name: string; role: string };

function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard?.writeText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1600);
        });
      }}
      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-ink-200 bg-white px-3 text-xs font-semibold text-ink-700 hover:bg-ink-50"
    >
      {done ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
      {done ? "Copied" : label}
    </button>
  );
}

function PasswordReveal({ title, name, email, password }: { title: string; name: string; email: string; password: string | null }) {
  if (!password) {
    return (
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-5">
        <p className="flex items-center gap-2 font-bold text-emerald-900">
          <CircleCheck className="h-5 w-5 text-emerald-600" /> {title}
        </p>
        <p className="mt-1 text-sm text-emerald-900/80">
          We&apos;re emailing {name} a link at {email} to choose a password. They can sign in once they&apos;ve used it.
        </p>
      </div>
    );
  }
  return (
    <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-5">
      <p className="flex items-center gap-2 font-bold text-emerald-900">
        <CircleCheck className="h-5 w-5 text-emerald-600" /> {title}
      </p>
      <p className="mt-1 text-sm text-emerald-900/80">
        {name} can sign in at <span className="font-semibold">/corporate/login</span> with {email} and this temporary password:
      </p>
      <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-white p-2 pl-4">
        <code className="flex-1 font-mono text-lg font-bold tracking-wider text-ink-900">{password}</code>
        <CopyButton text={password} />
      </div>
      <p className="mt-3 flex gap-2 text-xs text-emerald-900/80">
        <KeyRound className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        Share this with the employee. It works for 3 days and they choose their own password when they first sign in. It&apos;s shown only once.
      </p>
    </div>
  );
}

export function EmployeeForm({ employee, approvers, departments, isSelf, byEmail }: { employee: EmployeeDraft; approvers: Person[]; departments: string[]; isSelf: boolean; /** Passwords are chosen from an emailed link. */ byEmail: boolean }) {
  const [state, action] = useActionState<EmployeeState, FormData>(saveEmployeeAction, undefined);
  const [reset, resetAction] = useActionState<EmployeeState, FormData>(resetPasswordAction, undefined);
  const [role, setRole] = useState(employee.role ?? "CORP_TRAVELLER");
  if (state && "created" in state) {
    return (
      <div className="space-y-4">
        <PasswordReveal title="Employee added" name={state.name} email={state.email} password={state.password} />
        <div className="flex gap-2">
          <Link href="/corporate/employees?new=1" className="inline-flex h-11 flex-1 items-center justify-center rounded-xl border border-ink-200 text-sm font-semibold text-ink-800 hover:bg-ink-50">
            Add another
          </Link>
          <Link href="/corporate/employees" className="inline-flex h-11 flex-1 items-center justify-center rounded-xl bg-brand-600 text-sm font-semibold text-white hover:bg-brand-700">
            Done
          </Link>
        </div>
      </div>
    );
  }
  if (state && "reset" in state) {
    return (
      <div className="space-y-4">
        <PasswordReveal title="Saved with the new email" name={state.name} email={state.email} password={state.password} />
        <Link href="/corporate/employees" className="inline-flex h-11 w-full items-center justify-center rounded-xl bg-brand-600 text-sm font-semibold text-white hover:bg-brand-700">
          Done
        </Link>
      </div>
    );
  }
  const fe = (state && "fieldErrors" in state ? state.fieldErrors : undefined) ?? {};
  const err = (k: string) => fe[k] ?? null;
  const options = approvers.filter((a) => a.id !== employee.id);
  return (
    <div className="space-y-6">
      <form action={action} className="space-y-4" noValidate>
        {employee.id && <input type="hidden" name="id" value={employee.id} />}
        {state && "error" in state && state.error && <Alert tone="error">{state.error}</Alert>}
        <Field label="Full name" error={err("name")}>
          <Input name="name" required defaultValue={employee.name} placeholder="Ananya Gupta" autoComplete="off" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Work email" error={err("email")}>
            <Input name="email" type="email" required defaultValue={employee.email} placeholder="name@company.com" autoComplete="off" />
          </Field>
          <Field label="Mobile (optional)" error={err("phone")}>
            <Input name="phone" type="tel" inputMode="numeric" defaultValue={employee.phone ?? ""} placeholder="98450 12345" autoComplete="off" />
          </Field>
        </div>
        <div>
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-500">Role</p>
          <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Role">
            {[
              { v: "CORP_TRAVELLER", t: "Traveller", b: "Books own trips" },
              { v: "CORP_APPROVER", t: "Approver", b: "Approves their team" },
              { v: "CORP_ADMIN", t: "Admin", b: "Manages everything" },
            ].map((o) => (
              <label
                key={o.v}
                className={cn(
                  "cursor-pointer rounded-xl border p-3 transition",
                  role === o.v ? "border-brand-500 bg-brand-50/60 ring-4 ring-brand-500/10" : "border-ink-200 hover:border-ink-300",
                  isSelf && o.v !== "CORP_ADMIN" && "pointer-events-none opacity-50",
                )}
              >
                <input type="radio" name="role" value={o.v} checked={role === o.v} onChange={() => setRole(o.v)} className="sr-only" disabled={isSelf && o.v !== "CORP_ADMIN"} />
                <span className="block text-sm font-bold text-ink-900">{o.t}</span>
                <span className="block text-xs text-ink-500">{o.b}</span>
              </label>
            ))}
          </div>
          {err("role") && <p className="mt-1.5 text-xs font-medium text-rose-600">{err("role")}</p>}
        </div>
        <Field label="Approver" error={err("approverId")} hint="Out-of-policy trips go to this person. Admins can approve anyone.">
          <Select name="approverId" defaultValue={employee.approverId ?? ""}>
            <option value="">No approver (admins decide)</option>
            {options.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} · {a.role === "CORP_ADMIN" ? "Admin" : "Approver"}
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Department" error={err("department")}>
            <Input name="department" list="dept-list" defaultValue={employee.department ?? ""} placeholder="Sales" autoComplete="off" />
            <datalist id="dept-list">
              {departments.map((d) => (
                <option key={d} value={d} />
              ))}
            </datalist>
          </Field>
          <Field label="Cost centre" error={err("costCenter")}>
            <Input name="costCenter" defaultValue={employee.costCenter ?? ""} placeholder="SAL-210" autoComplete="off" />
          </Field>
          <Field label="Employee code" error={err("employeeCode")}>
            <Input name="employeeCode" defaultValue={employee.employeeCode ?? ""} placeholder="ACM042" autoComplete="off" />
          </Field>
        </div>
        <SubmitButton className="h-12 w-full" pendingText="Saving…">
          {employee.id ? "Save changes" : "Add employee"}
        </SubmitButton>
        {!employee.id && <p className="text-center text-xs text-ink-500">{byEmail ? "We'll email them a link to choose a password." : "We'll create a temporary password for them to sign in with."}</p>}
      </form>

      {employee.id && (
        <div className="rounded-2xl border border-ink-100 bg-ink-50/70 p-4">
          {reset && "reset" in reset ? (
            <PasswordReveal title="Password reset" name={reset.name} email={reset.email} password={reset.password} />
          ) : (
            <form action={resetAction} className="flex flex-wrap items-center justify-between gap-3">
              <input type="hidden" name="id" value={employee.id} />
              <div>
                <p className="text-sm font-bold text-ink-900">Forgot their password?</p>
                <p className="text-xs text-ink-500">{byEmail ? "Email them a link to choose a new one, or their invitation again. The old one stops working." : "Create a new temporary password. The old one stops working, and travellers they saved are removed."}</p>
              </div>
              <SubmitButton variant="outline" size="sm" pendingText="Resetting…">
                <KeyRound className="h-4 w-4" /> Reset password
              </SubmitButton>
            </form>
          )}
          {reset && "error" in reset && reset.error && <Alert tone="error" className="mt-3">{reset.error}</Alert>}
        </div>
      )}
    </div>
  );
}

export function BulkImportForm({ approvers }: { approvers: Person[] }) {
  const [state, action] = useActionState<ImportState, FormData>(bulkImportAction, undefined);
  if (state?.done) {
    const created = state.created ?? [];
    const problems = state.problems ?? [];
    const withPassword = created.some((c) => c.password);
    const csv = ["name,email,temporary password", ...created.map((c) => `${c.name},${c.email},${c.password}`)].join("\n");
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
            <p className="text-2xl font-extrabold text-emerald-800 tabular">{created.length}</p>
            <p className="text-sm text-emerald-900/80">employees added</p>
          </div>
          <div className={cn("rounded-2xl border p-4", problems.length ? "border-amber-200 bg-amber-50/60" : "border-ink-100 bg-ink-50")}>
            <p className={cn("text-2xl font-extrabold tabular", problems.length ? "text-amber-800" : "text-ink-700")}>{problems.length}</p>
            <p className="text-sm text-ink-600">lines skipped</p>
          </div>
        </div>
        {created.length > 0 && (
          <div className="rounded-2xl border border-ink-100">
            <div className="flex items-center justify-between gap-2 border-b border-ink-100 px-4 py-3">
              <p className="text-sm font-bold text-ink-900">{withPassword ? "Temporary passwords" : "Invited by email"}</p>
              {withPassword && <CopyButton text={csv} label="Copy all" />}
            </div>
            <ul className="max-h-60 divide-y divide-ink-100 overflow-y-auto text-sm">
              {created.map((c) => (
                <li key={c.email} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold text-ink-900">{c.name}</span>
                    <span className="block truncate text-xs text-ink-500">{c.email}</span>
                  </span>
                  {c.password && <code className="shrink-0 font-mono text-sm font-bold text-ink-900">{c.password}</code>}
                </li>
              ))}
            </ul>
            <p className="border-t border-ink-100 px-4 py-3 text-xs text-ink-500">{withPassword ? "Share these with each employee. They work for 3 days and are shown only once." : "Each person gets a link to choose a password. To send one again, open the employee and reset the password."}</p>
          </div>
        )}
        {problems.length > 0 && (
          <div className="rounded-2xl border border-amber-200">
            <p className="flex items-center gap-2 border-b border-amber-200 bg-amber-50/60 px-4 py-3 text-sm font-bold text-amber-900">
              <TriangleAlert className="h-4 w-4" /> Skipped — fix and import these again
            </p>
            <ul className="max-h-52 divide-y divide-amber-100 overflow-y-auto text-sm">
              {problems.map((p, i) => (
                <li key={i} className="px-4 py-2.5">
                  <span className="block truncate font-mono text-xs text-ink-600">
                    {p.line ? `Line ${p.line}: ` : ""}
                    {p.text}
                  </span>
                  <span className="text-amber-800">{p.reason}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <Link href="/corporate/employees" className="inline-flex h-11 w-full items-center justify-center rounded-xl bg-brand-600 text-sm font-semibold text-white hover:bg-brand-700">
          Done
        </Link>
      </div>
    );
  }
  return (
    <form action={action} className="space-y-4">
      {state?.error && <Alert tone="error">{state.error}</Alert>}
      <div className="rounded-xl bg-ink-50 p-3.5 text-sm text-ink-600">
        One employee per line, in this order:
        <code className="mt-1.5 block rounded-lg bg-white px-2.5 py-1.5 font-mono text-xs text-ink-800 ring-1 ring-ink-100">name, email, department, cost centre, employee code</code>
        <span className="mt-1.5 block text-xs text-ink-500">Only name and email are required. Paste straight from Excel or Google Sheets — tabs work too.</span>
      </div>
      <Field label="Employees">
        <Textarea
          name="csv"
          required
          rows={8}
          spellCheck={false}
          className="font-mono text-xs leading-relaxed"
          placeholder={"Priya Nair, priya.nair@company.com, Sales, SAL-210, EMP101\nArjun Mehta, arjun.mehta@company.com, Engineering, ENG-200, EMP102"}
        />
      </Field>
      <Field label="Approver for everyone imported" hint="They'll join as Travellers. You can change roles later.">
        <Select name="approverId" defaultValue="">
          <option value="">No approver (admins decide)</option>
          {approvers.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name} · {a.role === "CORP_ADMIN" ? "Admin" : "Approver"}
            </option>
          ))}
        </Select>
      </Field>
      <SubmitButton className="h-12 w-full" pendingText="Importing…">
        <Upload className="h-4 w-4" /> Import employees
      </SubmitButton>
    </form>
  );
}
