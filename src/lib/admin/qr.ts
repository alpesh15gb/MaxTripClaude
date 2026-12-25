import "server-only";
import { toSVG } from "bwip-js/node";

/** A QR code as an image address. Drawn here, so the setup key never goes to another service. */
export const qrImage = (text: string) => `data:image/svg+xml;base64,${Buffer.from(toSVG({ bcid: "qrcode", text, scale: 3 })).toString("base64")}`;
