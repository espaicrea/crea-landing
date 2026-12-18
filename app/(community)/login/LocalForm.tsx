"use client";

import { useActionState } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import { dictionary } from "@/lib/community/i18n";
import { localAction } from "./actions";

export default function LocalForm({ register }: { register: boolean }) {
  const { locale } = useLanguage();
  const c = dictionary(locale);
  const [state, submit, pending] = useActionState(localAction, {});
  const label = register ? c.createAccount : c.login;
  return (
    <form action={submit} className="community-form" aria-busy={pending}>
      <input
        type="hidden"
        name="mode"
        value={register ? "register" : "login"}
      />
      <label className="community-field">
        <span>{c.username}</span>
        <input
          name="username"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
          maxLength={39}
          defaultValue={state.username}
        />
        {register && <small>{c.usernameHint}</small>}
      </label>
      <label className="community-field">
        <span>{c.password}</span>
        <input
          name="password"
          type="password"
          autoComplete={register ? "new-password" : "current-password"}
          required
          minLength={register ? 15 : undefined}
          maxLength={128}
        />
        {register && <small>{c.passwordHint}</small>}
      </label>
      {register && (
        <label className="community-field">
          <span>{c.confirmPassword}</span>
          <input
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            required
            maxLength={128}
          />
        </label>
      )}
      {state.error && (
        <p role="alert" className="community-alert">
          {c[state.error]}
        </p>
      )}
      <button className="community-button" disabled={pending}>
        {pending ? c.saving : label}
      </button>
    </form>
  );
}
