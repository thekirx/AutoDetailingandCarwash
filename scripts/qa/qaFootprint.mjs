/** Pure parts of the QA footprint probe (tests/qaFootprintProbe.test.js). */
export const QA_FOOTPRINT_SQL = `with qa as (select id from auth.users where email ~* '^qa[.-]')
select (select count(*) from qa) qa_users,
 (select count(*) from payroll_run_lines where staff_id in (select id from qa)) payroll_lines,
 (select count(*) from payslips where staff_id in (select id from qa)) payslips,
 (select count(*) from daily_sheet_lines where staff_id in (select id from qa)) sheet_lines,
 (select count(*) from staff_pay_packages where staff_id in (select id from qa)) pay_packages,
 (select count(*) from crew_kpi_summary where staff_id in (select id from qa)) kpi_rows,
 (select count(*) from staff_attendance where staff_id in (select id from qa)) attendance,
 (select count(*) from queue_assignments where staff_id in (select id from qa)) assignments`

const MONEY = ['payroll_lines', 'payslips', 'sheet_lines', 'pay_packages', 'kpi_rows']
const SOFT = ['attendance', 'assignments']

export function qaFootprintVerdict(row) {
  const problems = []
  const notes = []
  if (!Number(row?.qa_users)) problems.push('qa_users is 0: the query found no QA accounts, so it proved nothing')
  for (const k of MONEY) if (Number(row?.[k]) > 0) problems.push(`${k}=${row[k]}: a QA account is in money or ranking`)
  for (const k of SOFT) if (Number(row?.[k]) > 0) notes.push(`${k}=${row[k]} (left by a reversible test)`)
  return { ok: problems.length === 0, problems, notes }
}
