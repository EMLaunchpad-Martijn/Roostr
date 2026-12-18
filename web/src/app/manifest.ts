import type { MetadataRoute } from "next";

// Zo kan Roostr op een telefoon of laptop als app op het startscherm staan.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Roostr",
    short_name: "Roostr",
    description: "Lesroosters, vervangingen en de dag van elke leerkracht en klas.",
    lang: "nl-BE",
    start_url: "/scholen",
    scope: "/",
    display: "standalone",
    background_color: "#eef1f8",
    theme_color: "#00195e",
    icons: [
      { src: "/app-icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/app-icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/app-icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
