import { redirect } from 'next/navigation';

export default function AccountantExpenseReportRedirect() {
  redirect('/dashboard/accountant/reports/expenses');
}
