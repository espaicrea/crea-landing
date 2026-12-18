const marks = {
  bold: "**",
  italic: "*",
  strike: "~~",
  inlineCode: "`",
};
const prefixes = {
  heading: "## ",
  bulletList: "- ",
  orderedList: "1. ",
  quote: "> ",
};

export type Format = keyof typeof marks | keyof typeof prefixes | "insertLink";

// Offsets use the same UTF-16 units as textarea.selectionStart/End.
export function formatSelection(
  text: string,
  start: number,
  end: number,
  format: Format,
  placeholder: string,
) {
  function replace(
    from: number,
    to: number,
    insert: string,
    offset: number,
    length: number,
  ) {
    return {
      value: text.slice(0, from) + insert + text.slice(to),
      start: from + offset,
      end: from + offset + length,
    };
  }
  if (format in prefixes) {
    const from = text.slice(0, start).lastIndexOf("\n") + 1;
    const newline = text.indexOf(
      "\n",
      end > start && text[end - 1] === "\n" ? end - 1 : end,
    );
    const to = newline === -1 ? text.length : newline;
    const lines = text.slice(from, to).split("\n");
    const prefix = prefixes[format as keyof typeof prefixes];
    const remove = lines.every((line) =>
      format === "orderedList" ? /^\d+\. /.test(line) : line.startsWith(prefix),
    );
    const insert = lines
      .map((line, i) => {
        const content = line.replace(/^(?:#{1,6}|[-+*]|\d+\.|>) /, "");
        if (remove) return content;
        return (format === "orderedList" ? `${i + 1}. ` : prefix) + content;
      })
      .join("\n");
    return start === end
      ? replace(from, to, insert, Math.max(0, start - to + insert.length), 0)
      : replace(from, to, insert, 0, insert.length);
  }

  const selected = text.slice(start, end);
  const label = selected.trim() || placeholder;
  if (format === "insertLink") {
    const url = "https://";
    if (/^https?:\/\/\S+$/i.test(label))
      return replace(
        start,
        end,
        `[${placeholder}](${label})`,
        1,
        placeholder.length,
      );
    return replace(
      start,
      end,
      `[${label}](${url})`,
      label.length + 3,
      url.length,
    );
  }

  const mark = marks[format as keyof typeof marks];
  const before = text.slice(0, start);
  const after = text.slice(end);
  if (
    before.endsWith(mark) &&
    after.startsWith(mark) &&
    !(format === "italic" && before.endsWith("**") && !before.endsWith("***"))
  )
    return replace(
      start - mark.length,
      end + mark.length,
      selected,
      0,
      selected.length,
    );
  if (format === "inlineCode" && label.includes("\n")) {
    const fence = "```";
    return replace(
      start,
      end,
      fence + "\n" + label + "\n" + fence,
      4,
      label.length,
    );
  }
  const left = selected.length - selected.trimStart().length;
  const right = selected.trim()
    ? selected.length - selected.trimEnd().length
    : 0;
  return replace(
    start + left,
    end - right,
    mark + label + mark,
    mark.length,
    label.length,
  );
}
