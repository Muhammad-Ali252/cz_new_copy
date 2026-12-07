export interface PaymentType {
  ApiName: string;
  bg_image: string;
  name: string;
}
export const paymentTypes: Record<string, PaymentType> = {
  // Stripe: {
  //   ApiName: 'Stripe',
  //   bg_image: '/stripe.webp',
  //   name: 'Stripe',
  // },
  // CashApp: {
  //   ApiName: 'Stripe',
  //   bg_image: '/remote/cmax-2.pages.dev/assets/payments/cashapp.webp',
  //   name: 'CashApp',
  // },
  Square: {
    ApiName: 'stripe,card',
    bg_image: '/remote/cmax-2.pages.dev/assets/payments/master.webp',
    name: 'Card',
  },
  CashApp1: {
    ApiName: 'square,cashapp',
    bg_image: '/remote/cmax-2.pages.dev/assets/payments/cashapp.webp',
    name: 'CashApp1',
  },
  // Square: {
  //   ApiName: 'square,card',
  //   bg_image: '/remote/cmax-2.pages.dev/assets/payments/master.webp',
  //   name: 'Card',
  // },
  Chime: {
    ApiName: 'Chime',
    bg_image: '/remote/cmax-2.pages.dev/assets/payments/chime.webp',
    name: 'Chime',
  },
  Zelle: {
    ApiName: 'Zelle',
    bg_image: '/remote/cmax-2.pages.dev/assets/payments/zelle.webp',
    name: 'Zelle',
  },
  Paypal: {
    ApiName: 'Paypal',
    bg_image: 'https://cmax-2.pages.dev/assets/payments/paypal.svg',
    name: 'Paypal',
  },
  Venmo: {
    ApiName: 'Venmo',
    bg_image: '/venmo-logo.webp',
    name: 'Venmo',
  },

  GooglePay: {
    ApiName: 'GooglePay',
    bg_image: 'https://cmax-2.pages.dev/assets/payments/google-pay.webp',
    name: 'GooglePay',
  },
  ApplePay: {
    ApiName: 'ApplePay',
    bg_image: '/apple-logo.webp',
    name: 'ApplePay',
  },
  CashApp2: {
    ApiName: 'TapTap,CashApp',
    bg_image: '/remote/cmax-2.pages.dev/assets/payments/cashapp.webp',
    name: 'CashApp2',
  },
  TapTapCard: {
    ApiName: 'CashTap',
    bg_image: '/remote/cmax-2.pages.dev/assets/payments/taptap-card.webp',
    name: 'Card2',
  },
  TapTapUpCard: {
    ApiName: 'taptapup,card',
    bg_image: '/remote/cmax-2.pages.dev/assets/payments/master.webp',
    name: 'TapTapUpCard',
  },
  LightningCashApp: {
    ApiName: 'lightining cashtap,cashapp',
    bg_image: '/remote/cmax-2.pages.dev/assets/payments/cashapp.webp',
    name: 'LightningCashApp',
  },
};
