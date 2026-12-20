import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import ModalDialog from '../../components/ModalDialog.jsx'
import { useAppBackHandler } from '../../utils/backNavigation.js'
import { monthlyLedger } from './ledger.js'
import { formatINR, formatLedgerMonth, formatPaiseForInput, getLocalDate, getLocalMonth, parseINRToPaise } from './money.js'
import { directionLabel, moneyId, recordMoneyChange, transactionDetails, transactionEdits } from './moneyHistory.js'
import { deleteTransactions } from './moneyDeletion.js'
import { loadPFLSData, lockPFLS, savePFLSData, unlockPFLS } from './storage.js'
import PFLSTools, { PFLSViewNav } from './PFLSTools.jsx'

const input = 'mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 focus:border-indigo-600 focus:outline-indigo-600'
const primary = 'min-h-11 rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-50'
const secondary = 'min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50'
const dateFormat = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' })
const draftForMonth = (month, direction = 'out') => ({
  amount: '', direction, date: month === getLocalMonth() ? getLocalDate() : month + '-01',
  time: new Date().toTimeString().slice(0, 5), description: '', category: 'Others', paymentMethod: '', notes: ''
})
const dateLabel = date => dateFormat.format(new Date(date + 'T00:00:00'))

function PFLSWorkspace({ onClose }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [month, setMonth] = useState(getLocalMonth)
  const [activeView, setActiveView] = useState('ledger')
  const [showArchived, setShowArchived] = useState(false)
  const [dialog, setDialog] = useState(null)
  const [confirmation, setConfirmation] = useState(null)
  const [draft, setDraft] = useState(null)
  const [editing, setEditing] = useState(null)
  const [openingDraft, setOpeningDraft] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const writing = useRef(false)
  const lastSaved = useRef(null)
  const ledger = useMemo(() => monthlyLedger(data, month), [data, month])

  useEffect(() => {
    let alive = true
    loadPFLSData().then(value => {
      if (alive) {
        lastSaved.current = value
        setData(value)
      }
    }).catch(loadFailure => {
      if (alive) setLoadError(loadFailure.message || 'Could not open Money.')
    })
    return () => { alive = false; lockPFLS() }
  }, [])

  const closeDialog = useCallback(() => {
    if (writing.current) return
    setDialog(null)
    setConfirmation(null)
    setError('')
  }, [])

  useAppBackHandler(useCallback(() => {
    if (writing.current) return true
    if (dialog) closeDialog()
    else if (activeView !== 'ledger') {
      setActiveView('ledger')
      setError('')
    }
    else onClose()
    return true
  }, [activeView, closeDialog, dialog, onClose]), true, 30)

  async function runExclusive(operation) {
    if (writing.current) throw new Error('Wait for the current Money change to finish.')
    if (lastSaved.current !== data) throw new Error('Money has changed. Open this action again to use the latest records.')
    writing.current = true
    setBusy(true)
    try {
      const next = await operation()
      lastSaved.current = next
      setData(next)
    } finally {
      writing.current = false
      setBusy(false)
    }
  }

  const saveMoney = next => runExclusive(async () => {
    await savePFLSData(next)
    return next
  })

  function confirmChange(title, message, action, { label = title, onComplete } = {}) {
    if (writing.current) return
    setError('')
    setConfirmation({ title, message, action, label, onComplete })
    setDialog('confirm')
  }

  async function save(next, onSuccess) {
    setError('')
    try {
      await saveMoney(next)
      onSuccess?.()
    } catch (failure) {
      setError(failure.message || 'Could not save your change.')
    }
  }

  function openTransaction(date, isQuick = false) {
    setEditing(null)
    setDraft({ ...draftForMonth(isQuick ? getLocalMonth() : month), ...(typeof date === 'string' ? { date } : {}) })
    setActiveView('ledger')
    setShowArchived(false)
    setError('')
    setDialog(isQuick ? 'quick' : 'transaction')
  }

  function editTransaction(transaction) {
    setEditing(transaction)
    setDraft({ ...transaction, amount: formatPaiseForInput(transaction.amountPaise) })
    setError('')
    setDialog('transaction')
  }

  function updateDraft(field, value) {
    setDraft(current => ({ ...current, [field]: value }))
  }

  function submitTransaction(event) {
    event.preventDefault()
    if (writing.current) return
    const amountPaise = parseINRToPaise(draft.amount)
    if (!amountPaise) { setError('Enter an amount greater than ₹0 with up to two decimal places.'); return }
    const parsed = new Date(draft.date + 'T00:00:00')
    if (!draft.date || !Number.isFinite(parsed.getTime()) || getLocalDate(parsed) !== draft.date) {
      setError('Choose a valid date.')
      return
    }
    const now = new Date()
    const timestamp = now.toISOString()
    const targetMonth = draft.date.slice(0, 7)
    const saveAnother = !editing && event.nativeEvent?.submitter?.value === 'another'
    const transaction = {
      ...editing,
      id: editing?.id || moneyId(),
      month: targetMonth, amountPaise, direction: draft.direction,
      type: editing?.relatedLoanId ? editing.type : { in: 'income', out: 'expense', internal: 'transfer' }[draft.direction],
      date: draft.date, time: draft.time || now.toTimeString().slice(0, 5),
      description: draft.description.trim(), category: draft.category.trim() || 'Others',
      paymentMethod: draft.paymentMethod.trim(), notes: draft.notes.trim(),
      createdAt: editing?.createdAt || timestamp, updatedAt: timestamp, deletedAt: null
    }
    if (editing && ['amountPaise', 'direction', 'date', 'time', 'description', 'category', 'paymentMethod', 'notes']
      .every(field => editing[field] === transaction[field])) { closeDialog(); return }

    const next = {
      ...data,
      transactions: editing
        ? data.transactions.map(item => item.id === editing.id ? transaction : item)
        : [transaction, ...data.transactions]
    }
    save(recordMoneyChange(next, editing ? 'edit-transaction' : 'create-transaction', {
      ...transactionDetails(transaction),
      ...(editing && transactionEdits(editing, transaction))
    }, now), () => {
      setMonth(targetMonth)
      if (saveAnother) setDraft({ ...draftForMonth(targetMonth, draft.direction), date: draft.date })
      else closeDialog()
    })
  }

  function submitOpening(event) {
    event.preventDefault()
    if (writing.current) return
    const clearing = !openingDraft.trim()
    const amountPaise = clearing ? null : parseINRToPaise(openingDraft)
    if (!clearing && amountPaise === null) { setError('Enter a valid starting balance with up to two decimal places.'); return }
    if (amountPaise === ledger.openingBalance) { closeDialog(); return }
    const openingAmounts = { ...data.openingAmounts }
    if (clearing) delete openingAmounts[month]
    else openingAmounts[month] = amountPaise
    save(recordMoneyChange({ ...data, openingAmounts }, 'set-opening-balance', {
      month, amountPaise, previousAmountPaise: ledger.openingBalance
    }), closeDialog)
  }

  function changeTransaction(transaction, action) {
    if (writing.current) return
    if (action === 'permanently-delete-transaction') {
      confirmChange('Delete transaction permanently?', transaction.relatedLoanId
        ? 'Erase this transaction and its activity entries. The linked loan can still be managed under Borrow & lend.'
        : 'Erase this transaction and its activity entries from Money.', data => deleteTransactions(data, new Set([transaction.id])),
      { label: 'Delete permanently' })
      return
    }
    const archive = action === 'delete-transaction'
    if (archive && !window.confirm(transaction.relatedLoanId
      ? 'Archive this transaction? It will be left out of your monthly totals. The linked loan balance is kept.'
      : 'Archive this transaction? You can restore it from Archived transactions.')) return
    const now = new Date()
    const timestamp = now.toISOString()
    const next = {
      ...data,
      transactions: data.transactions.map(item =>
        item.id === transaction.id ? { ...item, deletedAt: archive ? timestamp : null, updatedAt: timestamp } : item)
    }
    save(recordMoneyChange(next, action, transactionDetails(transaction), now))
  }

  async function handleUnlock(event) {
    event.preventDefault()
    setError('')
    try {
      await runExclusive(() => unlockPFLS(password))
      setPassword('')
    } catch (failure) {
      setError(failure.message || 'Could not unlock Money.')
    }
  }

  const back = <button type="button" disabled={busy} onClick={onClose} className={secondary}>← Back to Daily Tracker</button>
  if (loadError || !data || data.locked) {
    return (
      <main className="grid min-h-screen place-items-center bg-slate-50 p-4">
        <section className="w-full max-w-sm space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
          {back}
          {loadError && <p role="alert" className="text-sm text-red-700">{loadError}</p>}
          {!loadError && !data && <p role="status" className="text-sm text-slate-600">Opening Money…</p>}
          {data?.locked && (
            <form onSubmit={handleUnlock} className="space-y-3">
              <h1 className="text-xl font-bold">Unlock Money</h1>
              <label className="block text-sm font-semibold">Money password
                <input className={input} type="password" autoComplete="current-password" autoFocus required value={password}
                  onChange={event => setPassword(event.target.value)} />
              </label>
              {error && <ErrorMessage error={error} />}
              <button className={primary} disabled={busy}>Unlock</button>
            </form>
          )}
        </section>
      </main>
    )
  }

  const rows = showArchived ? ledger.archived : ledger.active
  const quick = dialog === 'quick'
  const fieldsLocked = Boolean(editing?.relatedLoanId)
  const categories = data.categories.filter(item => item.active !== false && [draft?.direction, 'both'].includes(item.direction))
  const customCategory = draft?.category !== 'Others' && !categories.some(item => item.name === draft?.category)

  return (
    <main className="min-h-screen bg-slate-50 pb-10 text-slate-900">
      <header className="border-b border-indigo-900 bg-slate-900 text-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <h1 className="text-2xl font-bold">Money</h1>
          {back}
        </div>
      </header>
      <PFLSViewNav activeView={activeView} setActiveView={view => { setActiveView(view); setError('') }} disabled={busy} />
      <div className="mx-auto max-w-5xl space-y-4 px-4 py-5 sm:px-6">
        {error && !dialog && <ErrorMessage error={error} />}
        {activeView === 'ledger' ? (
          <>
            <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6" aria-labelledby="money-overview">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h2 id="money-overview" className="text-xl font-bold">{formatLedgerMonth(month)}</h2>
                  <label className="mt-2 block text-xs font-semibold text-slate-600">Month
                    <input type="month" className={input} value={month} disabled={busy}
                      onChange={event => {
                        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(event.target.value)) return
                        setMonth(event.target.value); setShowArchived(false); setError('')
                      }} />
                  </label>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={busy} className={primary} onClick={() => openTransaction()}>+ Add transaction</button>
                  <button type="button" disabled={busy} className={secondary} onClick={() => openTransaction(undefined, true)}>+ Quick expense</button>
                </div>
              </div>
              <dl id="money-month-summary" aria-label="Monthly balance summary" className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
                <Summary label="Money in" amount={ledger.moneyIn} tone="bg-emerald-50 text-emerald-900" />
                <Summary label="Money out" amount={ledger.moneyOut} tone="bg-rose-50 text-rose-900" />
                <Summary label={ledger.remaining === null ? 'Net change' : 'Balance left'}
                  amount={ledger.remaining ?? ledger.net} tone="col-span-2 bg-indigo-50 text-indigo-950 sm:col-span-1" />
              </dl>
              <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-3">
                <div>
                  <p className="text-sm font-semibold">Starting balance{ledger.openingBalance !== null && ' · ' + formatINR(ledger.openingBalance)}</p>
                  <p className="mt-1 text-xs text-slate-600">Optional. Enter what you had at the start of this month.</p>
                </div>
                <button type="button" disabled={busy} className={secondary} onClick={() => {
                  setOpeningDraft(ledger.openingBalance === null ? '' : formatPaiseForInput(ledger.openingBalance))
                  setError(''); setDialog('opening')
                }}>{ledger.openingBalance === null ? 'Set balance' : 'Edit balance'}</button>
              </div>
            </section>

            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white" aria-labelledby="money-transactions">
              <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 p-4 sm:px-6">
                <h2 id="money-transactions" className="text-lg font-bold">{showArchived ? 'Archived transactions' : 'Transactions'} <span className="ml-1 text-sm font-normal text-slate-500">({rows.length})</span></h2>
                <div className="flex flex-wrap gap-2">
                {Boolean(ledger.archived.length || showArchived) && (
                  <button type="button" disabled={busy} className={secondary} onClick={() => setShowArchived(value => !value)}>
                    {showArchived ? 'Back to transactions' : 'Archived (' + ledger.archived.length + ')'}
                  </button>
                )}
                {!!data.transactions.length && <button type="button" disabled={busy} className={secondary + ' text-rose-800'}
                  onClick={() => confirmChange('Clear all transactions?',
                    'Erase active and archived transactions for every month and remove their entries from History. To clear starting balances, loans, payment notes, and money notes as well, use Clear all Money data in Money settings.',
                    deleteTransactions, { label: 'Clear transactions', onComplete: () => setShowArchived(false) })}>Clear transactions</button>}
                </div>
              </header>
              {rows.length ? (
                <ul className="divide-y divide-slate-100">
                  {rows.map(transaction => (
                    <TransactionItem key={transaction.id} transaction={transaction}
                      balance={ledger.balances.get(transaction.id)} disabled={busy}
                      edit={() => editTransaction(transaction)} change={action => changeTransaction(transaction, action)} />
                  ))}
                </ul>
              ) : <p className="px-4 py-10 text-center text-sm text-slate-600">{showArchived ? 'No archived transactions this month.' : 'Add income or an expense to get started.'}</p>}
            </section>
          </>
        ) : (
          <PFLSTools view={activeView} data={data} onSave={saveMoney} onConfirm={confirmChange} runExclusive={runExclusive} busy={busy}
            month={month} onOpenAddTransaction={openTransaction} />
        )}
      </div>

      <ModalDialog open={dialog === 'confirm'} onClose={closeDialog} labelledBy="money-confirm-title">
        {dialog === 'confirm' && confirmation && (
          <section className="mx-auto mt-12 max-w-md space-y-4 rounded-2xl bg-white p-5 sm:mt-[12vh]">
            <h2 id="money-confirm-title" className="text-xl font-bold">{confirmation.title}</h2>
            <p className="text-sm text-slate-700">{confirmation.message}</p>
            <p className="text-sm font-semibold text-rose-800">This action is permanent.</p>
            {error && <ErrorMessage error={error} />}
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" className={secondary} disabled={busy} onClick={closeDialog} autoFocus>Cancel</button>
              <button type="button" className="min-h-11 rounded-lg bg-rose-700 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-800 disabled:opacity-50"
                disabled={busy} onClick={() => {
                  if (writing.current) return
                  try {
                    void save(confirmation.action(data), () => { confirmation.onComplete?.(); closeDialog() })
                  } catch (failure) {
                    setError(failure.message || 'Could not delete those records.')
                  }
                }}>{confirmation.label}</button>
            </div>
          </section>
        )}
      </ModalDialog>

      <ModalDialog open={dialog === 'opening'} onClose={closeDialog} labelledBy="money-opening-title">
        {dialog === 'opening' && <form onSubmit={submitOpening} className="mx-auto mt-12 max-w-md space-y-4 rounded-2xl bg-white p-5 sm:mt-[12vh]">
          <h2 id="money-opening-title" className="text-xl font-bold">Starting balance</h2>
          <p className="text-sm text-slate-600">Enter how much money you already had at the start of {formatLedgerMonth(month)}. Leave it blank to see just the money in and out for the month.</p>
          <label className="block text-sm font-semibold">Amount in rupees
            <input className={input} inputMode="decimal" autoFocus placeholder="0.00" value={openingDraft} onChange={event => setOpeningDraft(event.target.value)} />
          </label>
          {error && dialog === 'opening' && <ErrorMessage error={error} />}
          <div className="flex justify-end gap-2">
            <button className={secondary} disabled={busy} type="button" onClick={closeDialog}>Cancel</button>
            <button className={primary} disabled={busy}>Save balance</button>
          </div>
        </form>}
      </ModalDialog>

      <ModalDialog open={dialog === 'transaction' || quick} onClose={closeDialog}
        labelledBy={quick ? 'pfls-quick-expense-title' : 'pfls-transaction-title'}>
        {draft && (dialog === 'transaction' || quick) && (
          <form onSubmit={submitTransaction} className="mx-auto mt-6 max-w-lg space-y-4 rounded-2xl bg-white p-5 sm:mt-[6vh] sm:p-6">
            <h2 id={quick ? 'pfls-quick-expense-title' : 'pfls-transaction-title'} className="text-xl font-bold">
              {quick ? 'Quick expense' : editing ? 'Edit transaction' : 'Add transaction'}
            </h2>
            {quick ? <p className="text-sm text-slate-600">Saves as an expense for today.</p> : (
              <fieldset>
                <legend className="mb-2 text-sm font-semibold">Type</legend>
                {draft.direction === 'internal' ? (
                  <p className="rounded-lg bg-slate-100 p-3 text-sm">Transfer between your own accounts. This leaves the balance unchanged.</p>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    {[['out', 'Expense'], ['in', 'Income']].map(([value, label]) => (
                      <button key={value} type="button" aria-pressed={draft.direction === value} disabled={fieldsLocked || busy}
                        onClick={() => setDraft(current => ({ ...current, direction: value, category: 'Others' }))}
                        className={draft.direction === value ? primary : secondary}>{label}</button>
                    ))}
                  </div>
                )}
                {fieldsLocked && <p className="mt-2 text-xs text-slate-600">The amount, type, and date come from Borrow &amp; lend.</p>}
              </fieldset>
            )}
            <label className="block text-sm font-semibold">Amount in rupees
              <input className={input} inputMode="decimal" autoFocus required readOnly={fieldsLocked} value={draft.amount}
                onChange={event => updateDraft('amount', event.target.value)} placeholder="0.00" />
            </label>
            <label className="block text-sm font-semibold">Description <span className="font-normal text-slate-500">(optional)</span>
              <input className={input} maxLength={160} value={draft.description} onChange={event => updateDraft('description', event.target.value)}
                placeholder={draft.direction === 'in' ? 'e.g. Salary' : 'e.g. Groceries'} />
            </label>
            {!quick && (
              <>
                <label className="block text-sm font-semibold">Date
                  <input className={input} type="date" required readOnly={fieldsLocked} value={draft.date} onChange={event => updateDraft('date', event.target.value)} />
                </label>
                <details className="rounded-lg border border-slate-200 px-3">
                  <summary className="cursor-pointer py-3 text-sm font-semibold text-slate-700">Category, payment method, time, and notes</summary>
                  <div className="grid gap-3 pb-3 sm:grid-cols-2">
                    <label className="text-sm font-semibold">Category
                      <select className={input} value={customCategory ? '__custom' : draft.category}
                        onChange={event => updateDraft('category', event.target.value === '__custom' ? '' : event.target.value)}>
                        <option>Others</option>
                        {categories.filter(item => item.name !== 'Others').map(item => <option key={item.id}>{item.name}</option>)}
                        <option value="__custom">Custom category</option>
                      </select>
                      {customCategory && <input aria-label="Custom category" className={input} maxLength={60} value={draft.category}
                        onChange={event => updateDraft('category', event.target.value)} />}
                    </label>
                    <label className="text-sm font-semibold">Payment method
                      <input className={input} list="money-payment-methods" value={draft.paymentMethod} onChange={event => updateDraft('paymentMethod', event.target.value)} />
                      <datalist id="money-payment-methods">{data.paymentMethods.filter(item => item.active !== false)
                        .map(item => <option key={item.id} value={item.name} />)}</datalist>
                    </label>
                    <label className="text-sm font-semibold">Time
                      <input className={input} type="time" value={draft.time} onChange={event => updateDraft('time', event.target.value)} />
                    </label>
                    <label className="text-sm font-semibold sm:col-span-2">Notes
                      <textarea className={input} rows={2} maxLength={1000} value={draft.notes} onChange={event => updateDraft('notes', event.target.value)} />
                    </label>
                  </div>
                </details>
              </>
            )}
            {error && <ErrorMessage error={error} />}
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" className={secondary} disabled={busy} onClick={closeDialog}>Cancel</button>
              <button type="submit" className={primary} disabled={busy}>{quick ? 'Save expense' : editing ? 'Save changes' : 'Save transaction'}</button>
              {!quick && !editing && <button type="submit" value="another" className={secondary} disabled={busy}>Save &amp; add another</button>}
            </div>
          </form>
        )}
      </ModalDialog>
    </main>
  )
}

function ErrorMessage({ error }) {
  return <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>
}

function Summary({ label, amount, tone }) {
  return (
    <div className={'min-w-0 rounded-xl p-3 sm:p-4 ' + tone}>
      <dt className="text-sm font-semibold">{label}</dt>
      <dd className="mt-1 break-words text-xl font-bold tabular-nums sm:text-2xl">{formatINR(amount)}</dd>
    </div>
  )
}

function TransactionItem({ transaction, balance, disabled, edit, change }) {
  const { direction, description, date, time, category, paymentMethod, deletedAt, amountPaise } = transaction
  const sign = { in: '+', out: '−' }[direction] || ''
  const colour = { in: 'text-emerald-800', out: 'text-rose-800' }[direction] || 'text-slate-700'
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto_auto] sm:items-center sm:px-6">
      <div className="min-w-0">
        <p className="break-words font-semibold">{description || (category !== 'Others' ? category : directionLabel(direction))}</p>
        <p className="mt-1 text-xs text-slate-600">{dateLabel(date)}{time && ' · ' + time}</p>
      </div>
      <p className="col-span-2 row-start-2 break-words text-xs text-slate-600 sm:col-auto sm:row-auto">
        {[directionLabel(direction), category === 'Others' ? '' : category, paymentMethod].filter(Boolean).join(' · ')}
      </p>
      <div className="col-start-2 row-start-1 min-w-0 text-right sm:col-auto sm:row-auto">
        <p className={'break-words text-sm font-bold tabular-nums ' + colour}>{sign + formatINR(amountPaise)}</p>
        {balance !== undefined && <p className="mt-1 text-xs text-slate-600">After {formatINR(balance)}</p>}
      </div>
      <div className="col-span-2 flex flex-wrap gap-1 sm:col-auto sm:justify-end">
        {deletedAt ? (
          <>
            <button type="button" disabled={disabled} onClick={() => change('restore-transaction')} className={secondary}>Restore</button>
            <button type="button" disabled={disabled} onClick={() => change('permanently-delete-transaction')} className={secondary + ' text-rose-800'}>Delete permanently</button>
          </>
        ) : (
          <>
            <button type="button" disabled={disabled} onClick={edit} className="min-h-11 rounded-lg px-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-50">Edit</button>
            <button type="button" disabled={disabled} onClick={() => change('delete-transaction')} className="min-h-11 rounded-lg px-2 text-sm font-semibold text-slate-600 hover:bg-slate-100">Archive</button>
            <button type="button" disabled={disabled} onClick={() => change('permanently-delete-transaction')} className="min-h-11 rounded-lg px-2 text-sm font-semibold text-rose-800 hover:bg-rose-50">Delete</button>
          </>
        )}
      </div>
    </li>
  )
}

export default PFLSWorkspace
