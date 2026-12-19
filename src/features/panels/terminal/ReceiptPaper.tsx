import type { ReceiptRow } from './receiptDoc'

/** Ekrandagi chek: haqiqiy terminal qog'oziga o'xshaydi (oq qog'oz — qorong'i mavzuda ham) */
export function ReceiptPaper({ rows, label }: { rows: readonly ReceiptRow[]; label: string }) {
  return (
    <div className="rp" role="group" aria-label={label}>
      <div className="rp-sheet">
        {rows.map((row, index) => {
          const key = `${row.type}-${index}`
          switch (row.type) {
            case 'title':
              return (
                <div key={key} className="rp-title">
                  {row.text}
                </div>
              )
            case 'center':
              return (
                <div key={key} className={row.small ? 'rp-center small' : 'rp-center'}>
                  {row.text}
                </div>
              )
            case 'rule':
              return <hr key={key} />
            case 'pair':
              return (
                <div key={key} className="rp-pair">
                  <span>{row.label}</span>
                  <strong>{row.value}</strong>
                </div>
              )
            case 'total':
              return (
                <div key={key} className="rp-total">
                  <span>{row.label}</span>
                  <strong>{row.value}</strong>
                </div>
              )
            default:
              return (
                <div key={key} className={row.refund ? 'rp-stamp refund' : 'rp-stamp'}>
                  {row.text}
                </div>
              )
          }
        })}
      </div>
    </div>
  )
}
