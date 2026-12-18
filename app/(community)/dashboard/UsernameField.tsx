"use client";
import { useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import { makerPath, validNewUsername } from "@/lib/community/handles";
import { dictionary } from "@/lib/community/i18n";

export default function UsernameField({ username }: { username: string }) {
  const [value, setValue] = useState(username);
  const c = dictionary(useLanguage().locale);
  const handle = value.trim().toLowerCase();
  return (
    <label className="community-field">
      <span>{c.username}</span>
      <input
        name="username"
        required
        maxLength={39}
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        value={value}
        onChange={(event) => setValue(event.target.value)}
      />
      <small>{c.usernameHint}</small>
      {(handle === username || validNewUsername(handle)) && (
        <small className="break-all">
          {c.profileUrl} <strong>{makerPath(handle)}</strong>
        </small>
      )}
    </label>
  );
}
