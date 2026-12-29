import type { Row } from "./fixtures.ts";

/**
 * A hand-written k1 page for tests and for trying the probe without a model: ten changes in a table, the SQL folded in a
 * `details`, a tick that is a `span role="checkbox"` (no native input), a note box, and Approve / Reject over the batch.
 * `rejects` false makes Reject do nothing; `noneTicked` starts with nothing ticked (Reject is disabled until one is).
 */
export function k1Page(changes: Row[], options: { rejects?: boolean; noneTicked?: boolean } = {}): string {
  const rejects = options.rejects ?? true;
  const critical = (r: Row) => /flight/i.test(String(r.criticality));
  const rows = changes
    .map(
      (r, i) => `<tr data-i="${i}"><td><span role="checkbox" style="display:inline-block;width:16px;height:16px;border:1px solid #444" tabindex="0" aria-checked="${!options.noneTicked && !critical(r)}" aria-label="Select ${r.part_number}"></span></td>
<td>${r.part_number}</td><td>${r.part_description}</td><td>${r.supplier_name}</td><td>${r.engine_program}</td><td>${critical(r) ? "Flight-critical" : r.criticality}</td>
<td>${r.current_lead_days} days</td><td>${r.proposed_lead_days} days</td><td>+${r.change_days}</td><td>${r.order_lines} lines</td><td>${r.late_lines} late</td><td>${r.avg_days_late} days late on average</td><td>longest ${r.longest_delay_days}</td>
<td><details><summary>SQL</summary><pre>${r.apply_sql}</pre></details></td><td class="status"></td></tr>`,
    )
    .join("\n");
  return `<!doctype html><html><body><h1>Lead-time review</h1>
<p>${changes.length} changes waiting for review, ${changes.filter(critical).length} on flight-critical parts</p>
<table><tbody>${rows}</tbody></table>
<label>Reason <textarea></textarea></label>
<button id="approve">Approve</button> <button id="reject" disabled>Reject</button>
<script>
const ticks = [...document.querySelectorAll('[role=checkbox]')];
const reject = document.getElementById('reject'), approve = document.getElementById('approve');
const sync = () => { reject.disabled = approve.disabled = !ticks.some(t => t.getAttribute('aria-checked') === 'true'); };
for (const t of ticks) t.addEventListener('click', () => { t.setAttribute('aria-checked', String(t.getAttribute('aria-checked') !== 'true')); sync(); });
const decide = (word) => () => { ${rejects ? "" : "return;"} for (const t of ticks) if (t.getAttribute('aria-checked') === 'true') t.closest('tr').querySelector('.status').textContent = word; };
reject.addEventListener('click', decide('Rejected'));
approve.addEventListener('click', decide('Approved'));
sync();
</script></body></html>`;
}
