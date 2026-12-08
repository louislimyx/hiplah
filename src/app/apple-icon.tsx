import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#121212",
        }}
      >
        <svg width="126" height="88" viewBox="0 0 38 26" fill="none">
          <path
            d="M17.25 3.5 2.75 6.4v15.8l14.5-2.45V3.5Z"
            stroke="#E8DFC8"
            strokeWidth="1.35"
          />
          <path
            d="m20.75 3.5 14.5 2.9v15.8l-14.5-2.45V3.5Z"
            stroke="#E8DFC8"
            strokeWidth="1.35"
          />
        </svg>
      </div>
    ),
    size,
  );
}
