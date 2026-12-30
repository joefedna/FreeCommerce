/**
 * Couriers a store can hand its own parcels to, without any account connected here.
 * Used by the API, the dashboard and the storefront, so nothing here may need the server.
 *
 * `link` opens the page of one parcel. Couriers without such a link have only `page`, where the
 * shopper types the number.
 */
type KnownCourier = { name: string } & ({ link: (number: string) => string } | { page: string });

export const COURIERS: KnownCourier[] = [
  { name: 'Amazon Shipping', link: (n) => `https://track.amazon.in/tracking/${n}` },
  { name: 'Blue Dart', link: (n) => `https://www.bluedart.com/trackdartresultthirdparty?trackFor=0&trackNo=${n}` },
  { name: 'Delhivery', page: 'https://www.delhivery.com/tracking' },
  { name: 'DHL', link: (n) => `https://www.dhl.com/in-en/home/tracking.html?tracking-id=${n}&submit=1` },
  { name: 'DTDC', link: (n) => `https://www.dtdc.com/track-your-shipment/?awb=${n}` },
  { name: 'Ekart', link: (n) => `https://ekartlogistics.com/ekartlogistics-web/shipmenttrack/${n}` },
  { name: 'FedEx', link: (n) => `https://www.fedex.com/fedextrack/?trknbr=${n}` },
  { name: 'India Post', page: 'https://www.indiapost.gov.in/' },
  { name: 'Professional Couriers', page: 'https://www.tpcindia.com/' },
  { name: 'Shadowfax', page: 'https://tracker.shadowfax.in/' },
  { name: 'Shree Maruti', link: (n) => `https://tracking.shreemaruti.com/${n}` },
  { name: 'Trackon', link: (n) => `https://www.trackon.in/courier-tracking?awb=${n}` },
  { name: 'Xpressbees', link: (n) => `https://www.xpressbees.com/shipment/tracking?awbNo=${n}` },
];

export const knownCourier = (name: string | null | undefined) =>
  COURIERS.find((c) => c.name.toLowerCase() === name?.trim().toLowerCase());

/** Where a parcel can be followed, or null for a courier that is not in the list. */
export function courierLink(name: string | null | undefined, number: string | null | undefined): string | null {
  const courier = knownCourier(name);
  if (!courier || !number) return null;
  return 'link' in courier ? courier.link(encodeURIComponent(number)) : courier.page;
}

/** True when the link leads to a page that asks for the number. */
export const asksForNumber = (name: string | null | undefined, url: string | null | undefined) => {
  const courier = knownCourier(name);
  return Boolean(courier && 'page' in courier && courier.page === url);
};
