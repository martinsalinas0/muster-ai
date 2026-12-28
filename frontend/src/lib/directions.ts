/** Opens the way to an address in the device's maps app: Apple's on Apple devices, and otherwise Google's. */
export function directionsHref(address: string, device = navigator.userAgent): string {
  const to = address.replace(/\s+/g, ' ').trim();
  return /iPhone|iPad|Macintosh/.test(device)
    ? `https://maps.apple.com/?${new URLSearchParams({ daddr: to })}`
    : `https://www.google.com/maps/dir/?${new URLSearchParams({ api: '1', destination: to })}`;
}

/** Google's own limits for one link: this many stops, and this many letters. Phones open fewer. */
const STOPS = { phone: 4, elsewhere: 10 };
const LONGEST_LINK = 2048;

/**
 * Opens a whole trip in Google Maps, in the given order, starting from where the
 * device is. A trip with too many stops for one link becomes several, and each
 * starts where the one before it ends.
 */
export function tripHrefs(addresses: readonly string[], device = navigator.userAgent): { href: string; stops: number }[] {
  const most = /iPhone|iPad|Android|Mobile/.test(device) ? STOPS.phone : STOPS.elsewhere;
  const all = addresses.map((address) => address.replace(/\s+/g, ' ').trim());
  const link = (from: number, to: number) =>
    `https://www.google.com/maps/dir/?${new URLSearchParams({
      api: '1',
      ...(from > 0 && { origin: all[from - 1]! }),
      destination: all[to - 1]!,
      // The "|" keeps stops apart, so an address cannot have one.
      ...(to - from > 1 && { waypoints: all.slice(from, to - 1).map((stop) => stop.replaceAll('|', ' ')).join('|') }),
      travelmode: 'driving',
    })}`;
  const parts = [];
  for (let from = 0, to; from < all.length; from = to) {
    to = Math.min(from + most, all.length);
    while (to - from > 1 && link(from, to).length > LONGEST_LINK) to--;
    parts.push({ href: link(from, to), stops: to - from });
  }
  return parts;
}
