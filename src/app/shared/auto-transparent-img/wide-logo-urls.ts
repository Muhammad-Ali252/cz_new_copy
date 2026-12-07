// The specific logo images that are wide "scene" compositions and look too small inside
// a square card under plain object-contain - these are the only ones that should ever go
// through AutoTransparentImgComponent. Every other game's logo stays a plain <img>.
const WIDE_LOGO_URLS = new Set<string>([
  '/remote/gamelogoo.pages.dev/DarkCastle_logo.webp',
  '/remote/gamelogoo.pages.dev/diamond%20and%20mines_logo.webp',
  '/remote/gamelogoo.pages.dev/europeanRoulette_logo.webp',
  '/remote/gamelogoo.pages.dev/HexaKeno_logo.webp',
  '/remote/gamelogoo.pages.dev/prismDash_logo.webp',
]);

export function isWideLogo(imageUrl: string | null | undefined): boolean {
  return !!imageUrl && WIDE_LOGO_URLS.has(imageUrl);
}
