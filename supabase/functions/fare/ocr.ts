// Manual review remains authoritative even if a provider is introduced later.
export interface Reader {
  compare(jpeg: Uint8Array): Promise<string[]>;
}
export async function hints(
  image: Uint8Array,
  provider?: Reader,
  charge?: () => Promise<boolean>,
) {
  try {
    if (provider && charge && (await charge()))
      return await provider.compare(image);
  } catch {}
  return [];
}
