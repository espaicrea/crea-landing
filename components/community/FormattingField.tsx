"use client";

import { memo, useDeferredValue, useId, useLayoutEffect, useRef, useState } from "react";
import {
  Bold,
  Italic,
  Strikethrough,
  Heading2,
  List,
  ListOrdered,
  Quote,
  Code,
  Link2,
  Eye,
} from "lucide-react";
import { useLanguage } from "@/components/LanguageProvider";
import { dictionary } from "@/lib/community/i18n";
import { formatSelection, type Format } from "@/lib/community/formatting";
import FormattedText from "./FormattedText";

const Preview = memo(FormattedText);

const tools = [
  ["bold", Bold],
  ["italic", Italic],
  ["strike", Strikethrough],
  ["heading", Heading2],
  ["bulletList", List],
  ["orderedList", ListOrdered],
  ["quote", Quote],
  ["inlineCode", Code],
  ["insertLink", Link2],
] as const;

export default function FormattingField({
  label,
  name,
  defaultValue = "",
  rows,
  maxLength,
  required = false,
}: {
  label: string;
  name: "description" | "writeup" | "body";
  defaultValue?: string;
  rows: number;
  maxLength: number;
  required?: boolean;
}) {
  const c = dictionary(useLanguage().locale);
  const id = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const selection = useRef<{ start: number; end: number } | null>(null);
  const [value, setValue] = useState(defaultValue);
  const [preview, setPreview] = useState(false);
  const previewText = useDeferredValue(preview ? value : "");
  const [limit, setLimit] = useState(false);

  // Restore selection as soon as React commits the edit, before the next keystroke.
  useLayoutEffect(() => {
    if (!selection.current) return;
    field.current?.setSelectionRange(selection.current.start, selection.current.end);
    selection.current = null;
  }, [value]);

  function apply(format: Format) {
    const input = field.current!;
    const next = formatSelection(
      input.value,
      input.selectionStart,
      input.selectionEnd,
      format,
      c.formatText,
    );
    input.focus({ preventScroll: true });
    setLimit(next.value.length > maxLength);
    if (next.value.length > maxLength) return;
    selection.current = next;
    setValue(next.value);
  }

  return (
    <div className="community-field formatting-field">
      <label htmlFor={id}>{label}</label>
      <div>
        <div
          className="formatting-tools"
          role="group"
          aria-label={c.formatting}
        >
          {tools.map(([format, Icon]) => (
            <button
              key={format}
              type="button"
              aria-label={c[format]}
              title={c[format]}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => apply(format)}
            >
              <Icon size={17} aria-hidden="true" />
            </button>
          ))}
          <button
            type="button"
            className="ml-auto"
            aria-pressed={preview}
            aria-controls={id + "-preview"}
            onClick={() => setPreview(!preview)}
          >
            <Eye size={16} aria-hidden="true" /> {c.preview}
          </button>
        </div>
        <textarea
          id={id}
          ref={field}
          name={name}
          rows={rows}
          required={required}
          maxLength={maxLength}
          value={value}
          aria-describedby={id + "-hint"}
          onChange={(event) => {
            setValue(event.target.value);
            setLimit(false);
          }}
          onKeyDown={(event) => {
            if (
              !(event.metaKey || event.ctrlKey) ||
              event.altKey ||
              event.shiftKey
            )
              return;
            const key = event.key.toLowerCase();
            if (key !== "b" && key !== "i" && key !== "k") return;
            event.preventDefault();
            apply(key === "b" ? "bold" : key === "i" ? "italic" : "insertLink");
          }}
        />
      </div>
      <small id={id + "-hint"} className="flex flex-wrap justify-between gap-1">
        <span>{c.markdownHint}</span>
        <span className="tabular-nums">
          {value.length} / {maxLength}
        </span>
      </small>
      {limit && (
        <small role="alert" className="community-alert">
          {c.formatLimit}
        </small>
      )}
      <div
        id={id + "-preview"}
        className="formatting-preview"
        hidden={!preview}
      >
        {preview &&
          (previewText.trim() ? (
            <Preview text={previewText} />
          ) : (
            <p>{c.previewEmpty}</p>
          ))}
      </div>
    </div>
  );
}
