import Image from "next/image";

export default function Avatar({
  src,
  name,
  size = 72,
}: {
  src?: string;
  name: string;
  size?: number;
}) {
  const style = { width: size, height: size, fontSize: size * 0.38 };
  if (src)
    return (
      <Image
        unoptimized
        className="maker-avatar"
        src={src}
        width={size}
        height={size}
        style={style}
        alt=""
      />
    );

  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => Array.from(word)[0])
    .join("");
  return (
    <span aria-hidden="true" className="maker-avatar" style={style}>
      {initials}
    </span>
  );
}
