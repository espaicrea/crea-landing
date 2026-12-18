"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import { dictionary } from "@/lib/community/i18n";

export default function BannerField({ id, alt }: { id?: string | null; alt?: string }) {
  const { locale } = useLanguage();
  const c = dictionary(locale);
  const [preview, setPreview] = useState("");
  const [remove, setRemove] = useState(false);
  useEffect(() => {
    return () => { if (preview) URL.revokeObjectURL(preview); };
  }, [preview]);
  const src = preview || (id && !remove ? `/api/media/${id}` : "");
  return (
    <div className="grid min-w-0 gap-3">
      <label className="community-field">
        <span>{c.banner} ({c.optional})</span>
        <input
          type="file"
          name="banner"
          accept="image/jpeg,image/png,image/webp"
          onChange={(event) => {
            const file = event.target.files?.[0];
            const invalid = file && (file.size > 5 * 1024 * 1024 ||
              !["image/jpeg", "image/png", "image/webp"].includes(file.type));
            event.target.setCustomValidity(invalid ? c.imageError : "");
            if (invalid) event.target.reportValidity();
            setPreview(file && !invalid ? URL.createObjectURL(file) : "");
            setRemove(false);
          }}
        />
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
