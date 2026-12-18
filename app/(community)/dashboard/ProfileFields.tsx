"use client";

import { useImagePreview } from "@/hooks/use-image-preview";
import Avatar from "@/components/community/Avatar";
import { useLanguage } from "@/components/LanguageProvider";
import { dictionary } from "@/lib/community/i18n";
import {
  networkLabels,
  networks,
  profileUrl,
  type SocialLinks,
} from "@/lib/community/social";

const examples = {
  website: "https://example.com",
  instagram: "@crea",
  github: "github.com/crea",
  linkedin: "linkedin.com/in/crea",
  twitter: "@crea",
  bluesky: "@crea.bsky.social",
  discord: "discord.com/users/…",
};

export function SocialFields({
  links,
  githubLogin,
}: {
  links: SocialLinks;
  githubLogin: string | null;
}) {
  const c = dictionary(useLanguage().locale);
  return (
    <fieldset className="min-w-0">
      <legend className="text-xl font-extrabold">{c.socialLinks}</legend>
      <p className="community-hint mt-1 mb-4">{c.socialHint}</p>
      <div className="profile-link-fields">
        {networks.map((network) => {
          const linked = network === "github" && githubLogin;
          const label =
            network === "website" ? c.website : networkLabels[network];
          return (
            <label key={network} className="community-field">
              <span>{label}</span>
              <input
                name={network}
                type="text"
                inputMode={network === "website" ? "url" : "text"}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                maxLength={2048}
                disabled={!!linked}
                placeholder={examples[network]}
                defaultValue={linked ? "@" + linked : (links[network] ?? "")}
                onChange={(event) => {
                  const input = event.currentTarget;
                  const invalid =
                    input.value.trim() && !profileUrl(network, input.value);
                  input.setCustomValidity(invalid ? c.invalidSocial : "");
                }}
              />
              {linked && <small>{c.linkedGithub}</small>}
              {network === "discord" && <small>{c.discordHint}</small>}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

export function AvatarField({ id, name }: { id: string | null; name: string }) {
  const c = dictionary(useLanguage().locale);
  const { src, preview, remove, setRemove, fileProps } = useImagePreview(
    id,
    c.imageError,
  );
  return (
    <div className="profile-photo-field">
      <Avatar src={src} name={name} size={88} />
      <div className="min-w-0">
        <label className="community-field">
          <span>{c.avatar}</span>
          <input name="avatar" {...fileProps} />
          <small>{c.avatarHint}</small>
        </label>
        {id && !preview && (
          <label className="community-check">
            <input
              type="checkbox"
              name="remove_avatar"
              value="yes"
              checked={remove}
              onChange={(event) => setRemove(event.target.checked)}
            />
            {c.removeAvatar}
          </label>
        )}
      </div>
    </div>
  );
}
