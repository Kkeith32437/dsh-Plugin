/** 订单满 100 元免运费，其余订单收 10 元。 */
export class Shipping {
  static fee(amount) {
    return amount >= 100 ? 0 : 10
  }
}
