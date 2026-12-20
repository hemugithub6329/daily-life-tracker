import storage from '../../utils/fileStorage.js'
import { newDataKey, openRecord, sealRecord, unwrapDataKey, verifyPassword, wrapDataKey } from '../../utils/passwordUtils.js'
import { validPaymentNotes } from './paymentNotes.js'
import { validMoneyNotes } from './moneyNotes.js'

const STORAGE_KEY = 'pfls'
const passwordPurpose = 'money password'
const recordsPurpose = 'money records'
let session = null

export function lockPFLS() { session = null }

async function writeMoney(change) {
  if (await storage.updateData(async appData => { appData[STORAGE_KEY] = await change(appData[STORAGE_KEY]) }) !== true) {
    throw new Error('The device did not confirm that Money records were saved.')
  }
}

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

export const createEmptyPFLSData = () => ({
  schemaVersion: 1,
  transactions: [],
  openingAmounts: {},
  categories: [
    { id: 'cat-food', name: 'Food & Drinks', direction: 'out', active: true },
    { id: 'cat-transport', name: 'Transportation', direction: 'out', active: true },
    { id: 'cat-education', name: 'Education', direction: 'out', active: true },
    { id: 'cat-shopping', name: 'Shopping', direction: 'out', active: true },
    { id: 'cat-health', name: 'Health', direction: 'out', active: true },
    { id: 'cat-entertainment', name: 'Entertainment', direction: 'out', active: true },
    { id: 'cat-mobile', name: 'Mobile & Internet', direction: 'out', active: true },
    { id: 'cat-travel', name: 'Travel', direction: 'out', active: true },
    { id: 'cat-bills', name: 'Bills & Utilities', direction: 'out', active: true },
    { id: 'cat-personal', name: 'Personal', direction: 'out', active: true },
    { id: 'cat-salary', name: 'Salary', direction: 'in', active: true },
    { id: 'cat-allowance', name: 'Allowance', direction: 'in', active: true },
    { id: 'cat-freelancing', name: 'Freelancing', direction: 'in', active: true },
    { id: 'cat-gifts', name: 'Gifts Received', direction: 'in', active: true },
    { id: 'cat-other-in', name: 'Other Income', direction: 'in', active: true },
    { id: 'cat-others', name: 'Others', direction: 'both', active: true }
  ],
  paymentMethods: [
    { id: 'pay-cash', name: 'Cash', active: true },
    { id: 'pay-upi', name: 'UPI', active: true },
    { id: 'pay-debit', name: 'Debit Card', active: true },
    { id: 'pay-credit', name: 'Credit Card', active: true },
    { id: 'pay-bank', name: 'Bank Transfer', active: true },
    { id: 'pay-others', name: 'Others', active: true }
  ],
  people: [],
  loans: [],
  loanRepayments: [],
  paymentNotes: [],
  moneyNotes: [],
  calculatorHistory: [],
  auditEvents: [],
  preferences: {
    theme: 'light',
    dateFormat: 'DD/MM/YYYY',
    timeZone: 'Asia/Kolkata'
  }
})

function normalize(stored) {
  if (stored === undefined) return createEmptyPFLSData()
  if (!isRecord(stored) || stored.schemaVersion !== 1 ||
      !Array.isArray(stored.transactions) || !isRecord(stored.openingAmounts)) {
    throw new Error('PFLS data is not in a supported format. Export a backup before making further changes.')
  }
  if (stored.paymentNotes !== undefined && !validPaymentNotes(stored.paymentNotes)) {
    throw new Error('Money contains payment notes that could not be read.')
  }
  if (stored.moneyNotes !== undefined && !validMoneyNotes(stored.moneyNotes)) {
    throw new Error('Money contains notebook entries that could not be read.')
  }

  const transactions = stored.transactions.map(transaction => {
    if (!isRecord(transaction) || !['in', 'out', 'internal'].includes(transaction.direction)) {
      throw new Error('PFLS contains a transaction that cannot be read. Export a backup before making further changes.')
    }

    return {
      ...transaction,
      type: transaction.type || (transaction.direction === 'in' ? 'income' : 'expense'),
      category: typeof transaction.category === 'string' && transaction.category.trim()
        ? transaction.category
        : 'Others',
      paymentMethod: typeof transaction.paymentMethod === 'string' ? transaction.paymentMethod : '',
      description: typeof transaction.description === 'string' ? transaction.description : '',
      notes: typeof transaction.notes === 'string' ? transaction.notes : ''
    }
  })

  const defaults = createEmptyPFLSData()
  return {
    ...defaults,
    ...stored,
    transactions,
    categories: Array.isArray(stored.categories) ? stored.categories : defaults.categories,
    paymentMethods: Array.isArray(stored.paymentMethods) ? stored.paymentMethods : defaults.paymentMethods,
    people: Array.isArray(stored.people) ? stored.people : [],
    loans: Array.isArray(stored.loans) ? stored.loans : [],
    loanRepayments: Array.isArray(stored.loanRepayments) ? stored.loanRepayments : [],
    calculatorHistory: Array.isArray(stored.calculatorHistory) ? stored.calculatorHistory : [],
    auditEvents: Array.isArray(stored.auditEvents) ? stored.auditEvents : [],
    hiddenHistoryBackfill: Array.isArray(stored.hiddenHistoryBackfill)
      ? stored.hiddenHistoryBackfill.filter(key => typeof key === 'string') : [],
    historyBackfillDisabled: stored.historyBackfillDisabled === true,
    preferences: { ...defaults.preferences, ...(isRecord(stored.preferences) ? stored.preferences : {}) }
  }
}

export async function loadPFLSData() {
  const appData = await storage.getAll()
  const stored = appData[STORAGE_KEY]
  if (stored?.encrypted || stored?.preferences?.moneyPasswordHash) {
    return { ...createEmptyPFLSData(), locked: true }
  }
  return normalize(stored)
}

export async function unlockPFLS(password) {
  const appData = await storage.getAll()
  const stored = appData[STORAGE_KEY]
  if (stored?.encrypted) {
    const key = await unwrapDataKey(password, passwordPurpose, stored.password)
    if (!key) throw new Error('Incorrect Money password.')
    const data = normalize(await openRecord(key, recordsPurpose, stored.encrypted))
    session = { key, password: stored.password }
    return { ...data, protected: true }
  }
  if (!await verifyPassword(password, stored?.preferences?.moneyPasswordHash)) {
    throw new Error('Incorrect Money password.')
  }
  return protectPFLS(normalize(stored), password)
}

function unlockedRecords(data) {
  const { protected: protectedFlag, locked, preferences = {}, ...records } = data
  const { moneyPasswordHash, ...rest } = preferences
  return { ...records, preferences: rest }
}

export async function protectPFLS(data, password) {
  const key = newDataKey()
  const records = unlockedRecords(data)
  const [wrapper, encrypted] = await Promise.all([
    wrapDataKey(password, passwordPurpose, key),
    sealRecord(key, recordsPurpose, records)
  ])
  await writeMoney(stored => {
    if (stored?.encrypted) throw new Error('Money records are already encrypted.')
    return { schemaVersion: 1, password: wrapper, encrypted }
  })
  session = { key, password: wrapper }
  return { ...records, protected: true }
}

export async function unprotectPFLS(data, password) {
  const records = unlockedRecords(data)
  await writeMoney(async stored => {
    if (!await unwrapDataKey(password, passwordPurpose, stored?.password)) throw new Error('Incorrect Money password.')
    return records
  })
  lockPFLS()
  return records
}

export async function storedPFLS() {
  return (await storage.getAll())[STORAGE_KEY]
}

export const savePFLSData = async (pFLSData) => {
  if (!isRecord(pFLSData) || pFLSData.schemaVersion !== 1 ||
      !Array.isArray(pFLSData.transactions) || !isRecord(pFLSData.openingAmounts) ||
      (pFLSData.paymentNotes !== undefined && !validPaymentNotes(pFLSData.paymentNotes)) ||
      (pFLSData.moneyNotes !== undefined && !validMoneyNotes(pFLSData.moneyNotes))) {
    throw new Error('PFLS data could not be saved because its format is invalid.')
  }

  await writeMoney(async stored => {
    if (!stored?.encrypted) return pFLSData
    const activeSession = session
    if (!activeSession || activeSession.password.data !== stored.password?.data) throw new Error('Unlock Money before saving changes.')
    const encrypted = await sealRecord(activeSession.key, recordsPurpose, unlockedRecords(pFLSData))
    return { schemaVersion: 1, password: activeSession.password, encrypted }
  })
}
