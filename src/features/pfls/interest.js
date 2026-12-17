function nonnegativeDecimal(value) {
  const text = String(value).trim()
  if (text.length > 32 || !/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)) return null
  const [whole, fraction = ''] = text.split('.')
  return { numerator: BigInt(whole + fraction), denominator: 10n ** BigInt(fraction.length) }
}

const monthsPerUnit = { month: 1n, year: 12n }

export function simpleInterest({ principalPaise, rate, ratePeriod, duration, durationUnit }) {
  const percentage = nonnegativeDecimal(rate)
  const term = nonnegativeDecimal(duration)
  if (!Number.isSafeInteger(principalPaise) || principalPaise <= 0 || !percentage || !term || !term.numerator ||
      !Object.hasOwn(monthsPerUnit, ratePeriod) || !Object.hasOwn(monthsPerUnit, durationUnit)) return null

  const principal = BigInt(principalPaise)
  const numerator = principal * percentage.numerator * term.numerator * monthsPerUnit[durationUnit]
  const denominator = 100n * percentage.denominator * term.denominator * monthsPerUnit[ratePeriod]
  // Round once, to the nearest paise, after converting the term to the rate period.
  const interest = (numerator + denominator / 2n) / denominator
  const total = principal + interest
  if (total > BigInt(Number.MAX_SAFE_INTEGER)) return null
  return { interestPaise: Number(interest), totalPaise: Number(total) }
}
