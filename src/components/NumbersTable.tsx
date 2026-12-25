/** A plain table of counts for the admin page. */
export function NumbersTable({ title, empty, columns, rows }: { title: string; empty: string; columns: string[]; rows: (string | number)[][] }) {
  return (
    <>
      <h2 className="mt-12 text-3xl font-semibold">{title}</h2>
      {rows.length === 0 ? (
        <p className="mt-6 text-muted">{empty}</p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table aria-label={title} className="w-full text-left whitespace-nowrap tabular-nums">
            <thead className="text-sm text-muted">
              <tr>
                {columns.map((column) => (
                  <th key={column} scope="col" className="py-2 pr-4 font-semibold">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-curb">
              {rows.map((row) => (
                <tr key={`${row[0]} ${row[1]}`}>
                  {row.map((value, index) => (
                    <td key={index} className="py-2 pr-4">
                      {value}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
