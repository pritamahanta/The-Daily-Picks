export function formatTotal(amount, currency) {
  const formatter = new Intl.NumberFormat('en-IN', { style: 'currency', currency })
  const digits = formatter.resolvedOptions().maximumFractionDigits
  if (digits === 0) return formatter.format(amount)

  const minorUnits = String(amount).padStart(digits + 1, '0')
  const decimal = `${minorUnits.slice(0, -digits)}.${minorUnits.slice(-digits)}`
  return formatter.format(decimal)
}
