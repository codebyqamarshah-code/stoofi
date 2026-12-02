import { redirect } from 'next/navigation';

export default function AccountantSalaryReportRedirect() {
  redirect('/dashboard/accountant/payroll/slips');
}
