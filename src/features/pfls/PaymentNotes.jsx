import { useState } from 'react'
import { ListItemActions, ManageButton } from '../../components/ListManageActions.jsx'
import { formatINR, formatPaiseForInput, parseINRToPaise } from './money.js'
import { moneyId } from './moneyHistory.js'
import { changePaymentNote, paymentNoteLabel } from './paymentNotes.js'
import MoneyNotes from './MoneyNotes.jsx'

const input = 'mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 focus:border-indigo-700 focus:outline-indigo-700'
const primary = 'min-h-11 rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50'
const secondary = 'min-h-11 rounded-lg px-3 py-2 text-sm font-semibold text-indigo-800 hover:bg-indigo-50 disabled:opacity-50'
const empty = { person: '', direction: 'pay', amount: '', note: '' }
const directions = [['pay', 'I need to pay'], ['receive', 'I’m waiting to receive']]

export default function PaymentNotes(props) {
  const [view, setView] = useState('checklist')
  return (
    <div className="space-y-3">
      <nav aria-label="Payment notes views" className="flex gap-1 rounded-xl border border-slate-200 bg-white p-1">
        {[['checklist', 'Payment checklist'], ['notes', 'Money notes']].map(([id, title]) => (
          <button key={id} type="button" disabled={props.busy} aria-pressed={view === id} onClick={() => setView(id)}
            className={`min-h-11 flex-1 rounded-lg px-3 py-2 text-sm font-semibold ${view === id ? 'bg-indigo-700 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>
            {title}
          </button>
        ))}
      </nav>
      {view === 'checklist' ? <PaymentChecklist {...props} /> : <MoneyNotes {...props} />}
    </div>
  )
}

function PaymentChecklist({ data, onSave, busy }) {
  const [managing, setManaging] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [checkingId, setCheckingId] = useState(null)
  const [undo, setUndo] = useState(null)
  const [error, setError] = useState('')

  async function save(action, item) {
    setError('')
    try {
      await onSave(changePaymentNote(data, action, item))
      return true
    } catch (failure) {
      setError(failure.message || 'Could not save the payment note.')
      return false
    }
  }

  async function clear(item, complete) {
    if (busy) return
    if (complete) setCheckingId(item.id)
    if (await save(complete ? 'complete-payment-note' : 'delete-payment-note', item)) setUndo({ item, complete })
    setCheckingId(null)
  }

  async function restore() {
    if (busy) return
    if (await save('restore-payment-note', undo.item)) setUndo(null)
  }

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6" aria-labelledby="money-payment-notes">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 id="money-payment-notes" className="text-xl font-bold">Payment notes</h2>
          <p className="mt-1 text-sm text-slate-600">Remember whom to pay and who owes you. Tick the box once the payment is settled.</p>
        </div>
        {data.paymentNotes.length > 0 && (
          <ManageButton active={managing} label="payment notes" disabled={busy} onClick={() => {
            setManaging(value => !value)
            setEditingId(null)
          }} />
        )}
      </div>

      <PaymentNoteForm busy={busy} onSave={item => save('add-payment-note', item)} />

      {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}
      {undo && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-emerald-50 px-3 text-sm text-emerald-900">
          <p role="status" className="py-2">{undo.complete ? 'Payment note cleared.' : 'Payment note deleted.'}</p>
          <button type="button" className={secondary} disabled={busy} onClick={restore}>Undo</button>
        </div>
      )}

      {!data.paymentNotes.length && <p className="py-4 text-sm text-slate-600">No unpaid notes.</p>}
      {directions.map(([direction, title]) => {
        const items = data.paymentNotes.filter(item => item.direction === direction)
        if (!items.length) return null
        return (
          <section key={direction}>
            <h3 className="mb-2 text-sm font-bold text-slate-800">{title}</h3>
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
              {items.map(item => (
                <li key={item.id} className="min-w-0 p-2 sm:p-3">
                  {item.id === editingId ? (
                    <PaymentNoteForm item={item} busy={busy} onCancel={() => setEditingId(null)} onSave={async edited => {
                      const saved = await save('edit-payment-note', edited)
                      if (saved) setEditingId(null)
                      return saved
                    }} />
                  ) : (
                    <div className="flex items-center gap-1 sm:gap-3">
                      <label className="grid h-11 w-11 shrink-0 cursor-pointer place-items-center">
                        <input type="checkbox" aria-label={'Mark settled · ' + paymentNoteLabel(item)} checked={checkingId === item.id}
                          disabled={busy} onChange={() => clear(item, true)}
                          className="h-5 w-5 cursor-pointer accent-emerald-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700" />
                      </label>
                      <div className="min-w-0 flex-1 break-words">
                        <p className="text-sm font-semibold text-slate-900">{item.person}</p>
                        {item.note && <p className="whitespace-pre-wrap text-sm text-slate-600">{item.note}</p>}
                        {item.amountPaise !== null && <p className="text-sm font-semibold tabular-nums text-slate-800">{formatINR(item.amountPaise)}</p>}
                      </div>
                      {managing && <ListItemActions text={item.person} label="payment note" disabled={busy}
                        onEdit={() => setEditingId(item.id)} onDelete={() => clear(item, false)} />}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </section>
  )
}

function PaymentNoteForm({ item, busy, onSave, onCancel }) {
  const [values, setValues] = useState(() => item ? {
    ...item,
    amount: item.amountPaise === null ? '' : formatPaiseForInput(item.amountPaise)
  } : empty)
  const [error, setError] = useState('')
  const change = field => event => setValues(current => ({ ...current, [field]: event.target.value }))

  async function submit(event) {
    event.preventDefault()
    if (busy || !values.person.trim()) return
    const amountPaise = values.amount.trim() ? parseINRToPaise(values.amount) : null
    if (values.amount.trim() && !amountPaise) {
      setError('Enter an amount greater than ₹0 with up to two decimal places, or leave it blank.')
      return
    }
    setError('')
    const saved = await onSave({
      id: item?.id || moneyId(),
      person: values.person.trim(),
      direction: values.direction,
      amountPaise,
      note: values.note.trim()
    })
    if (saved && !item) setValues(current => ({ ...empty, direction: current.direction }))
  }

  return (
    <form onSubmit={submit} aria-label={item ? 'Edit payment note' : 'Add payment note'} className="space-y-3 rounded-xl bg-slate-50 p-3 sm:p-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-sm font-semibold">Person
          <input className={input} autoFocus={Boolean(item)} required value={values.person} onChange={change('person')} maxLength={100} />
        </label>
        <label className="text-sm font-semibold">Who owes?
          <select className={input} value={values.direction} onChange={change('direction')}>
            <option value="pay">I owe them</option>
            <option value="receive">They owe me</option>
          </select>
        </label>
        <label className="text-sm font-semibold">Amount (₹, optional)
          <input className={input} value={values.amount} onChange={change('amount')} inputMode="decimal" maxLength={20} />
        </label>
        <label className="text-sm font-semibold sm:col-span-2 lg:col-span-3">Note (optional)
          <input className={input} value={values.note} onChange={change('note')} maxLength={400} placeholder="e.g. Shared lunch" />
        </label>
      </div>
      {error && <p role="alert" className="text-sm text-rose-800">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={primary} disabled={busy || !values.person.trim()}>{item ? 'Save note' : 'Add payment note'}</button>
        {item && <button type="button" className={secondary} disabled={busy} onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  )
}
