import type { InputHTMLAttributes, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

const base =
  "rounded-xl border bg-surface px-3 text-sm text-ink placeholder:text-ink-muted transition-colors focus:border-brand focus:outline-2 focus:outline-brand/20 disabled:cursor-not-allowed disabled:bg-surface-2 disabled:opacity-60";

function Wrap({
  label,
  htmlFor,
  error,
  hint,
  children,
}: {
  label?: string;
  htmlFor?: string;
  error?: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label htmlFor={htmlFor} className="text-[13px] font-medium text-ink">
          {label}
        </label>
      )}
      {children}
      {error ? (
        <p className="text-xs text-danger">{error}</p>
      ) : hint ? (
        <p className="text-xs text-ink-muted">{hint}</p>
      ) : null}
    </div>
  );
}

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
}

export function Input({ label, error, hint, id, className, ...rest }: InputProps) {
  const inputId = id ?? rest.name;
  return (
    <Wrap label={label} htmlFor={inputId} error={error} hint={hint}>
      <input
        id={inputId}
        aria-invalid={error ? true : undefined}
        className={cn(base, "h-10", error ? "border-danger" : "border-line", className)}
        {...rest}
      />
    </Wrap>
  );
}

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
  hint?: string;
}

export function Textarea({ label, error, hint, id, className, ...rest }: TextareaProps) {
  const inputId = id ?? rest.name;
  return (
    <Wrap label={label} htmlFor={inputId} error={error} hint={hint}>
      <textarea
        id={inputId}
        aria-invalid={error ? true : undefined}
        className={cn(base, "py-2.5 leading-6", error ? "border-danger" : "border-line", className)}
        {...rest}
      />
    </Wrap>
  );
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
  hint?: string;
}

export function Select({ label, error, hint, id, className, children, ...rest }: SelectProps) {
  const inputId = id ?? rest.name;
  return (
    <Wrap label={label} htmlFor={inputId} error={error} hint={hint}>
      <select
        id={inputId}
        className={cn(base, "h-10 pr-8", error ? "border-danger" : "border-line", className)}
        {...rest}
      >
        {children}
      </select>
    </Wrap>
  );
}
