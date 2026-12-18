"use client";

import { useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import { dictionary } from "@/lib/community/i18n";
import type { Visibility } from "@/lib/community/types";

export default function ProfileVisibility({ initial }: { initial: Visibility }) {
  const c = dictionary(useLanguage().locale);
  const [value, setValue] = useState(initial);
  return (
    <label className="community-field">
      <span>{c.profileVisibility}</span>
      <select
        name="profile_visibility"
        value={value}
        onChange={(event) => setValue(event.target.value === "public" ? "public" : "private")}
      >
        <option value="private">{c.private}</option>
        <option value="public">{c.public}</option>
      </select>
      <small aria-live="polite">
        {value === "private" ? c.privateProfileHint : c.publicProfileHint}
      </small>
    </label>
  );
}
