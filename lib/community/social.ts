export const networks = [
  "website",
  "instagram",
  "github",
  "linkedin",
  "twitter",
  "bluesky",
  "discord",
] as const;
export type Network = (typeof networks)[number];
export type SocialLinks = Partial<Record<Network, string>>;

export const networkLabels = {
  instagram: "Instagram",
  github: "GitHub",
  linkedin: "LinkedIn",
  twitter: "X / Twitter",
  bluesky: "Bluesky",
  discord: "Discord",
};

const profiles = {
  instagram: { prefix: "instagram.com/", handle: /^[\w.]{1,30}$/ },
  github: {
    prefix: "github.com/",
    handle: /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i,
  },
  linkedin: { prefix: "www.linkedin.com/in/", handle: /^[\p{L}\p{N}._-]+$/u },
  twitter: { prefix: "x.com/", handle: /^\w{1,15}$/ },
  bluesky: {
    prefix: "bsky.app/profile/",
    handle: /^(?:[a-z0-9-]+\.)+[a-z]{2,}$/i,
  },
  discord: { prefix: "discord.com/users/", handle: /^\d{15,22}$/ },
};

// Accept handles and pasted profile URLs. Rebuild social links on the provider's
// own domain, dropping tracking parameters and never following submitted URLs.
export function profileUrl(network: Network, input: string): string | null {
  const value = input.trim();
  if (!value || value.length > 2048 || /[\s\\]/.test(value)) return null;
  try {
    if (network === "website") {
      const url = new URL(
        /^[a-z][\w+.-]*:/i.test(value) ? value : "https://" + value,
      );
      if (
        !/^https?:$/.test(url.protocol) ||
        url.username ||
        url.password ||
        !url.hostname.includes(".")
      )
        return null;
      return url.href;
    }

    const { prefix, handle } = profiles[network];
    if (/^https?:\/\//i.test(value) || value.includes("/")) {
      const url = new URL(
        /^https?:\/\//i.test(value) ? value : "https://" + value,
      );
      if (url.username || url.password || url.port) return null;
      const host = url.hostname.replace(/^www\./, "");
      const path = decodeURIComponent(url.pathname).replace(/\/$/, "");
      if (network === "discord") {
        const invite =
          host === "discord.gg"
            ? path
            : host === "discord.com" && path.startsWith("/invite/")
              ? path.slice(7)
              : "";
        if (/^\/[\w-]+$/.test(invite)) return "https://discord.gg" + invite;
      }
      if (
        network === "linkedin" &&
        /^(?:[a-z]{2}\.)?linkedin\.com$/.test(host) &&
        /^\/(?:in|company)\/[\p{L}\p{N}._-]+$/u.test(path)
      )
        return new URL("https://www.linkedin.com" + path).href;
      const address =
        (network === "twitter" && host === "twitter.com" ? "x.com" : host) +
        path;
      if (!address.startsWith(prefix)) return null;
      return handle.test(address.slice(prefix.length))
        ? "https://" + address
        : null;
    }
    const username = value.replace(/^@/, "");
    if (username === "." || username === "..") return null;
    return handle.test(username)
      ? new URL("https://" + prefix + username).href
      : null;
  } catch {
    return null;
  }
}
