import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "hiplah",
    short_name: "hiplah",
    description:
      "Ad-free, full-resolution photo chapters and simple planning tools for trips, celebrations, and special moments.",
    start_url: "/",
    display: "standalone",
    background_color: "#121212",
    theme_color: "#121212",
    icons: [
      {
        src: "/icons/hiplah-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icons/hiplah-512.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
  };
}
