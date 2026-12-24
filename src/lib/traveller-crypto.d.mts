type Env = Record<string, string | undefined>;
export const SECRET_FIELDS: readonly ["passportNo", "passportExpiry", "dob"];
export function keyring(env?: Env): { id: string; key: Buffer }[];
export function currentMark(): string;
export function isSealed(v: unknown): boolean;
export function seal<T>(field: string, plain: T): T;
export function open<T>(field: string, stored: T): T;
export function sealTravellers<T>(json: T): T;
export function openTravellers<T>(json: T): T;
