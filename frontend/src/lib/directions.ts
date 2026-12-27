/** Opens the way to an address in the device's maps app: Apple's on Apple devices, and otherwise Google's. */
export function directionsHref(address: string, device = navigator.userAgent): string {
  const to = address.replace(/\s+/g, ' ').trim();
  return /iPhone|iPad|Macintosh/.test(device)
    ? `https://maps.apple.com/?${new URLSearchParams({ daddr: to })}`
    : `https://www.google.com/maps/dir/?${new URLSearchParams({ api: '1', destination: to })}`;
}
