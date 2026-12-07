function currencyFormatter(currency) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency })
}

export function formatTotal(amount, currency) {
  const formatter = currencyFormatter(currency)
  const digits = formatter.resolvedOptions().maximumFractionDigits
  if (digits === 0) return formatter.format(amount)

  const minorUnits = String(amount).padStart(digits + 1, '0')
  const decimal = `${minorUnits.slice(0, -digits)}.${minorUnits.slice(-digits)}`
  return formatter.format(decimal)
}

export function toMinorUnits(value, currency) {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(value.trim())
  if (!match) return null

  const digits = currencyFormatter(currency).resolvedOptions().maximumFractionDigits
  const fraction = match[2] ?? ''
  if (fraction.length > digits) return null

  const units = Number(match[1] + fraction.padEnd(digits, '0'))
  return Number.isSafeInteger(units) ? units : null
}
