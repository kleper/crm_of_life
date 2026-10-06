export class Decimal {
  private val: number;
  constructor(v: number | string | Decimal) {
    this.val = typeof v === 'object' && 'toNumber' in v ? (v as any).toNumber() : Number(v) || 0;
  }
  add(other: number | string | Decimal): Decimal {
    const o = typeof other === 'object' && 'toNumber' in other ? (other as any).toNumber() : Number(other) || 0;
    return new Decimal(this.val + o);
  }
  sub(other: number | string | Decimal): Decimal {
    const o = typeof other === 'object' && 'toNumber' in other ? (other as any).toNumber() : Number(other) || 0;
    return new Decimal(this.val - o);
  }
  toNumber(): number {
    return this.val;
  }
  toString(): string {
    return this.val.toFixed(2);
  }
  toFixed(digits = 2): string {
    return this.val.toFixed(digits);
  }
}
