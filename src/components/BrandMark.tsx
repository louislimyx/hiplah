/* eslint-disable @next/next/no-img-element */

export default function BrandMark({
  className = "brand-mark",
}: {
  className?: string;
}) {
  return (
    <img
      className={className}
      src="/icons/hiplah-logo.svg?v=2"
      alt=""
      aria-hidden="true"
      width={34}
      height={34}
      decoding="async"
    />
  );
}
