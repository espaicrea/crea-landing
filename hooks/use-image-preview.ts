"use client";

import { useEffect, useState, type ChangeEvent } from "react";

export function useImagePreview(id: string | null | undefined, error: string) {
  const [preview, setPreview] = useState("");
  const [remove, setRemove] = useState(false);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  function onChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    const invalid =
      file &&
      (file.size > 5 * 1024 * 1024 ||
        !["image/jpeg", "image/png", "image/webp"].includes(file.type));
    input.setCustomValidity(invalid ? error : "");
    if (invalid) input.reportValidity();
    setPreview(file && !invalid ? URL.createObjectURL(file) : "");
    setRemove(false);
  }

  return {
    src: preview || (id && !remove ? `/api/media/${id}` : ""),
    preview,
    remove,
    setRemove,
    fileProps: {
      type: "file",
      accept: "image/jpeg,image/png,image/webp",
      onChange,
    },
  };
}
