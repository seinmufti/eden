import { Empty, Panel } from "./Panel";

/** A plain table of counts for the admin pages. */
export function NumbersTable({ title, empty, columns, rows }: { title: string; empty: string; columns: string[]; rows: (string | number)[][] }) {
  return (
    <Panel title={title}>
      {rows.length === 0 ? (
        <Empty>{empty}</Empty>
      ) : (
        <div className="max-h-96 overflow-auto">
          <table aria-label={title} className="w-full text-left text-sm whitespace-nowrap tabular-nums">
            <thead className="sticky top-0 bg-paper text-muted">
              <tr>
                {columns.map((column) => (
                  <th key={column} scope="col" className="px-4 py-2 font-semibold">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-curb">
              {rows.map((row) => (
                <tr key={`${row[0]} ${row[1]}`} className="hover:bg-pavement">
                  {row.map((value, index) => (
                    <td key={index} className="px-4 py-2">
                      {value}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
