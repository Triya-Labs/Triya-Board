/**
 * The web app manifest (PRV-2, HOME-4, ARCHITECTURE §11). `vite.config.ts` hands it to
 * vite-plugin-pwa; `config/manifest.test.ts` checks that every icon it names exists at the size
 * it claims. The PNGs are drawn from the SVGs in `public/icons` by `node scripts/make-icons.ts`.
 */

/** The app's colour: the icon's background, the title bar of the installed app. */
export const THEME_COLOR = "#1f2a44";
export const BACKGROUND_COLOR = "#ffffff";

export interface ManifestIcon {
  readonly src: string;
  readonly sizes: string;
  readonly type: "image/png" | "image/svg+xml";
  readonly purpose?: "any" | "maskable";
}

/** Sizes of the ordinary icon: launchers, the dock, the task bar, the install dialog. */
export const ICON_SIZES = [48, 72, 96, 128, 144, 192, 256, 384, 512] as const;
/** Sizes of the maskable icon, whose artwork keeps to the safe circle (Android, ChromeOS). */
export const MASKABLE_ICON_SIZES = [192, 512] as const;
/** Sizes of the iPad's home-screen icon: iPad, iPad Pro, and the size Safari asks for by default. */
export const APPLE_TOUCH_ICON_SIZES = [152, 167, 180] as const;

export const iconFile = (size: number) => `icon-${size}.png`;
export const maskableIconFile = (size: number) => `icon-maskable-${size}.png`;
export const appleTouchIconFile = (size: number) =>
  size === 180 ? "apple-touch-icon.png" : `apple-touch-icon-${size}.png`;

const png = (file: string, size: number, purpose?: "maskable"): ManifestIcon => ({
  src: `/icons/${file}`,
  sizes: `${size}x${size}`,
  type: "image/png",
  ...(purpose ? { purpose } : {}),
});

export const MANIFEST = {
  id: "/",
  name: "Triya Board",
  short_name: "Triya Board",
  description: "Fast engineering whiteboards. Revisioned, offline, not to scale.",
  lang: "en",
  dir: "ltr" as const,
  display: "standalone" as const,
  orientation: "any" as const,
  start_url: "/",
  scope: "/",
  theme_color: THEME_COLOR,
  background_color: BACKGROUND_COLOR,
  categories: ["productivity", "utilities"],
  // The installed app's icon offers "New quick sketch" (HOME-4). The address is handled by
  // src/app/QuickSketchAction.tsx.
  shortcuts: [
    {
      name: "New quick sketch",
      short_name: "Quick sketch",
      description: "Open a blank board at once",
      url: "/?action=quick-sketch",
      icons: [png(iconFile(96), 96), png(iconFile(192), 192)],
    },
  ],
  icons: [
    { src: "/icons/icon.svg", sizes: "any", type: "image/svg+xml" },
    ...ICON_SIZES.map((size) => png(iconFile(size), size)),
    ...MASKABLE_ICON_SIZES.map((size) => png(maskableIconFile(size), size, "maskable")),
  ],
};
