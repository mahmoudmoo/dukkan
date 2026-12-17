import { z } from 'zod';

import { ShippingDetailsSchema, TestCardSchema, type CheckoutInput } from './orders';

/** Card expiry as printed on a card: `MM/YY` (spaces around the slash allowed). */
const EXPIRY = /^(0[1-9]|1[0-2])\s*\/\s*(\d{2})$/;

/**
 * The storefront's checkout form, as typed: every field is text. Shipping fields and the card
 * number and code reuse the `POST /checkout` schemas, so the page refuses exactly what the API
 * would; `toCheckoutInput` turns the parsed values into the request body.
 */
export const CheckoutFormSchema = z.object({
  fullName: ShippingDetailsSchema.shape.fullName,
  phone: ShippingDetailsSchema.shape.phone,
  city: ShippingDetailsSchema.shape.city,
  addressLine: ShippingDetailsSchema.shape.addressLine,
  cardNumber: TestCardSchema.shape.cardNumber,
  expiry: z.string().trim().regex(EXPIRY),
  cvc: TestCardSchema.shape.cvc,
});

export type CheckoutFormValues = z.input<typeof CheckoutFormSchema>;
export type CheckoutFormOutput = z.output<typeof CheckoutFormSchema>;
export type CheckoutField = keyof CheckoutFormValues;

/** The `POST /checkout` body for parsed form values; `MM/YY` becomes the month and 20YY. */
export function toCheckoutInput(values: CheckoutFormOutput): CheckoutInput {
  const [, month = '', year = ''] = EXPIRY.exec(values.expiry) ?? [];
  return {
    shipping: {
      fullName: values.fullName,
      phone: values.phone,
      city: values.city,
      addressLine: values.addressLine,
    },
    payment: {
      cardNumber: values.cardNumber,
      expMonth: Number(month),
      expYear: 2000 + Number(year),
      cvc: values.cvc,
    },
  };
}
