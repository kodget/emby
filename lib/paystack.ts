// Credit purchases and Premium both return through the same callback URL.
export const creditReceiptKey = "emby.creditReceipt";

export function checkoutUrl(value: string) {
  const url = new URL(value);
  if (
    url.origin !== "https://checkout.paystack.com" ||
    url.username ||
    url.password
  ) {
    throw new Error("Unexpected checkout");
  }
  return url.href;
}
