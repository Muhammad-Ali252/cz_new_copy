// The specific logo images that are wide "scene" compositions and look too small inside
// a square card under plain object-contain - these are the only ones that should ever go
// through AutoTransparentImgComponent. Every other game's logo stays a plain <img>.
const WIDE_LOGO_URLS = new Set<string>([
  'https://gamelogoo.pages.dev/DarkCastle_logo.png',
  'https://gamelogoo.pages.dev/diamond%20and%20mines_logo.png',
  'https://gamelogoo.pages.dev/europeanRoulette_logo.png',
  'https://gamelogoo.pages.dev/HexaKeno_logo.png',
  'https://gamelogoo.pages.dev/prismDash_logo.png',
]);

export function isWideLogo(imageUrl: string | null | undefined): boolean {
  return !!imageUrl && WIDE_LOGO_URLS.has(imageUrl);
}
