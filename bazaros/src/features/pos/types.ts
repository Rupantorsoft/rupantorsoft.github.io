import type { Lang } from "@/i18n/config";
import type { Milli, Poisha } from "@/lib/money";

export type PaymentMethod = "cash" | "bkash" | "nagad" | "bank" | "due";
export const PAYMENT_METHODS: readonly PaymentMethod[] = ["cash", "bkash", "nagad", "bank", "due"];

/** One sellable variant, as cached on the device. Money and quantities are integers (poisha / milli). */
export interface CatalogItem {
  id: string; // product_variants.id
  businessId: string;
  productId: string;
  name: string;
  nameBn: string | null;
  variantName: string; // "Default" for single-variant products
  variantNameBn: string | null;
  sku: string;
  barcode: string | null;
  unit: string;
  trackStock: boolean;
  salePrice: Poisha;
  /** Stock on hand at the branch when the catalog was last downloaded (null = not tracked). */
  onHand: Milli | null;
  categoryId: string | null;
  /** The product's photo (path in the photo bucket). Missing in catalogs downloaded before photos existed. */
  photo?: string | null;
  /** Lower-case text for search: names, sku, barcode. */
  search: string;
}

export interface Customer {
  id: string;
  businessId: string;
  name: string;
  nameBn: string | null;
  phone: string | null;
  /** Removed on the contacts page: not offered for new bills, but still the owner of this phone number. */
  removed?: boolean;
  search: string;
}

export interface CartLine {
  variantId: string;
  name: string;
  nameBn: string | null;
  unit: string;
  qty: Milli;
  unitPrice: Poisha;
  listPrice: Poisha;
  discount: Poisha;
}

export interface Payment {
  method: PaymentMethod;
  amount: Poisha;
  reference?: string;
}

/** Home delivery collected by a courier (cash on delivery). */
export interface CodInfo {
  zone: "inside_dhaka" | "outside_dhaka";
  /** Entered by the seller for each order; 0 = free delivery, null = not entered yet. */
  charge: Poisha | null;
  courier: string;
  recipientName: string;
  recipientPhone: string;
  recipientAddress: string;
}

export interface Cart {
  /** Generated when the bill is started and kept with it: retries and double clicks reuse it. */
  clientSaleId: string;
  lines: CartLine[];
  customerId: string | null;
  billDiscount: Poisha;
  /** Set when the order goes out by courier; the delivery charge is added to the bill. */
  cod?: CodInfo | null;
}

export interface PosAccount {
  id: string;
  type: "cash_drawer" | "bkash" | "nagad" | "bank";
  name: string;
  nameBn: string | null;
  isDefault: boolean;
}

/** Everything the POS needs from the server, loaded once by the page. */
export interface PosContext {
  businessId: string;
  userId: string;
  cashierName: string;
  branch: { id: string; code: string };
  business: {
    name: string;
    nameBn: string | null;
    address: string | null;
    phone: string | null;
    receiptFooter: string | null;
    receiptLang: Lang;
    timezone: string;
  };
  accounts: PosAccount[];
}
