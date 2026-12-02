import { WalletDeposit } from '@/lib/models';
import { createCollectionHandlers } from '@/lib/crudHandler';

export const dynamic = 'force-dynamic';

export const { GET, POST } = createCollectionHandlers(WalletDeposit, {
  buildFilter: (sp) => {
    const status = sp.get('status');
    return status ? { status: new RegExp(`^${status.trim()}$`, 'i') } : {};
  }
});
