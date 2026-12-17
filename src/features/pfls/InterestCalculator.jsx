import { useState } from 'react'
import { simpleInterest } from './interest.js'
import { formatINR, parseINRToPaise } from './money.js'

const input = 'mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 focus:border-indigo-700 focus:outline-indigo-700'
const initial = { amount: '', rate: '', ratePeriod: 'month', duration: '', durationUnit: 'month' }

export default function InterestCalculator() {
  const [values, setValues] = useState(initial)
  const principalPaise = parseINRToPaise(values.amount)
  const result = simpleInterest({ ...values, principalPaise })
  const hasInputs = [values.amount, values.rate, values.duration].every(value => value.trim())
  const change = field => event => setValues(current => ({ ...current, [field]: event.target.value }))

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6" aria-labelledby="money-interest">
      <div>
        <h2 id="money-interest" className="text-xl font-bold">Interest calculator</h2>
        <p className="mt-1 text-sm text-slate-600">Simple interest is calculated on the original amount for the full term.</p>
      </div>
      <div className="grid gap-4 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-4">
          <label className="block text-sm font-semibold">Amount borrowed or lent (₹)
            <input className={input} inputMode="decimal" value={values.amount} onChange={change('amount')} placeholder="e.g. 10000" maxLength={20} />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm font-semibold">Interest rate (%)
              <input className={input} inputMode="decimal" value={values.rate} onChange={change('rate')} placeholder="e.g. 1.5" maxLength={32} />
            </label>
            <label className="text-sm font-semibold">Rate applies
              <select className={input} value={values.ratePeriod} onChange={change('ratePeriod')}>
                <option value="month">Per month</option>
                <option value="year">Per year</option>
              </select>
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm font-semibold">Duration
              <input className={input} inputMode="decimal" value={values.duration} onChange={change('duration')} placeholder="e.g. 6" maxLength={32} />
            </label>
            <label className="text-sm font-semibold">Duration unit
              <select className={input} value={values.durationUnit} onChange={change('durationUnit')}>
                <option value="month">Months</option>
                <option value="year">Years</option>
              </select>
            </label>
          </div>
          {hasInputs && !result && <p role="status" className="text-sm text-rose-800">
            Enter a positive amount with up to two decimal places, a rate of zero or higher, and a positive duration. Check that the total fits in the calculator.
          </p>}
        </div>
        <dl className="space-y-3 rounded-xl bg-indigo-50 p-4 text-indigo-950" aria-live="polite">
          <div>
            <dt className="text-sm font-medium">Original amount</dt>
            <dd className="mt-1 break-words text-lg font-semibold tabular-nums">{principalPaise > 0 ? formatINR(principalPaise) : '—'}</dd>
          </div>
          <div>
            <dt className="text-sm font-medium">Interest</dt>
            <dd className="mt-1 break-words text-xl font-semibold tabular-nums">{result ? formatINR(result.interestPaise) : '—'}</dd>
          </div>
          <div className="border-t border-indigo-200 pt-3">
            <dt className="text-sm font-medium">Total with interest</dt>
            <dd className="mt-1 break-words text-2xl font-bold tabular-nums">{result ? formatINR(result.totalPaise) : '—'}</dd>
          </div>
        </dl>
      </div>
    </section>
  )
}
