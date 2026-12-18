"use client";

import Image from "next/image";
import { useImagePreview } from "@/hooks/use-image-preview";
import { useLanguage } from "@/components/LanguageProvider";
import { dictionary } from "@/lib/community/i18n";

export default function BannerField({ id, alt }: { id?: string | null; alt?: string }) {
  const { locale } = useLanguage();
  const c = dictionary(locale);
  const { src, preview, remove, setRemove, fileProps } = useImagePreview(id, c.imageError);
  return (
    <div className="grid min-w-0 gap-3">
      <label className="community-field">
        <span>{c.banner} ({c.optional})</span>
        <input name="banner" {...fileProps} />
        <small>{c.bannerHint}</small>
      </label>
      {src && (
        <>
          <Image unoptimized width={1600} height={600} className="project-banner" src={src} alt="" />
          <label className="community-field">
            <span>{c.bannerAlt} ({c.optional})</span>
            <input key={src} name="banner_alt" maxLength={300} defaultValue={preview ? "" : alt} />
          </label>
        </>
      )}
      {id && !preview && (
        <label className="community-check">
          <input type="checkbox" name="remove_banner" value="yes" checked={remove}
            onChange={(event) => setRemove(event.target.checked)} />
          {c.removeBanner}
        </label>
      )}
    </div>
  );
}
