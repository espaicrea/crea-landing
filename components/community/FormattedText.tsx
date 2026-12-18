import React, { Fragment, type ReactNode } from "react";
import type { Token } from "marked";
import { literal, parseMarkdown, webLink } from "@/lib/community/markdown";

function renderTokens(tokens: Token[], depth = 0): ReactNode {
  return tokens.map((token, index) => {
    if (depth >= 32) return token.raw;
    const children =
      "tokens" in token && token.tokens
        ? renderTokens(token.tokens, depth + 1)
        : literal(token);
    switch (token.type) {
      case "paragraph":
        return <p key={index}>{children}</p>;
      case "heading": {
        const Heading =
          token.depth === 1 ? "h3" : token.depth === 2 ? "h4" : "h5";
        return <Heading key={index}>{children}</Heading>;
      }
      case "strong":
        return <strong key={index}>{children}</strong>;
      case "em":
        return <em key={index}>{children}</em>;
      case "del":
        return <del key={index}>{children}</del>;
      case "br":
        return <br key={index} />;
      case "hr":
        return <hr key={index} />;
      case "codespan":
        return <code key={index}>{children}</code>;
      case "code":
        return (
          <pre key={index}>
            <code>{children}</code>
          </pre>
        );
      case "blockquote":
        return <blockquote key={index}>{children}</blockquote>;
      case "list": {
        const items = renderTokens(token.items, depth + 1);
        return token.ordered ? (
          <ol key={index} start={Number(token.start)}>
            {items}
          </ol>
        ) : (
          <ul key={index}>{items}</ul>
        );
      }
      case "list_item":
        return (
          <li key={index}>
            {token.task && (token.checked ? "☑ " : "☐ ")}
            {children}
          </li>
        );
      case "link": {
        const href = webLink(token.href);
        if (href)
          return (
            <a
              key={index}
              href={href}
              target="_blank"
              rel="noopener noreferrer nofollow ugc"
            >
              {children}
            </a>
          );
      }
    }
    // Raw HTML remains text. Markdown images never fetch remote content.
    return <Fragment key={index}>{children}</Fragment>;
  });
}

export default function FormattedText({
  text,
  className = "",
}: {
  text: string;
  className?: string;
}) {
  return (
    <div className={`formatted-text ${className}`}>
      {renderTokens(parseMarkdown(text))}
    </div>
  );
}
