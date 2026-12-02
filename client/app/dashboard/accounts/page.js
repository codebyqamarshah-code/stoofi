import { redirect } from 'next/navigation';

export default function AccountsIndexRedirect() {
  redirect('/dashboard/accounts/wallet');
}
