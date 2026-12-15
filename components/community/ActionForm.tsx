"use client";
import { useActionState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { communityAction } from "@/app/community-actions";
import { dictionary } from "@/lib/community/i18n";
import { useLanguage } from "@/components/LanguageProvider";
function Submit({ label }: { label?: string }) {
  const { pending } = useFormStatus();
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
    <form action={submit} className="community-form" aria-busy={pending}>
      <input type="hidden" name="action" value={action} />
      <fieldset disabled={pending} className="contents">
        {children}
        {!customSubmit && <Submit label={label} />}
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
