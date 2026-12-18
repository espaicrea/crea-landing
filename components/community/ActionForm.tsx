"use client";
import { startTransition, useActionState, type ReactNode } from "react";
import { communityAction } from "@/app/community-actions";
import { dictionary } from "@/lib/community/i18n";
import { useLanguage } from "@/components/LanguageProvider";
function Submit({ label, pending }: { label?: string; pending: boolean }) {
  const { locale } = useLanguage(),
    c = dictionary(locale);
  return (
    <button className="community-button" disabled={pending}>
      {pending ? c.saving : label || c.save}
    </button>
  );
}
export default function ActionForm({
  action,
  children,
  label,
  customSubmit = false,
}: {
  action: string;
  children?: ReactNode;
  label?: string;
  customSubmit?: boolean;
}) {
  const [state, submit, pending] = useActionState(communityAction, {});
  const { locale } = useLanguage(),
    c = dictionary(locale);
  return (
    <form
      action={submit}
      className="community-form"
      aria-busy={pending}
      onSubmit={action === "project" || action === "submission" || action === "profile" ? (event) => {
        // React resets uncontrolled inputs even when the server returns a validation error.
        // Dispatch manually to preserve the draft on validation errors.
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => submit(data));
      } : undefined}
    >
      <input type="hidden" name="action" value={action} />
      <fieldset disabled={pending} className="contents">
        {children}
        {!customSubmit && <Submit label={label} pending={pending} />}
      </fieldset>
      {state.error && (
        <p role="alert" className="community-alert">
          {state.error}
        </p>
      )}
      {state.success && (
        <p role="status" className="font-bold">
          {c.saved}
        </p>
      )}
    </form>
  );
}
