import { useMemo, useState } from 'react'
import { ManageButton } from '../../components/ListManageActions.jsx'
import { clearMoneyHistory, deleteHistoryEntry, moneyHistory } from './moneyHistory.js'

const groups = ['Everything', 'Transactions', 'Starting balances', 'People & loans', 'Payment notes', 'Money settings']
const timestamp = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const day = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })

function displayTime(value) {
  if (!value) return ''
  const dateOnly = value.length === 10
  const parsed = new Date(dateOnly ? value + 'T00:00:00' : value)
  return Number.isFinite(parsed.getTime()) ? (dateOnly ? day : timestamp).format(parsed) : ''
}

export default function MoneyHistory({ data, onConfirm, busy }) {
  const [group, setGroup] = useState('Everything')
  const [query, setQuery] = useState('')
  const [maxRows, setMaxRows] = useState(50)
  const [managing, setManaging] = useState(false)
  const history = useMemo(() => moneyHistory(data), [data])
  const search = query.trim().toLowerCase()
  const visible = history.filter(event => (group === 'Everything' || event.group === group) &&
    [event.title, event.description, event.value, event.transactionDate, displayTime(event.createdAt), ...event.changes]
      .some(value => typeof value === 'string' && value.toLowerCase().includes(search)))

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white" aria-labelledby="money-history">
      <header className="space-y-4 border-b border-slate-200 p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 id="money-history" className="text-xl font-bold text-slate-900">Money history</h2>
            <p className="mt-1 text-sm text-slate-600">See saved transactions and changes to balances, loans, payment notes, and money notes.</p>
          </div>
          {!!history.length && <div className="flex flex-wrap gap-1">
            <ManageButton active={managing} label="money history" disabled={busy} onClick={() => setManaging(value => !value)} />
            <button type="button" disabled={busy} className="min-h-11 rounded-lg border border-rose-200 px-3 text-sm font-semibold text-rose-800 hover:bg-rose-50"
              onClick={() => onConfirm('Clear Money history?', 'Erase the activity list and start a new history from your next change. Use Transactions or Money settings to erase the underlying records.',
                clearMoneyHistory, { label: 'Clear history', onComplete: () => { setGroup('Everything'); setQuery(''); setManaging(false) } })}>Clear history</button>
          </div>}
        </div>
        <div className="flex flex-wrap gap-3">
          <label className="min-w-0 flex-1 text-sm font-semibold text-slate-700">
            Search history
            <input type="search" value={query} onChange={event => { setQuery(event.target.value); setMaxRows(50) }}
              className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 px-3 font-normal" />
          </label>
          <label className="text-sm font-semibold text-slate-700">
            Show
            <select value={group} onChange={event => { setGroup(event.target.value); setMaxRows(50) }}
              className="mt-1 block min-h-11 rounded-lg border border-slate-300 bg-white px-2 font-normal">
              {groups.map(item => <option key={item}>{item}</option>)}
            </select>
          </label>
        </div>
      </header>
      {visible.length ? (
        <ol className="divide-y divide-slate-100">
          {visible.slice(0, maxRows).map(event => (
            <li key={event.auditIndex === undefined ? event.id : 'audit-' + event.auditIndex} className="flex items-start justify-between gap-3 px-4 py-3 sm:px-6">
              <div className="min-w-0">
                <p className="break-words text-sm font-semibold text-slate-900">{event.title}</p>
                {event.description && <p className="break-words text-sm text-slate-600">{event.description}</p>}
                {event.changes.map((change, index) => <p key={index} className="break-words text-xs text-slate-700">{change}</p>)}
                <p className="mt-1 text-xs text-slate-500">
                  {displayTime(event.createdAt)}{event.transactionDate && ' · Transaction dated ' + displayTime(event.transactionDate)}
                </p>
              </div>
              <div className="max-w-[45%] shrink-0 text-right">
                {event.value && <p className="break-words text-sm font-semibold tabular-nums text-slate-700">{event.value}</p>}
                {managing && <button type="button" disabled={busy} aria-label={'Delete history entry · ' + event.title}
                  className="min-h-11 rounded-lg px-2 text-sm font-semibold text-rose-800 hover:bg-rose-50"
                  onClick={() => onConfirm('Delete history entry?', 'Erase this entry from the activity list.',
                    current => deleteHistoryEntry(current, event), { label: 'Delete history entry' })}>Delete</button>}
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="px-4 py-8 text-center text-sm text-slate-600">{history.length ? 'No changes match your filters.' : 'Your money activity will appear here.'}</p>
      )}
      {maxRows < visible.length && <button type="button" onClick={() => setMaxRows(value => value + 50)}
        className="m-3 min-h-11 rounded-lg border border-slate-200 px-4 text-sm font-semibold text-indigo-800">Show older changes</button>}
    </section>
  )
}
