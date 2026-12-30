# Indian payment gateways

Which gateways work today, and which could be added.

RBI status comes from the Reserve Bank of India's lists of payment aggregators, read in December 2026: [authorised payment system operators](https://www.rbi.org.in/Scripts/PublicationsView.aspx?id=12043) and [status of online payment aggregator applications](https://www.rbi.org.in/Scripts/bs_viewcontent.aspx?Id=4236). Status changes, so check again before you sign up.

## Built in

| Gateway | RBI status | Checkout |
| --- | --- | --- |
| Razorpay | Authorised | Popup |
| Cashfree Payments | Authorised | Popup |
| PhonePe Payment Gateway | Authorised | Redirect |
| Paytm Payments Services | Authorised | Popup |

PhonePe and Paytm were built from their documentation and tested against a copy of their APIs, not yet with a real account. Make a test payment and a refund before you go live.

**UPI QR code** is also built in. It is not a gateway: the customer pays your UPI ID directly, and you approve each payment after you see the money. See [UPI QR code](../README.md#upi-qr-code).

## Suggested next

These are the best-known general-purpose gateways. The checkout column is a starting point from general knowledge, not a tested integration. Confirm it in the gateway's own documentation before building.

| Gateway | RBI status | Checkout to expect |
| --- | --- | --- |
| PayU | Authorised | Redirect by form post |
| CCAvenue (AvenuesAI) | Authorised | Redirect, encrypted request |
| Easebuzz | Authorised | Popup or redirect |
| Zoho Payments | Authorised | Popup |
| Pine Labs Online | Authorised | Redirect |
| BillDesk | Authorised | Popup, signed and encrypted messages. Mostly larger businesses |
| Juspay | Authorised | Routes payments across several gateways. Mostly larger businesses |

## Other authorised aggregators

Any of these with a public order, payment status, refund and webhook API could be added:

- 1Pay
- Adyen
- Airpay
- Amazon Pay
- AuroPay (Aurionpro)
- BharatPe (Resilient Innovations)
- CAMSPay
- CRED
- Decentro
- Digio
- EnKash
- Fiserv
- Getepay
- Google
- Groww Pay
- Hitachi
- Innoviti
- ISGPay
- Jio
- Lyra
- Mswipe
- NTT Data Payment Services
- Omniware
- Open
- Pay10
- PayGlocal
- PayPhi (Phi Commerce)
- Paysharp
- SabPaisa
- SBI Payment Services
- Tata Pay
- Unlimit
- Worldline ePayments
- Zaakpay

## Check before using

**Instamojo** is popular with small sellers, but RBI's list shows its application as returned on 27 September 2023, and it is not on the authorised list.

## What a gateway needs

A gateway fits if its API can:

1. Create an order for a fixed amount
2. Report whether that order was paid
3. Refund a payment, without refunding twice on a retry
4. Send webhooks with a signature the store can check

Popups and redirects both work. A gateway that returns the customer with a form post, instead of a normal link, also needs a small return route.

See [Adding a gateway](../README.md#adding-a-gateway).
