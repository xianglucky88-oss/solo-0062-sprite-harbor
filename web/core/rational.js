// 精确有理数（BigInt 分子/分母），分母恒为正且已约分。
// 用于碰撞查询中的时间端点与排序，避免浮点误差。

const abs = value => (value < 0n ? -value : value);

export function gcd(a, b) {
  a = abs(a); b = abs(b);
  while (b) [a, b] = [b, a % b];
  return a || 1n;
}

export function ratio(numerator, denominator) {
  let n = BigInt(numerator), d = BigInt(denominator);
  if (d === 0n) throw new Error('碰撞数据不能除以零。');
  if (d < 0n) { n = -n; d = -d; }
  const g = gcd(n, d);
  return [n / g, d / g];
}

export function compare([an, ad], [bn, bd]) {
  const left = an * bd, right = bn * ad;
  return left < right ? -1 : left > right ? 1 : 0;
}
