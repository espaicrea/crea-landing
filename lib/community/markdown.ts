import { Marked, type Token, type Tokens } from "marked";

// Only tokenize. The UI builds React elements from a fixed set of tokens.
const markdown = new Marked({
  breaks: true,
  gfm: true,
  tokenizer: { table: () => undefined },
});

export function parseMarkdown(source: string): Token[] {
  try {
    const tokens = markdown.lexer(source);
    if (tokens.length) return tokens;
  } catch {
    // Deeply nested input should still be readable and editable.
  }
  return [{ type: "text", raw: source, text: source }];
}

export function webLink(href: string) {
  try {
    const url = new URL(href);
    if (url.protocol === "https:" || url.protocol === "http:") return url.href;
  } catch {
    return undefined;
  }
}

// Marked encodes inline code for HTML, but both React and PDFs need text.
const entities: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
};

export function literal(token: Token): string {
  switch (token.type) {
    case "escape":
      return token.raw.slice(1);
    case "codespan":
      return token.text.replace(
        /&(?:amp|lt|gt|quot|#39);/g,
        (entity: string) => entities[entity],
      );
    case "code":
      return token.text;
    case "image":
      return token.text || token.raw;
    case "br":
      return "\n";
    case "space":
    case "def":
    case "hr":
      return "";
    default:
      return token.raw;
  }
}

function textContent(tokens: Token[], depth = 0, blocks = true): string {
  return tokens
    .map((token) => {
      if (depth >= 32) return token.raw;
      if (token.type === "list") {
        return token.items
          .map((item: Tokens.ListItem, i: number) => {
            const marker = token.ordered ? `${Number(token.start) + i}.` : "•";
            const content = textContent(item.tokens, depth + 1).replaceAll(
              "\n",
              "\n  ",
            );
            return `${marker} ${content}`;
          })
          .join("\n");
      }
      if (!("tokens" in token && token.tokens)) return literal(token);
      const text = textContent(
        token.tokens,
        depth + 1,
        token.type === "blockquote",
      );
      if (token.type === "link" && webLink(token.href) && text !== token.href)
        return `${text} (${token.href})`;
      return text;
    })
    .join(blocks ? "\n" : "");
}

export function markdownText(source: string) {
  return textContent(parseMarkdown(source)).trim();
}
