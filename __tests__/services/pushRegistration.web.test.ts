import { unregisterPushBeforeLogout } from '@/services/pushRegistration.web';

it('на web нечего отписывать при выходе', async () => {
  await expect(unregisterPushBeforeLogout()).resolves.toBe(false);
});
