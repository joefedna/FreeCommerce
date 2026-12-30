import type { ManualGateway } from './types';

// A QR code that pays straight into the merchant's bank account, with no gateway and no fee.
// UPI has no public way to ask whether a payment arrived, so staff check and approve each one.
// Idea and app links: https://github.com/robinsaharaya/upipay (MIT)

/** Each app opens with its own address. On an iPhone, "upi:" opens whichever app claimed it first. */
const APPS = [
  { name: 'Google Pay', address: 'tez://upi/pay' },
  { name: 'PhonePe', address: 'phonepe://pay' },
  { name: 'Paytm', address: 'paytmmp://pay' },
  { name: 'Other UPI app', address: 'upi://pay' },
];

export const upi: ManualGateway = {
  id: 'upi_qr',
  name: 'UPI QR code',
  description: 'Customers scan a QR code and pay straight to your UPI ID. No fees and no signup. You check and approve each payment.',
  docsUrl: 'https://www.npci.org.in/what-we-do/upi/product-overview',
  manual: true,

  fields: [
    {
      key: 'upi_id',
      label: 'UPI ID',
      help: 'Where the money goes, for example yourshop@okhdfcbank. Check every letter: money sent to a wrong ID cannot be called back.',
      placeholder: 'yourshop@bank',
      pattern: '[A-Za-z0-9._\\-]{2,256}@[A-Za-z][A-Za-z0-9]{1,63}',
      secret: false,
    },
    {
      key: 'payee_name',
      label: 'Name on the account',
      help: 'Customers see this next to the QR code, and compare it with the name in their UPI app.',
      pattern: '[^\\x00-\\x1f#]{2,60}',
      secret: false,
    },
  ],

  setupSteps: [
    {
      title: 'Find your UPI ID',
      text: 'It is in the profile of your UPI app. Use the one of a business account if you can: banks limit how much a personal ID can receive, and some apps refuse to open a payment to one from a website.',
    },
    {
      title: 'Approve payments yourself',
      text: 'After paying, the customer enters the 12-digit reference number of the payment. You find it under Orders, look for the money in your bank or UPI app, and approve. Only then is the order placed.',
    },
    {
      title: 'Know the limits',
      text: 'Anyone can type a reference number, so never approve from a screenshot. Refunds are sent by you, from your UPI app. For orders that confirm themselves, connect a payment gateway instead.',
    },
  ],

  payment(credentials, { reference, amount }) {
    const query = [
      // Not encoded, because some apps do not read "%40". The pattern above allows nothing else that needs it.
      `pa=${credentials.upi_id}`,
      `pn=${encodeURIComponent(credentials.payee_name)}`,
      `am=${(amount / 100).toFixed(2)}`,
      'cu=INR',
      `tr=${reference}`,
      `tn=${encodeURIComponent(`Order ${reference}`)}`,
    ].join('&');
    return {
      payee: credentials.payee_name,
      upi_id: credentials.upi_id,
      reference,
      uri: `upi://pay?${query}`,
      apps: APPS.map(({ name, address }) => ({ name, url: `${address}?${query}` })),
    };
  },
};
