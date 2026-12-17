import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/ops/site-diary",
    name: "UrbanCode Site Operations",
    short_name: "UrbanCode",
    description: "UrbanCode project site reporting and operations.",
    start_url: "/ops/site-diary",
    scope: "/",
    display: "standalone",
    background_color: "#f5f1e9",
    theme_color: "#10263f",
    orientation: "any",
    icons: [{ src: "/urbancode-icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
