export function usesHuntsmanTklControl(productId: number): boolean {
  return productId === 0x026b || productId === 0x02a7;
}
