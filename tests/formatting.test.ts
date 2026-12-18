import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import FormattedText from "../components/community/FormattedText";
import { formatSelection } from "../lib/community/formatting";
import { markdownText } from "../lib/community/markdown";

const render = (text: string) =>
  renderToStaticMarkup(createElement(FormattedText, { text }));

test("project text renders inline formatting, blocks, line breaks and literal code", () => {
  const html = render(
    [
      "## Prototype",
      "",
      "It's **ready** & *working*.",
      "~~old~~ `<code>`",
      "",
      "- First",
      "- Next",
      "",
      "> Quote",
      "",
      "1. A",
      "2. B",
      "",
      "```",
      "<div>text</div>",
      "```",
    ].join("\n"),
  );
  assert.ok(html.includes("<h4>Prototype</h4>"));
  assert.ok(
    html.includes(
      "It&#x27;s <strong>ready</strong> &amp; <em>working</em>.<br/>",
    ),
  );
  assert.ok(html.includes("<del>old</del> <code>&lt;code&gt;</code>"));
  assert.ok(html.includes("<ul><li>First</li><li>Next</li></ul>"));
  assert.ok(html.includes("<blockquote><p>Quote</p></blockquote>"));
  assert.ok(html.includes('<ol start="1"><li>A</li><li>B</li></ol>'));
  assert.ok(
    html.includes("<pre><code>&lt;div&gt;text&lt;/div&gt;</code></pre>"),
  );
});

test("only web links are clickable and no markup or inline images are injected", () => {
  const html = render(
    [
      "[web](https://example.org/a?x=3&y=4) [script](javascript:alert(1))",
      "[data](data:text/html,hi) [relative](//example.org) ![photo](https://example.org/photo)",
      "",
      "<script>evil()</script>",
      "",
      "<img src=x onerror=alert(1)>",
    ].join("\n"),
  );
  assert.equal(html.match(/<a /g)?.length, 1);
  assert.ok(html.includes('href="https://example.org/a?x=3&amp;y=4"'));
  assert.ok(html.includes("noopener noreferrer"));
  assert.doesNotMatch(
    html,
    /<img|<script|javascript:|data:text|example.org\/photo/,
  );
  assert.ok(html.includes("&lt;script&gt;evil()&lt;/script&gt;"));
});

test("formatting toggles a selection and preserves surrounding whitespace", () => {
  const edit = formatSelection("Go faster now", 3, 10, "bold", "text");
  assert.deepEqual(edit, { value: "Go **faster** now", start: 5, end: 11 });
  assert.equal(
    formatSelection(edit.value, edit.start, edit.end, "bold", "text").value,
    "Go faster now",
  );
  const link = formatSelection("Read more", 5, 9, "insertLink", "text");
  assert.equal(link.value, "Read [more](https://)");
  assert.equal(link.value.slice(link.start, link.end), "https://");
  const list = formatSelection(
    "Intro\nOne\nTwo\nEnd",
    6,
    14,
    "orderedList",
    "text",
  );
  assert.equal(list.value, "Intro\n1. One\n2. Two\nEnd");
  assert.equal(
    formatSelection(list.value, list.start, list.end, "orderedList", "text")
      .value,
    "Intro\nOne\nTwo\nEnd",
  );
});

test("reports keep list items and web addresses without Markdown syntax", () => {
  assert.equal(
    markdownText(
      "## Notes\n\n- **Built**\n- [Demo](https://example.org)\n\n`a < b`",
    ),
    "Notes\n• Built\n• Demo (https://example.org)\n\na < b",
  );
  assert.equal(
    markdownText("First\n\n```\ncode\n```\n\nLast"),
    "First\n\ncode\n\nLast",
  );
  assert.equal(markdownText("- A\n  - B\n- C"), "• A\n  • B\n• C");
});
