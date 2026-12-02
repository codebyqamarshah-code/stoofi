import { redirect } from 'next/navigation';

export default function AccountantTransactionsRedirect() {
  redirect('/dashboard/accountant/reports/student-payments');
}
