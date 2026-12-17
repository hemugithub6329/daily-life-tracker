const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
})

export const parseINRToPaise = (value) => {
  const match = /^(\d+)(?:\.(\d{0,2}))?$/.exec(String(value).trim())
  if (!match) return null

  const rupees = Number(match[1])
  const paise = Number((match[2] || '').padEnd(2, '0') || 0)
  const total = rupees * 100 + paise
  return Number.isSafeInteger(total) ? total : null
}

export const formatINR = (paise) => inrFormatter.format(paise / 100)

export const formatPaiseForInput = (paise) => {
  const rupees = Math.floor(paise / 100)
  const remainder = String(paise % 100).padStart(2, '0')
  return `${rupees}.${remainder}`
}

export const getLocalDate = (date = new Date()) => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export const getLocalMonth = (date = new Date()) => getLocalDate(date).slice(0, 7)

export const formatLedgerMonth = (month) => {
  const [year, monthNumber] = month.split('-').map(Number)
  return new Date(year, monthNumber - 1, 1).toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric'
  })
}
