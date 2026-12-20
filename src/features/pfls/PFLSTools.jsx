import { useMemo, useState } from 'react'
import { formatINR, formatLedgerMonth, formatPaiseForInput, getLocalDate, getLocalMonth, parseINRToPaise } from './money.js'
import { createEmptyPFLSData, protectPFLS, savePFLSData, storedPFLS, unprotectPFLS } from './storage.js'
import { transactionMonth } from './ledger.js'
import { directionLabel, recordMoneyChange, transactionDetails } from './moneyHistory.js'
import { deleteProfile, profilesWithLoans } from './people.js'
import { clearPeopleAndLoans, deleteLoans } from './moneyDeletion.js'
import MoneyHistory from './MoneyHistory.jsx'
import InterestCalculator from './InterestCalculator.jsx'
import PaymentNotes from './PaymentNotes.jsx'
import storage, { recoveryBackup } from '../../utils/fileStorage.js'
import { makeBackup, readBackup } from '../../utils/backupFormat.mjs'

const makeId = (prefix) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

export default function PFLSTools({ view, data, onSave, onConfirm, runExclusive, busy, month, onOpenAddTransaction }) {
  if (view === 'people') return <PeopleLedger data={data} onSave={onSave} onConfirm={onConfirm} busy={busy} month={month} />
  if (view === 'payment-notes') return <PaymentNotes data={data} onSave={onSave} busy={busy} />
  if (view === 'interest') return <InterestCalculator />
  if (view === 'history') return <MoneyHistory data={data} onConfirm={onConfirm} busy={busy} />
  if (view === 'calendar') return <FinancialCalendar data={data} month={month} onOpenAddTransaction={onOpenAddTransaction} />
  if (view === 'search') return <TransactionSearch data={data} onSave={onSave} busy={busy} />
  return <MoneySettings data={data} onSave={onSave} onConfirm={onConfirm} runExclusive={runExclusive} busy={busy} />
}

export function PFLSViewNav({ activeView, setActiveView, disabled }) {
  const [showMore, setShowMore] = useState(false)
  const isMoreView = ['search', 'calendar', 'settings'].includes(activeView)
  const primaryItems = [
    ['ledger', 'Transactions'],
    ['people', 'Borrow & lend'],
    ['history', 'History'],
    ['payment-notes', 'Payment notes'],
    ['interest', 'Interest calculator']
  ]
  const moreItems = [
    ['search', 'Search transactions'],
    ['calendar', 'Calendar'],
    ['settings', 'Money settings']
  ]

  return (
    <nav aria-label="Money navigation" className="border-b border-slate-200 bg-white px-3 py-2 sm:px-6">
      <div className="mx-auto grid max-w-5xl grid-cols-3 items-stretch gap-1 sm:flex sm:flex-wrap sm:items-center">
        {primaryItems.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-current={activeView === id ? 'page' : undefined}
            disabled={disabled}
            onClick={() => { setActiveView(id); setShowMore(false) }}
            className={`min-h-11 rounded-lg px-2 py-2 text-xs font-semibold transition sm:text-sm ${activeView === id ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
          >
            {label}
          </button>
        ))}
        <div className="relative">
          <button
            type="button"
            disabled={disabled}
            aria-expanded={showMore}
            aria-controls="pfls-more-tools"
            onClick={() => setShowMore(value => !value)}
            className={`min-h-11 w-full rounded-lg px-2.5 py-2 text-xs font-semibold transition sm:text-sm ${isMoreView ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
          >
            More
          </button>
        </div>
        <div id="pfls-more-tools" className={`col-span-3 w-full flex-wrap items-center gap-1 ${showMore ? 'flex' : 'hidden'}`}>
          {moreItems.map(([id, label]) => (
            <button
              key={id}
              type="button"
              disabled={disabled}
              aria-current={activeView === id ? 'page' : undefined}
              onClick={() => { setActiveView(id); setShowMore(false) }}
              className={`min-h-11 rounded-lg px-2.5 py-2 text-sm font-medium transition ${activeView === id ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600 hover:bg-slate-100'}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
    </nav>
  )
}

function FinancialCalendar({ data, month, onOpenAddTransaction }) {
  const [selectedDate, setSelectedDate] = useState(`${month}-01`)
  const [year, monthNumber] = month.split('-').map(Number)
  const firstDay = new Date(year, monthNumber - 1, 1).getDay()
  const lastDay = new Date(year, monthNumber, 0).getDate()
  const days = [
    ...Array.from({ length: firstDay }, () => null),
    ...Array.from({ length: lastDay }, (_, index) => index + 1)
  ]
  const totalsByDate = {}
  data.transactions.filter(transaction => !transaction.deletedAt && transactionMonth(transaction) === month && transaction.direction !== 'internal').forEach(transaction => {
    if (!totalsByDate[transaction.date]) totalsByDate[transaction.date] = { in: 0, out: 0 }
    totalsByDate[transaction.date][transaction.direction] += transaction.amountPaise
  })
  const selected = totalsByDate[selectedDate] || { in: 0, out: 0 }
  const selectedTransactions = data.transactions
    .filter(transaction => !transaction.deletedAt && transaction.date === selectedDate)
    .sort((first, second) => second.time.localeCompare(first.time))

  return (
    <section className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(280px,.6fr)]">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-lg font-bold text-slate-900">{formatLedgerMonth(month)}</h2>
        <div className="mt-4 grid grid-cols-7 gap-1 text-center text-xs font-semibold text-slate-400">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(label => <div key={label} className="py-2">{label}</div>)}
          {days.map((day, index) => {
            if (!day) return <div key={`empty-${index}`} />
            const date = `${month}-${String(day).padStart(2, '0')}`
            const totals = totalsByDate[date]
            return (
              <button
                key={date}
                type="button"
                onClick={() => setSelectedDate(date)}
                className={`min-h-20 rounded-lg border p-1 text-left transition sm:min-h-24 ${selectedDate === date ? 'border-indigo-500 bg-indigo-50 ring-2 ring-indigo-100' : 'border-slate-100 hover:bg-slate-50'}`}
              >
                <span className="block text-xs font-bold text-slate-700">{day}</span>
                {totals && (
                  <span className="mt-1 block space-y-0.5 text-[9px] leading-tight sm:text-[10px]">
                    {totals.in > 0 && <span className="block text-emerald-700">+{formatINR(totals.in)}</span>}
                    {totals.out > 0 && <span className="block text-rose-700">-{formatINR(totals.out)}</span>}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </div>
      <aside className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Selected day</p>
            <h3 className="mt-1 font-bold text-slate-900">{selectedDate}</h3>
          </div>
          <button type="button" onClick={() => onOpenAddTransaction(selectedDate)} className="rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white">
            Add
          </button>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <SummaryTile label="In" value={formatINR(selected.in)} tone="emerald" />
          <SummaryTile label="Out" value={formatINR(selected.out)} tone="rose" />
        </div>
        <div className="mt-4 space-y-2">
          {selectedTransactions.length === 0
            ? <p className="py-6 text-center text-sm text-slate-400">No transactions on this date.</p>
            : selectedTransactions.map(transaction => (
              <div key={transaction.id} className="rounded-lg border border-slate-100 p-3">
                <div className="flex justify-between gap-3">
                  <span className="min-w-0 truncate text-sm font-semibold text-slate-800">{transaction.description || transaction.category}</span>
                  <span className={`text-sm font-bold ${transaction.direction === 'in' ? 'text-emerald-700' : transaction.direction === 'out' ? 'text-rose-700' : 'text-slate-700'}`}>
                    {transaction.direction === 'in' ? '+' : transaction.direction === 'out' ? '−' : ''}{formatINR(transaction.amountPaise)}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-400">{transaction.time} · {directionLabel(transaction.direction)} · {transaction.category}</p>
              </div>
            ))}
        </div>
      </aside>
    </section>
  )
}

function SummaryTile({ label, value, tone }) {
  return (
    <div className={`rounded-xl border p-3 ${tone === 'emerald' ? 'border-emerald-100 bg-emerald-50 text-emerald-800' : 'border-rose-100 bg-rose-50 text-rose-800'}`}>
      <p className="text-xs font-semibold text-slate-500">{label}</p>
      <p className="mt-1 text-sm font-bold">{value}</p>
    </div>
  )
}

function TransactionSearch({ data, onSave, busy }) {
  const [query, setQuery] = useState('')
  const [direction, setDirection] = useState('all')
  const [category, setCategory] = useState('all')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [sort, setSort] = useState('newest')
  const [selected, setSelected] = useState([])
  const [bulkCategory, setBulkCategory] = useState('')
  const [error, setError] = useState('')

  const categories = useMemo(() => [...new Set(data.transactions.map(transaction => transaction.category).filter(Boolean))].sort(), [data.transactions])
  const results = useMemo(() => data.transactions
    .filter(transaction => !transaction.deletedAt)
    .filter(transaction => {
      const haystack = `${transaction.description} ${transaction.category} ${transaction.paymentMethod} ${transaction.personName || ''} ${transaction.notes || ''} ${formatINR(transaction.amountPaise)}`.toLowerCase()
      if (query.trim() && !haystack.includes(query.trim().toLowerCase())) return false
      if (direction !== 'all' && transaction.direction !== direction) return false
      if (category !== 'all' && transaction.category !== category) return false
      if (startDate && transaction.date < startDate) return false
      if (endDate && transaction.date > endDate) return false
      return true
    })
    .sort((first, second) => {
      if (sort === 'amount-high') return second.amountPaise - first.amountPaise
      if (sort === 'amount-low') return first.amountPaise - second.amountPaise
      if (sort === 'oldest') return `${first.date}${first.time}`.localeCompare(`${second.date}${second.time}`)
      return `${second.date}${second.time}`.localeCompare(`${first.date}${first.time}`)
    }), [data.transactions, query, direction, category, startDate, endDate, sort])

  const net = results.reduce((sum, transaction) => sum + (transaction.direction === 'in' ? transaction.amountPaise : transaction.direction === 'out' ? -transaction.amountPaise : 0), 0)

  const toggleSelected = (id) => setSelected(previous =>
    previous.includes(id) ? previous.filter(item => item !== id) : [...previous, id]
  )

  const applyBulkCategory = async () => {
    if (!bulkCategory.trim() || selected.length === 0) return
    const selectedSet = new Set(selected)
    const nextData = {
      ...data,
      transactions: data.transactions.map(transaction =>
        selectedSet.has(transaction.id) ? { ...transaction, category: bulkCategory.trim(), updatedAt: new Date().toISOString() } : transaction
      ),
      auditEvents: [
        ...(data.auditEvents || []),
        { id: makeId('audit'), action: 'bulk-recategorize', transactionIds: [...selected], value: bulkCategory.trim(), createdAt: new Date().toISOString() }
      ]
    }
    try {
      await onSave(nextData)
      setSelected([])
      setError('')
    } catch (saveError) {
      setError(saveError.message || 'Could not update categories.')
    }
  }

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <label className="block text-sm font-semibold text-slate-700">
          Search transactions
          <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Description, person, category, payment, or amount" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5" />
        </label>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <FilterSelect label="Direction" value={direction} onChange={setDirection} options={[['all', 'All'], ['in', 'Money in'], ['out', 'Money out'], ...(data.transactions.some(item => item.direction === 'internal') ? [['internal', 'Transfer']] : [])]} />
          <FilterSelect label="Category" value={category} onChange={setCategory} options={[['all', 'All categories'], ...categories.map(item => [item, item])]} />
          <label className="text-xs font-semibold text-slate-500">From<input type="date" value={startDate} onChange={event => setStartDate(event.target.value)} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></label>
          <label className="text-xs font-semibold text-slate-500">To<input type="date" value={endDate} onChange={event => setEndDate(event.target.value)} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></label>
          <FilterSelect label="Sort" value={sort} onChange={setSort} options={[['newest', 'Newest first'], ['oldest', 'Oldest first'], ['amount-high', 'Amount high'], ['amount-low', 'Amount low']]} />
        </div>
      </section>
      {error && <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {selected.length > 0 && (
        <section className="flex flex-wrap items-end gap-2 rounded-xl border border-indigo-100 bg-indigo-50 p-3">
          <p className="mr-auto text-sm font-semibold text-indigo-900">{selected.length} selected</p>
          <input value={bulkCategory} onChange={event => setBulkCategory(event.target.value)} placeholder="New category" className="rounded-lg border border-indigo-200 px-3 py-2 text-sm" />
          <button type="button" onClick={applyBulkCategory} disabled={busy} className="rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white">Apply category</button>
          <button type="button" onClick={() => setSelected([])} className="rounded-lg bg-white px-3 py-2 text-sm font-semibold text-slate-600">Clear</button>
        </section>
      )}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b px-4 py-3 text-sm">
          <strong>{results.length} result{results.length === 1 ? '' : 's'}</strong>
          <span className="font-semibold text-slate-700">Net change {formatINR(net)}</span>
        </div>
        {results.length === 0
          ? <p className="py-10 text-center text-sm text-slate-400">No transactions match these filters.</p>
          : results.map(transaction => (
            <label key={transaction.id} className="flex cursor-pointer items-start gap-3 border-b border-slate-100 px-4 py-3 last:border-0">
              <input type="checkbox" checked={selected.includes(transaction.id)} onChange={() => toggleSelected(transaction.id)} className="mt-1" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-slate-900">{transaction.description || transaction.category}</p>
                <p className="mt-1 text-xs text-slate-500">{transaction.date} · {transaction.time} · {directionLabel(transaction.direction)} · {transaction.category} · {transaction.paymentMethod || 'No payment method'}</p>
              </div>
              <strong className={`whitespace-nowrap ${transaction.direction === 'in' ? 'text-emerald-700' : transaction.direction === 'out' ? 'text-rose-700' : 'text-slate-700'}`}>
                {transaction.direction === 'in' ? '+' : transaction.direction === 'out' ? '−' : ''}{formatINR(transaction.amountPaise)}
              </strong>
            </label>
          ))}
      </section>
    </div>
  )
}

function FilterSelect({ label, value, onChange, options }) {
  return (
    <label className="text-xs font-semibold text-slate-500">{label}
      <select value={value} onChange={event => onChange(event.target.value)} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm normal-case text-slate-800">
        {options.map(([optionValue, optionLabel]) => <option key={optionValue} value={optionValue}>{optionLabel}</option>)}
      </select>
    </label>
  )
}

function PeopleLedger({ data, onSave, onConfirm, busy, month }) {
  const defaultDate = getLocalMonth() === month ? getLocalDate() : month + '-01'
  const [personName, setPersonName] = useState('')
  const [personContact, setPersonContact] = useState('')
  const [selectedPersonId, setSelectedPersonId] = useState('')
  const [loanDirection, setLoanDirection] = useState('lent')
  const [loanAmount, setLoanAmount] = useState('')
  const [loanDate, setLoanDate] = useState(defaultDate)
  const [loanDueDate, setLoanDueDate] = useState('')
  const [loanNotes, setLoanNotes] = useState('')
  const [repaymentAmount, setRepaymentAmount] = useState('')
  const [repaymentLoanId, setRepaymentLoanId] = useState('')
  const [repaymentDate, setRepaymentDate] = useState(defaultDate)
  const [error, setError] = useState('')
  const [peopleView, setPeopleView] = useState('active')

  const people = data.people || []
  const activePeople = people.filter(person => !person.archivedAt)
  const archivedPeople = people.filter(person => person.archivedAt)
  const profiles = profilesWithLoans(data)
  const removedPeople = profiles.filter(person => person.removed)
  const visiblePeople = { active: activePeople, archived: archivedPeople, removed: removedPeople }[peopleView]
  const loans = data.loans || []
  const selectedPerson = visiblePeople.find(person => person.id === selectedPersonId)
  const personLoans = loans.filter(loan => loan.personId === selectedPersonId)
  const outstandingReceivable = loans.filter(loan => loan.direction === 'lent' && loan.status !== 'settled').reduce((sum, loan) => sum + loan.outstandingPaise, 0)
  const outstandingPayable = loans.filter(loan => loan.direction === 'borrowed' && loan.status !== 'settled').reduce((sum, loan) => sum + loan.outstandingPaise, 0)

  function selectPerson(id) {
    setSelectedPersonId(id)
    setRepaymentLoanId('')
    setRepaymentAmount('')
    setError('')
  }

  function selectPeopleView(view) {
    setPeopleView(view)
    selectPerson('')
  }

  const savePerson = async (event) => {
    event.preventDefault()
    if (busy || !personName.trim()) return
    const person = { id: makeId('person'), name: personName.trim(), contact: personContact.trim(), createdAt: new Date().toISOString() }
    const nextData = { ...data, people: [...people, person], auditEvents: [...(data.auditEvents || []), { id: makeId('audit'), action: 'create-person', personId: person.id, createdAt: new Date().toISOString() }] }
    try {
      await onSave(nextData)
      selectPerson(person.id)
      setPersonName('')
      setPersonContact('')
      setError('')
    } catch (saveError) {
      setError(saveError.message || 'Could not save person.')
    }
  }

  const setPersonArchived = async (person, shouldArchive) => {
    if (busy) return
    const action = shouldArchive ? 'archive' : 'restore'
    if (shouldArchive && !window.confirm(`Archive ${person.name}? You can restore their profile from Archived people.`)) return

    const changedAt = new Date().toISOString()
    const nextData = {
      ...data,
      people: people.map(item => item.id === person.id
        ? { ...item, archivedAt: shouldArchive ? changedAt : null }
        : item),
      auditEvents: [
        ...(data.auditEvents || []),
        { id: makeId('audit'), action: shouldArchive ? 'delete-person' : 'restore-person', personId: person.id, createdAt: changedAt }
      ]
    }

    try {
      await onSave(nextData)
      setPeopleView(shouldArchive ? 'archived' : 'active')
      selectPerson(person.id)
    } catch (saveError) {
      setError(saveError.message || `Could not ${action} person.`)
    }
  }

  function deletePerson(person) {
    onConfirm('Delete ' + person.name + '’s profile permanently?',
      'Erase the person’s name and contact details. Manage their outstanding loans under Loans from deleted profiles.',
      current => deleteProfile(current, person.id), { label: 'Delete permanently', onComplete: () => selectPerson('') })
  }

  const saveLoan = async (event) => {
    event.preventDefault()
    if (busy || !selectedPerson || selectedPerson.archivedAt || selectedPerson.removed) return
    const amountPaise = parseINRToPaise(loanAmount)
    if (!amountPaise || amountPaise <= 0) { setError('Enter a loan amount greater than ₹0.00.'); return }
    if (!loanDate) { setError('Choose a loan date.'); return }
    if (loanDueDate && loanDueDate < loanDate) { setError('Choose a due date on or after the loan date.'); return }
    const loan = {
      id: makeId('loan'),
      personId: selectedPersonId,
      direction: loanDirection,
      principalPaise: amountPaise,
      outstandingPaise: amountPaise,
      date: loanDate,
      dueDate: loanDueDate,
      notes: loanNotes.trim(),
      status: 'unpaid',
      createdAt: new Date().toISOString()
    }
    const transaction = {
      id: makeId('pfls'),
      month: loanDate.slice(0, 7),
      amountPaise,
      direction: loanDirection === 'lent' ? 'out' : 'in',
      type: loanDirection === 'lent' ? 'loan-lent' : 'loan-borrowed',
      date: loanDate,
      time: new Date().toTimeString().slice(0, 5),
      description: loanDirection === 'lent' ? `Money lent to ${selectedPerson.name}` : `Money borrowed from ${selectedPerson.name}`,
      category: 'Others',
      paymentMethod: '',
      personId: selectedPersonId,
      personName: selectedPerson.name,
      relatedLoanId: loan.id,
      notes: loan.notes,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      deletedAt: null
    }
    const nextData = recordMoneyChange({
      ...data,
      loans: [...loans, loan],
      transactions: [transaction, ...data.transactions]
    }, 'create-loan', { ...transactionDetails(transaction), loanId: loan.id, personId: selectedPersonId })
    try {
      await onSave(nextData)
      setLoanAmount('')
      setLoanNotes('')
      setLoanDueDate('')
      setError('')
    } catch (saveError) {
      setError(saveError.message || 'Could not save loan.')
    }
  }

  const saveRepayment = async (event) => {
    event.preventDefault()
    if (busy) return
    const loan = personLoans.find(item => item.id === repaymentLoanId && item.status !== 'settled')
    if (!loan) { setError('Select an unpaid loan.'); return }
    const amountPaise = parseINRToPaise(repaymentAmount)
    if (!amountPaise || amountPaise <= 0) { setError('Enter a repayment amount greater than ₹0.00.'); return }
    if (amountPaise > loan.outstandingPaise) { setError('Repayment cannot exceed the outstanding amount.'); return }
    if (!repaymentDate || repaymentDate < loan.date) { setError('Choose a repayment date on or after the loan date.'); return }
    const person = people.find(item => item.id === loan.personId)
    const outstandingPaise = loan.outstandingPaise - amountPaise
    const repayment = {
      id: makeId('repayment'),
      loanId: loan.id,
      personId: loan.personId,
      amountPaise,
      date: repaymentDate,
      createdAt: new Date().toISOString()
    }
    const transaction = {
      id: makeId('pfls'),
      month: repayment.date.slice(0, 7),
      amountPaise,
      direction: loan.direction === 'lent' ? 'in' : 'out',
      type: loan.direction === 'lent' ? 'loan-repayment-received' : 'loan-repayment-paid',
      date: repayment.date,
      time: new Date().toTimeString().slice(0, 5),
      description: loan.direction === 'lent'
        ? (person ? `Repayment received from ${person.name}` : 'Repayment received')
        : (person ? `Repaid ${person.name}` : 'Repayment made'),
      category: 'Others',
      paymentMethod: '',
      personId: loan.personId,
      personName: person?.name || '',
      relatedLoanId: loan.id,
      notes: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      deletedAt: null
    }
    const nextData = recordMoneyChange({
      ...data,
      loans: loans.map(item => item.id === loan.id
        ? { ...item, outstandingPaise, status: outstandingPaise === 0 ? 'settled' : 'partially-repaid' }
        : item),
      loanRepayments: [...(data.loanRepayments || []), repayment],
      transactions: [transaction, ...data.transactions]
    }, 'record-repayment', { ...transactionDetails(transaction), loanId: loan.id, personId: loan.personId })
    try {
      await onSave(nextData)
      setRepaymentAmount('')
      setRepaymentLoanId('')
      setError('')
    } catch (saveError) {
      setError(saveError.message || 'Could not save repayment.')
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
      <aside className="space-y-4">
        <div className="grid grid-cols-2 gap-2">
          <SummaryTile label="To receive" value={formatINR(outstandingReceivable)} tone="emerald" />
          <SummaryTile label="To pay" value={formatINR(outstandingPayable)} tone="rose" />
        </div>
        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="font-bold text-slate-900">People</h2>
          <div className="mt-2 flex flex-wrap gap-2" aria-label="People lists">
            {[
              ['active', 'Active people'],
              ['archived', 'Archived people (' + archivedPeople.length + ')'],
              ...(removedPeople.length ? [['removed', 'Loans from deleted profiles']] : [])
            ].map(([view, label]) => (
              <button key={view} type="button" disabled={busy} aria-pressed={peopleView === view} onClick={() => selectPeopleView(view)}
                className={'min-h-11 rounded-lg px-3 text-left text-xs font-semibold ' + (peopleView === view ? 'bg-indigo-100 text-indigo-950' : 'bg-slate-100 text-slate-700 hover:bg-slate-200')}>
                {label}
              </button>
            ))}
          </div>
          {peopleView === 'active' && (
            <form onSubmit={savePerson} className="mt-3 space-y-2">
              <input required aria-label="Person name" value={personName} onChange={event => setPersonName(event.target.value)} placeholder="Person name" className="min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm" />
              <input aria-label="Phone or note" value={personContact} onChange={event => setPersonContact(event.target.value)} placeholder="Phone or note (optional)" className="min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm" />
              <button type="submit" disabled={busy} className="min-h-11 w-full rounded-lg bg-indigo-700 px-3 text-sm font-semibold text-white">Add person</button>
            </form>
          )}
          <div className="mt-3 space-y-1">
            {visiblePeople.map(person => (
              <button key={person.id} type="button" aria-pressed={selectedPersonId === person.id} disabled={busy} onClick={() => selectPerson(person.id)}
                className={'min-h-11 w-full rounded-lg px-3 py-2 text-left text-sm ' + (selectedPersonId === person.id ? 'bg-indigo-50 font-semibold text-indigo-800' : 'text-slate-700 hover:bg-slate-50')}>
                <span className="block truncate">{person.name}</span>
                {person.removed && <span className="text-xs font-normal text-slate-600">First loan {person.firstLoanDate}</span>}
              </button>
            ))}
            {visiblePeople.length === 0 && <p className="py-4 text-center text-xs text-slate-600">{peopleView === 'archived' ? 'No archived people.' : 'No people added.'}</p>}
          </div>
          {Boolean(people.length || loans.length || data.loanRepayments.length || data.transactions.some(item => item.relatedLoanId)) && (
            <button type="button" disabled={busy} className="mt-3 min-h-11 rounded-lg px-3 text-sm font-semibold text-rose-800 hover:bg-rose-50"
              onClick={() => onConfirm('Clear people and loans?',
                'Erase all profiles, loans, repayments, and their linked transactions and History entries.',
                clearPeopleAndLoans, { label: 'Clear people and loans', onComplete: () => selectPeopleView('active') })}>Clear people and loans</button>
          )}
        </section>
      </aside>
      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        {error && <p role="alert" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <h3 className="break-words text-lg font-bold text-slate-900">{selectedPerson ? selectedPerson.name : 'Borrow & lend'}</h3>
        {selectedPerson ? (
          <>
            {selectedPerson.contact && <p className="mt-1 break-words text-sm text-slate-500">{selectedPerson.contact}</p>}
            {selectedPerson.archivedAt ? (
              <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 px-3 py-2">
                <p className="w-full text-sm text-amber-900">Archived profile</p>
                <button type="button" disabled={busy} onClick={() => setPersonArchived(selectedPerson, false)} className="min-h-11 rounded-lg bg-white px-3 py-2 text-sm font-semibold text-indigo-800">Restore person</button>
                <button type="button" disabled={busy} onClick={() => deletePerson(selectedPerson)} className="min-h-11 rounded-lg bg-white px-3 py-2 text-sm font-semibold text-red-800">Delete permanently</button>
              </div>
            ) : !selectedPerson.removed && (
              <>
                <button type="button" disabled={busy} onClick={() => setPersonArchived(selectedPerson, true)}
                  className="mt-2 min-h-11 rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-700">Archive person</button>
                <button type="button" disabled={busy} onClick={() => deletePerson(selectedPerson)}
                  className="ml-2 mt-2 min-h-11 rounded-lg px-3 text-sm font-semibold text-rose-800 hover:bg-rose-50">Delete profile</button>
                <form onSubmit={saveLoan} className="mt-4 grid gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-2">
                  <label className="grid gap-1 text-sm font-semibold">Type
                    <select value={loanDirection} onChange={event => setLoanDirection(event.target.value)} className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm">
                      <option value="lent">Money lent</option>
                      <option value="borrowed">Money borrowed</option>
                    </select>
                  </label>
                  <label className="grid gap-1 text-sm font-semibold">Amount in rupees
                    <input required inputMode="decimal" value={loanAmount} onChange={event => setLoanAmount(event.target.value)} className="min-h-11 min-w-0 rounded-lg border border-slate-300 px-3 text-sm" />
                  </label>
                  <label className="grid gap-1 text-sm font-semibold">Loan date
                    <input required type="date" value={loanDate} onChange={event => setLoanDate(event.target.value)} className="min-h-11 min-w-0 rounded-lg border border-slate-300 px-3 text-sm" />
                  </label>
                  <label className="grid gap-1 text-sm font-semibold">Due date (optional)
                    <input type="date" value={loanDueDate} onChange={event => setLoanDueDate(event.target.value)} className="min-h-11 min-w-0 rounded-lg border border-slate-300 px-3 text-sm" />
                  </label>
                  <label className="grid gap-1 text-sm font-semibold sm:col-span-2">Notes (optional)
                    <input value={loanNotes} onChange={event => setLoanNotes(event.target.value)} className="min-h-11 min-w-0 rounded-lg border border-slate-300 px-3 text-sm" />
                  </label>
                  <button type="submit" disabled={busy} className="min-h-11 rounded-lg bg-indigo-700 px-3 text-sm font-semibold text-white sm:justify-self-start">Save loan</button>
                </form>
              </>
            )}
            <div className="mt-4 space-y-3">
              {personLoans.map(loan => {
                const overdue = loan.dueDate && loan.status !== 'settled' && loan.dueDate < getLocalDate()
                return (
                  <article key={loan.id} className="rounded-xl border border-slate-200 p-4">
                    <div className="flex flex-wrap justify-between gap-3">
                      <div>
                        <p className="font-semibold text-slate-900">{loan.direction === 'lent' ? 'Money lent' : 'Money borrowed'}</p>
                        <p className="mt-1 text-xs text-slate-500">{loan.date}{loan.dueDate ? ` · Due ${loan.dueDate}` : ''}</p>
                        {loan.notes && <p className="mt-1 text-xs text-slate-400">{loan.notes}</p>}
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-bold text-slate-900">{formatINR(loan.outstandingPaise)} outstanding</p>
                        <p className={`mt-1 text-xs font-semibold ${overdue ? 'text-red-700' : 'text-slate-500'}`}>{overdue ? 'Overdue · ' : ''}{loan.status.replace('-', ' ')}</p>
                      </div>
                    </div>
                    <button type="button" disabled={busy} className="mt-2 min-h-11 rounded-lg px-3 text-sm font-semibold text-rose-800 hover:bg-rose-50"
                      onClick={() => onConfirm('Delete loan permanently?',
                        'Erase this loan, its repayments, and the linked transactions and History entries.',
                        current => deleteLoans(current, new Set([loan.id])), { label: 'Delete loan' })}>Delete loan</button>
                    {loan.status !== 'settled' && (
                      <form onSubmit={saveRepayment} className="mt-3 flex flex-wrap gap-2">
                        {repaymentLoanId === loan.id ? (
                          <>
                            <label className="grid min-w-0 gap-1 text-sm font-semibold">Repayment amount
                              <input required inputMode="decimal" value={repaymentAmount} onChange={event => setRepaymentAmount(event.target.value)} className="min-h-11 min-w-0 rounded-lg border border-slate-300 px-3 text-sm" />
                            </label>
                            <label className="grid min-w-0 gap-1 text-sm font-semibold">Repayment date
                              <input required type="date" value={repaymentDate} onChange={event => setRepaymentDate(event.target.value)} className="min-h-11 min-w-0 rounded-lg border border-slate-300 px-3 text-sm" />
                            </label>
                            <div className="flex w-full gap-2">
                              <button type="submit" disabled={busy} className="min-h-11 rounded-lg bg-emerald-700 px-3 text-sm font-semibold text-white">Save repayment</button>
                              <button type="button" onClick={() => setRepaymentLoanId('')} className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-700">Cancel</button>
                            </div>
                          </>
                        ) : (
                          <button type="button" disabled={busy} onClick={() => {
                            setRepaymentLoanId(loan.id); setRepaymentAmount(''); setRepaymentDate(defaultDate < loan.date ? loan.date : defaultDate)
                          }} className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-700">Record repayment</button>
                        )}
                      </form>
                    )}
                  </article>
                )
              })}
              {personLoans.length === 0 && <p className="py-8 text-center text-sm text-slate-400">No loans for this person.</p>}
            </div>
          </>
        ) : <p className="mt-8 text-center text-sm text-slate-400">Select or add a person to manage loans.</p>}
      </section>
    </div>
  )
}

function MoneySettings({ data, onSave, onConfirm, runExclusive, busy }) {
  const [categoryName, setCategoryName] = useState('')
  const [categoryDirection, setCategoryDirection] = useState('out')
  const [paymentName, setPaymentName] = useState('')
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [preferences, setPreferences] = useState(data.preferences || { theme: 'light', dateFormat: 'DD/MM/YYYY', timeZone: 'Asia/Kolkata' })
  const [moneyPassword, setMoneyPassword] = useState('')
  const [moneyPasswordConfirm, setMoneyPasswordConfirm] = useState('')
  const printableTransactions = data.transactions
    .filter(transaction => !transaction.deletedAt)
    .slice()
    .sort((first, second) => first.date.localeCompare(second.date) || first.time.localeCompare(second.time))
  const printableTotals = printableTransactions.reduce((totals, transaction) => {
    if (transaction.direction === 'in') totals.in += transaction.amountPaise
    else if (transaction.direction === 'out') totals.out += transaction.amountPaise
    return totals
  }, { in: 0, out: 0 })

  const persist = async (nextData) => {
    try {
      await onSave(nextData)
      setError('')
      setStatus('')
      return true
    } catch (saveError) {
      setError(saveError.message || 'Could not save settings.')
      return false
    }
  }

  const addCategory = async (event) => {
    event.preventDefault()
    if (busy || !categoryName.trim()) return
    const category = { id: makeId('cat'), name: categoryName.trim(), direction: categoryDirection, active: true }
    if (await persist(recordMoneyChange({ ...data, categories: [...data.categories, category] }, 'add-category', { label: category.name }))) setCategoryName('')
  }

  const addPayment = async (event) => {
    event.preventDefault()
    if (busy || !paymentName.trim()) return
    const payment = { id: makeId('pay'), name: paymentName.trim(), active: true }
    if (await persist(recordMoneyChange({ ...data, paymentMethods: [...data.paymentMethods, payment] }, 'add-payment-method', { label: payment.name }))) setPaymentName('')
  }

  const savePreferences = () => persist(recordMoneyChange({ ...data, preferences }, 'update-preferences'))

  const setMoneyLock = async () => {
    if (moneyPassword.trim().length < 8) {
      setError('Use a Money password with at least eight characters.')
      return
    }
    if (moneyPassword !== moneyPasswordConfirm) {
      setError('The two password entries do not match.')
      return
    }
    try {
      await runExclusive(() => protectPFLS(recordMoneyChange(data, 'protect-money'), moneyPassword))
      setMoneyPassword('')
      setMoneyPasswordConfirm('')
      setError('')
      setStatus('Money records are encrypted.')
    } catch (failure) {
      setError(failure.message)
    }
  }

  const removeMoneyLock = async () => {
    if (!window.confirm('Remove encryption from the Money records on this device?')) return
    try {
      await runExclusive(() => unprotectPFLS(recordMoneyChange(data, 'unprotect-money'), moneyPassword))
      setMoneyPassword('')
      setError('')
    } catch (failure) {
      setError(failure.message)
    }
  }

  const download = (filename, content, type) => {
    const blob = new Blob([content], { type })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = filename
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const exportBackup = async () => {
    try {
      download(
        `money-backup-${new Date().toISOString().slice(0, 10)}.json`,
        JSON.stringify({ schemaVersion: 1, exportedAt: new Date().toISOString(), data: (await storedPFLS()) || data }, null, 2),
        'application/json'
      )
      setError('')
      setStatus('Money backup downloaded.')
    } catch (exportError) {
      console.error('Could not export Money backup:', exportError)
      setError(exportError.message || 'Could not download the Money backup.')
    }
  }

  const exportRows = () => data.transactions
    .filter(transaction => !transaction.deletedAt)
    .map(transaction => ({
      Date: transaction.date,
      Time: transaction.time,
      Direction: transaction.direction,
      Type: transaction.type || '',
      'Amount INR': Number((transaction.amountPaise / 100).toFixed(2)),
      Description: transaction.description || '',
      Category: transaction.category || '',
      Payment: transaction.paymentMethod || '',
      Person: transaction.personName || '',
      Notes: transaction.notes || ''
    }))

  const exportCSV = () => {
    const escape = (value) => {
      const text = String(value ?? '')
      const safeText = /^[=+\-@]/.test(text) ? `'${text}` : text
      return `"${safeText.replaceAll('"', '""')}"`
    }
    const rows = exportRows()
    const header = Object.keys(rows[0] || {
      Date: '', Time: '', Direction: '', Type: '', 'Amount INR': '',
      Description: '', Category: '', Payment: '', Person: '', Notes: ''
    })
    const contents = [header, ...rows.map(row => header.map(key => row[key]))]
      .map(row => row.map(escape).join(','))
      .join('\r\n')
    try {
      download(`money-transactions-${new Date().toISOString().slice(0, 10)}.csv`, `\uFEFF${contents}`, 'text/csv;charset=utf-8')
      setError('')
      setStatus('CSV file downloaded. It contains active transactions; use the JSON backup for all Money settings and loan details.')
    } catch (exportError) {
      console.error('Could not export Money transactions to CSV:', exportError)
      setError(exportError.message || 'Could not create the CSV file.')
    }
  }

  const exportExcel = async () => {
    try {
      const XLSX = await import('xlsx')
      const workbook = XLSX.utils.book_new()
      const worksheet = XLSX.utils.json_to_sheet(exportRows())
      worksheet['!cols'] = [
        { wch: 13 }, { wch: 8 }, { wch: 12 }, { wch: 24 },
        { wch: 14 }, { wch: 28 }, { wch: 22 }, { wch: 18 }, { wch: 20 }, { wch: 32 }
      ]
      XLSX.utils.book_append_sheet(workbook, worksheet, 'Transactions')
      XLSX.writeFile(workbook, `money-transactions-${new Date().toISOString().slice(0, 10)}.xlsx`)
      setError('')
      setStatus('Excel file downloaded. It contains active transactions; use the JSON backup for all Money settings and loan details.')
    } catch (exportError) {
      console.error('Could not export Money transactions to Excel:', exportError)
      setError(exportError.message || 'Could not create the Excel file.')
    }
  }

  const importTransactions = async (event) => {
    const file = event.target.files?.[0]
    if (!file) return

    try {
      const XLSX = await import('xlsx')
      const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true })
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]]
      if (!firstSheet) throw new Error('The selected file does not contain a worksheet.')

      const rows = XLSX.utils.sheet_to_json(firstSheet, { defval: '', raw: true })
      if (rows.length === 0) throw new Error('The selected file has no transaction rows.')

      const readCell = (row, ...names) => {
        const targetNames = names.map(name => name.toLowerCase())
        const key = Object.keys(row).find(header => targetNames.includes(header.trim().toLowerCase()))
        return key === undefined ? '' : row[key]
      }
      const parseDate = (value) => {
        if (value instanceof Date && !Number.isNaN(value.getTime())) return getLocalDate(value)
        if (typeof value === 'number' && value > 0) {
          const parts = XLSX.SSF.parse_date_code(value)
          if (parts) {
            return `${parts.y}-${String(parts.m).padStart(2, '0')}-${String(parts.d).padStart(2, '0')}`
          }
        }
        const text = String(value).trim()
        const isoDate = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text)
        if (isoDate) return `${isoDate[1]}-${isoDate[2].padStart(2, '0')}-${isoDate[3].padStart(2, '0')}`
        const localDate = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text)
        if (localDate) return `${localDate[3]}-${localDate[2].padStart(2, '0')}-${localDate[1].padStart(2, '0')}`
        return ''
      }
      const importedAt = new Date().toISOString()
      const transactions = rows.map((row, index) => {
        const rawAmount = String(readCell(row, 'Amount INR', 'Amount (INR)', 'Amount')).replace(/[₹,\s]/g, '')
        const amountPaise = parseINRToPaise(rawAmount)
        const date = parseDate(readCell(row, 'Date', 'Transaction date'))
        if (amountPaise === null || amountPaise <= 0) {
          throw new Error(`Row ${index + 2}: enter a valid positive amount (maximum two decimal places).`)
        }
        const parsedDate = new Date(`${date}T00:00:00`)
        if (!date || Number.isNaN(parsedDate.getTime()) || getLocalDate(parsedDate) !== date) {
          throw new Error(`Row ${index + 2}: enter a date as YYYY-MM-DD or DD/MM/YYYY.`)
        }

        const rawDirection = String(readCell(row, 'Direction', 'Type')).trim().toLowerCase()
        const direction = ['in', 'income', 'money in'].includes(rawDirection)
          ? 'in'
          : ['internal', 'transfer'].includes(rawDirection)
            ? 'internal'
            : 'out'
        const rawTime = String(readCell(row, 'Time')).trim()
        const time = /^\d{2}:\d{2}$/.test(rawTime) ? rawTime : '12:00'
        const description = String(readCell(row, 'Description', 'What')).trim()
        const category = String(readCell(row, 'Category')).trim() || 'Others'
        const paymentMethod = String(readCell(row, 'Payment', 'Payment method')).trim()
        const personName = String(readCell(row, 'Person', 'Person name')).trim()
        const notes = String(readCell(row, 'Notes')).trim()
        return {
          id: makeId('pfls-import'),
          month: date.slice(0, 7),
          amountPaise,
          direction,
          type: direction === 'in' ? 'income' : direction === 'internal' ? 'transfer' : 'expense',
          date,
          time,
          description,
          category,
          paymentMethod,
          personName,
          notes,
          createdAt: importedAt,
          updatedAt: importedAt,
          deletedAt: null
        }
      })

      if (!window.confirm(`Add ${transactions.length} transaction${transactions.length === 1 ? '' : 's'} from this file? Existing Money records will be kept.`)) return
      const nextData = {
        ...data,
        transactions: [...data.transactions, ...transactions],
        auditEvents: [
          ...(data.auditEvents || []),
          { id: makeId('audit'), action: 'import-transactions', count: transactions.length, createdAt: importedAt }
        ]
      }
      if (await persist(nextData)) setStatus(`Imported ${transactions.length} transaction${transactions.length === 1 ? '' : 's'}.`)
    } catch (importError) {
      console.error('Could not import Money transactions:', importError)
      setError(importError.message || 'Could not import transactions from this file.')
    } finally {
      event.target.value = ''
    }
  }

  const importBackup = async (event) => {
    const file = event.target.files?.[0]
    if (!file) return
    try {
      const parsed = JSON.parse(await file.text())
      const importedData = parsed.data || parsed
      readBackup(JSON.stringify({ pfls: importedData }))
      if (!window.confirm('Replace the current Money data with this backup?')) return
      await runExclusive(async () => {
        const appData = await storage.getAll()
        await recoveryBackup(makeBackup(appData, null))
        const restored = importedData.encrypted ? importedData : recordMoneyChange(importedData, 'import-money-backup')
        if (restored.encrypted || !data.protected) {
          if (await storage.updateData(current => { current.pfls = restored }) !== true) throw new Error('Money could not be restored.')
        } else {
          await savePFLSData(restored)
        }
        window.location.reload()
        return data
      })
    } catch (importError) {
      setError(importError.message || 'Could not import the backup.')
    } finally {
      event.target.value = ''
    }
  }

  const printTransactions = () => {
    try {
      setError('')
      window.print()
    } catch (printError) {
      console.error('Could not open the Money print dialog:', printError)
      setError(printError.message || 'Could not open the print dialog.')
    }
  }

  return (
    <>
    <style>{`
      @media print {
        body * { visibility: hidden !important; }
        #money-print-transactions, #money-print-transactions * { visibility: visible !important; }
        #money-print-transactions {
          display: block !important;
          position: absolute !important;
          inset: 0 !important;
          width: 100% !important;
          padding: 24px !important;
          background: #fff !important;
          color: #111827 !important;
          font: 11px Arial, sans-serif !important;
        }
        #money-print-transactions table { width: 100%; border-collapse: collapse; }
        #money-print-transactions th, #money-print-transactions td { border-bottom: 1px solid #d1d5db; padding: 7px 5px; text-align: left; }
        #money-print-transactions th { background: #f3f4f6; }
      }
    `}</style>
    <div className="grid gap-4 lg:grid-cols-2">
      {error && <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 lg:col-span-2">{error}</p>}
      {status && <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800 lg:col-span-2">{status}</p>}
      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <h3 className="font-bold text-slate-900">Categories</h3>
        <form onSubmit={addCategory} className="mt-3 flex gap-2">
          <input value={categoryName} onChange={event => setCategoryName(event.target.value)} placeholder="New category" className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <select value={categoryDirection} onChange={event => setCategoryDirection(event.target.value)} className="rounded-lg border border-slate-300 px-2 text-sm">
            <option value="out">Expense</option>
            <option value="in">Income</option>
            <option value="both">Both</option>
          </select>
          <button type="submit" className="rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white">Add</button>
        </form>
        <div className="mt-3 max-h-64 space-y-1 overflow-y-auto">
          {(data.categories || []).map(category => (
            <div key={category.id} className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2">
              <span className="text-sm text-slate-700">{category.name}</span>
              <button type="button" onClick={() => persist({ ...data, categories: data.categories.map(item => item.id === category.id ? { ...item, active: !item.active } : item) })} className={`text-xs font-semibold ${category.active ? 'text-emerald-700' : 'text-slate-400'}`}>
                {category.active ? 'Active' : 'Archived'}
              </button>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <h3 className="font-bold text-slate-900">Payment methods</h3>
        <form onSubmit={addPayment} className="mt-3 flex gap-2">
          <input value={paymentName} onChange={event => setPaymentName(event.target.value)} placeholder="New payment method" className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <button type="submit" className="rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white">Add</button>
        </form>
        <div className="mt-3 max-h-64 space-y-1 overflow-y-auto">
          {(data.paymentMethods || []).map(payment => (
            <div key={payment.id} className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2">
              <span className="text-sm text-slate-700">{payment.name}</span>
              <button type="button" onClick={() => persist({ ...data, paymentMethods: data.paymentMethods.map(item => item.id === payment.id ? { ...item, active: !item.active } : item) })} className={`text-xs font-semibold ${payment.active ? 'text-emerald-700' : 'text-slate-400'}`}>
                {payment.active ? 'Active' : 'Archived'}
              </button>
            </div>
          ))}
        </div>
      </section>
      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <h3 className="font-bold text-slate-900">Preferences</h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-semibold text-slate-500">Appearance
            <select value={preferences.theme} onChange={event => setPreferences(previous => ({ ...previous, theme: event.target.value }))} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
              <option value="light">Light</option>
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-500">Date format
            <select value={preferences.dateFormat} onChange={event => setPreferences(previous => ({ ...previous, dateFormat: event.target.value }))} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
              <option value="DD/MM/YYYY">DD/MM/YYYY</option>
              <option value="YYYY-MM-DD">YYYY-MM-DD</option>
            </select>
          </label>
          <button type="button" onClick={savePreferences} disabled={busy} className="rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white sm:col-span-2">Save preferences</button>
        </div>
        <div className="mt-5 border-t border-slate-100 pt-4">
          <h4 className="text-sm font-bold text-slate-800">Money password</h4>
          {data.protected
            ? <div className="mt-3 grid gap-2 sm:grid-cols-2"><input type="password" aria-label="Current Money password" autoComplete="current-password" value={moneyPassword} onChange={event => setMoneyPassword(event.target.value)} className="min-w-0 rounded-lg border border-slate-300 px-3 py-2 text-sm" placeholder="Current Money password" /><button type="button" onClick={removeMoneyLock} disabled={busy} className="mt-3 w-full rounded-lg border border-red-200 px-3 py-2 text-sm font-semibold text-red-700">Remove Money password</button></div>
            : <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <input type="password" value={moneyPassword} onChange={event => setMoneyPassword(event.target.value)} placeholder="New password" aria-label="New Money password" autoComplete="new-password" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                <input type="password" value={moneyPasswordConfirm} onChange={event => setMoneyPasswordConfirm(event.target.value)} placeholder="Confirm password" aria-label="Confirm Money password" autoComplete="new-password" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                <button type="button" onClick={setMoneyLock} disabled={busy} className="rounded-lg bg-slate-800 px-3 py-2 text-sm font-semibold text-white sm:col-span-2">Protect Money workspace</button>
              </div>
          }
        </div>
      </section>
      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <h3 className="font-bold text-slate-900">Money data &amp; backups</h3>
        <p className="mt-1 text-sm text-slate-500">Choose a format. Spreadsheet imports add transactions; restoring a JSON backup replaces Money data.</p>
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          <button type="button" onClick={exportBackup} className="min-h-11 rounded-lg bg-slate-800 px-3 py-3 text-sm font-semibold text-white">Download JSON backup</button>
          <button type="button" onClick={exportCSV} className="min-h-11 rounded-lg bg-emerald-700 px-3 py-3 text-sm font-semibold text-white">Export CSV</button>
          <button type="button" onClick={exportExcel} className="min-h-11 rounded-lg bg-green-700 px-3 py-3 text-sm font-semibold text-white">Export Excel (.xlsx)</button>
          <button type="button" onClick={printTransactions} className="min-h-11 rounded-lg border border-slate-300 px-3 py-3 text-sm font-semibold text-slate-700">Print / Save as PDF</button>
          <label className="min-h-11 cursor-pointer rounded-lg border border-slate-300 px-3 py-3 text-center text-sm font-semibold text-slate-700 hover:bg-slate-50">
            Restore JSON backup
            <input type="file" accept=".json,application/json" onChange={importBackup} className="hidden" />
          </label>
          <label className="min-h-11 cursor-pointer rounded-lg border border-slate-300 px-3 py-3 text-center text-sm font-semibold text-slate-700 hover:bg-slate-50">
            Import CSV / Excel
            <input type="file" accept=".csv,text/csv,.xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel" onChange={importTransactions} className="hidden" />
          </label>
        </div>
      </section>
      <section className="rounded-2xl border border-rose-200 bg-white p-4 lg:col-span-2">
        <h3 className="font-bold text-slate-900">Reset Money</h3>
        <p className="mt-1 text-sm text-slate-600">Erase Money records and restore the default Money settings.</p>
        <button type="button" disabled={busy} className="mt-3 min-h-11 rounded-lg border border-rose-300 px-3 text-sm font-semibold text-rose-800 hover:bg-rose-50"
          onClick={() => onConfirm('Clear all Money data?',
            'Erase transactions, starting balances, people, loans, payment notes, money notes, and History for every month. Money settings return to their defaults.',
            current => ({ ...createEmptyPFLSData(), protected: current.protected }),
            { label: 'Clear all Money data', onComplete: () => {
              setPreferences(createEmptyPFLSData().preferences)
              setCategoryName('')
              setPaymentName('')
              setMoneyPassword('')
              setMoneyPasswordConfirm('')
              setError('')
              setStatus('Money data cleared.')
            } })}>Clear all Money data</button>
      </section>
    </div>
    <section id="money-print-transactions" className="hidden">
      <header style={{ borderBottom: '2px solid #047857', marginBottom: 18, paddingBottom: 12 }}>
        <p style={{ color: '#047857', fontSize: 10, fontWeight: 700, letterSpacing: 2, textTransform: 'uppercase' }}>Personal finance</p>
        <h1 style={{ fontSize: 24, margin: '6px 0' }}>Money transactions</h1>
        <p style={{ color: '#6b7280', margin: 0 }}>Generated {new Date().toLocaleString('en-IN')} · {printableTransactions.length} transactions</p>
      </header>
      <div style={{ display: 'flex', gap: 30, marginBottom: 18 }}>
        <p><strong>Money in</strong><br />{formatINR(printableTotals.in)}</p>
        <p><strong>Money out</strong><br />{formatINR(printableTotals.out)}</p>
        <p><strong>Net movement</strong><br />{formatINR(printableTotals.in - printableTotals.out)}</p>
      </div>
      <table>
        <thead>
          <tr><th>Date</th><th>Time</th><th>Details</th><th>Category</th><th>Payment</th><th>Direction</th><th>Amount</th></tr>
        </thead>
        <tbody>
          {printableTransactions.map(transaction => (
            <tr key={transaction.id}>
              <td>{new Date(`${transaction.date}T00:00:00`).toLocaleDateString('en-IN')}</td>
              <td>{transaction.time}</td>
              <td>{transaction.description || transaction.personName || transaction.category}</td>
              <td>{transaction.category}</td>
              <td>{transaction.paymentMethod || '—'}</td>
              <td>{transaction.direction === 'in' ? 'In' : transaction.direction === 'out' ? 'Out' : 'Transfer'}</td>
              <td>{formatINR(transaction.amountPaise)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {printableTransactions.length === 0 && <p>No transactions to print.</p>}
    </section>
    </>
  )
}
