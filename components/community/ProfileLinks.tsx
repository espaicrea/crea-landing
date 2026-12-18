import { ArrowUpRight } from "lucide-react";
import { networks, networkLabels, profileUrl } from "@/lib/community/social";
import type { User } from "@/lib/community/types";
import type { Copy } from "./ui";

export default function ProfileLinks({ user, c }: { user: User; c: Copy }) {
  const links = networks.map((network) => {
    const value =
      network === "github" && user.github_id
        ? user.github_login
        : user.social_links[network];
    const url = value && profileUrl(network, value);
    return url ? (
      <li key={network}>
        <a href={url} target="_blank" rel="me noopener noreferrer ugc">
          {network === "website" ? c.website : networkLabels[network]}
          <ArrowUpRight size={16} aria-hidden="true" />
        </a>
      </li>
    ) : null;
  });
  return links.some(Boolean) ? (
    <ul aria-label={c.socialLinks} className="profile-links">
      {links}
    </ul>
  ) : null;
}
