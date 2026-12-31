"use client";

import { Check, Link2 } from "lucide-react";
import { useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import { dictionary } from "@/lib/community/i18n";

export default function CopyProjectLink({ path }: { path: string }) {
  const c = dictionary(useLanguage().locale);
  const [copied, setCopied] = useState(false);
  const [fallback, setFallback] = useState("");

  async function copy() {
    const url = new URL(path, window.location.origin).href;
    try {
      await navigator.clipboard.writeText(url);
      setFallback("");
      setCopied(true);
    } catch {
      setCopied(false);
      setFallback(url);
    }
  }

  return (
    <div>
      <button
        type="button"
        className="community-button secondary"
        onClick={copy}
        onBlur={() => setCopied(false)}
      >
        {copied ? <Check size={18} aria-hidden /> : <Link2 size={18} aria-hidden />}
        <span aria-live="polite">{copied ? c.linkCopied : c.copyProjectLink}</span>
      </button>
      {fallback && (
        <input
          className="block w-full max-w-lg border-2 bg-white p-2"
          readOnly
          aria-label={c.projectSlug}
          value={fallback}
          onFocus={(event) => event.target.select()}
        />
      )}
    </div>
  );
}
