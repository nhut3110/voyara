export function guardDesignSystemGalleryRoute(
  nodeEnv: string | undefined,
  triggerNotFound: () => never
): void {
  if (nodeEnv === "production") {
    triggerNotFound();
  }
}
