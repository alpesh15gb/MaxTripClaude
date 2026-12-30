// The other tests cover every product, including the ones the site doesn't sell at the moment.
// tests/offer.test.ts checks what the site does with the real switches.
import { OFFER } from "@/lib/site/offer";
Object.assign(OFFER, { visa: true, insurance: true, international: true });
