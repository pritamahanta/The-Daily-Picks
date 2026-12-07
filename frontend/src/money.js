function currencyFormatter(currency) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency })
}

function decimalAmount(amount, digits) {
  if (digits === 0) return String(amount)

  const minorUnits = String(amount).padStart(digits + 1, '0')
  return `${minorUnits.slice(0, -digits)}.${minorUnits.slice(-digits)}`
}

export function editableAmount(amount, currency) {
  const digits = currencyFormatter(currency).resolvedOptions().maximumFractionDigits
  return decimalAmount(amount, digits)
}

export function formatTotal(amount, currency) {
  const formatter = currencyFormatter(currency)
  const digits = formatter.resolvedOptions().maximumFractionDigits
  return formatter.format(decimalAmount(amount, digits))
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
