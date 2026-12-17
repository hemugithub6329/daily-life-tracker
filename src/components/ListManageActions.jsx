export function ManageButton({ active, onClick, disabled, label }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-pressed={active}
      aria-label={active ? 'Done managing ' + label : 'Manage ' + label}
      className="min-h-10 shrink-0 rounded-lg px-2 text-xs font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-50 sm:min-h-8">
      {active ? 'Done' : 'Manage'}
    </button>
  )
}

export function ListItemActions({ text, label, onEdit, onDelete, disabled }) {
  return (
    <div className="flex shrink-0 gap-0.5">
      <button type="button" onClick={onEdit} disabled={disabled} aria-label={'Edit ' + label + ': ' + text}
        className="grid h-11 w-11 place-items-center rounded-lg text-blue-700 hover:bg-blue-50 disabled:opacity-50 sm:h-8 sm:w-8">
        <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path strokeLinecap="round" strokeLinejoin="round" d="M13 6H5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-8M10 14l1-4 8-8 3 3-8 8-4 1Z"/>
        </svg>
      </button>
      <button type="button" onClick={onDelete} disabled={disabled} aria-label={'Delete ' + label + ': ' + text}
        className="grid h-11 w-11 place-items-center rounded-lg text-rose-700 hover:bg-rose-50 disabled:opacity-50 sm:h-8 sm:w-8">
        <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path strokeLinecap="round" strokeLinejoin="round" d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5m4-5v5"/>
        </svg>
      </button>
    </div>
  )
}

export function ListItemEditor({ value, onChange, onSave, onCancel, label, disabled }) {
  return (
    <form onSubmit={event => { event.preventDefault(); if (value.trim()) onSave(value.trim()) }}
      className="flex min-w-0 flex-1 flex-wrap justify-end gap-1">
      <input aria-label={'Edit ' + label} autoFocus value={value} disabled={disabled} onChange={event => onChange(event.target.value)}
        className="w-full min-w-0 rounded-lg border border-blue-200 px-2 py-2 text-sm sm:flex-1" />
      <button type="button" onClick={onCancel} disabled={disabled} className="min-h-10 rounded-lg px-2 text-sm text-slate-700 hover:bg-slate-100">Cancel</button>
      <button type="submit" disabled={disabled || !value.trim()} className="min-h-10 rounded-lg bg-blue-700 px-3 text-sm font-semibold text-white disabled:opacity-50">Save</button>
    </form>
  )
}
