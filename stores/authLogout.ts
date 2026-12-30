import { Platform } from 'react-native';
import { translate as i18nT } from '@/i18n';
import { showToast } from '@/utils/toast';
import { subscribeAuthTransition } from '@/utils/authTransition';
import { getSessionWriteMark, retireNativeLogin } from '@/utils/authTokenStore';
import {
    closeLoginRecovery, type LogoutTarget, subscribeLoginBinding, withLoginLock, writeBinding,
} from '@/utils/loginBinding';

// These calls need the server, so a chunk that failed to load is the same
// failed attempt as a lost connection: the caller keeps the session and offers a retry.
const serverProof = () => import('@/api/loginProof');

export async function retireLogin(
    owner: string | null, deleted: boolean, target: LogoutTarget, legacyLogout: () => Promise<void>,
): Promise<boolean> {
    const native = Platform.OS !== 'web';
    const mark = getSessionWriteMark();
    return withLoginLock(async () => {
        if (!target.current()) return deleted;
        // An unreadable binding cannot authorize unscoped logout. On native a
        // confirmed local deletion still permits offline sign-out.
        const binding = deleted ? undefined : await target.read(async () => (await serverProof()).lookupCookieLogout(owner ?? '')).catch(() => undefined);
        if (!target.current()) return false;
        let revoked = deleted;
        if (!deleted && binding && binding.owner === owner) {
            revoked = await Promise.resolve(serverProof()).then(proof => proof.revokeLogin(binding)).catch(() => false);
        } else if (!deleted && binding === null) {
            if (native) await legacyLogout().catch(() => undefined);
            else revoked = !!owner && await Promise.resolve(serverProof()).then(proof => proof.clearLegacyCookie(owner)).catch(() => false);
        }
        if (mark !== getSessionWriteMark() || !target.current()) return false;
        if (native) {
            const retired = await retireNativeLogin(mark).catch(() => false);
            return mark === getSessionWriteMark() && (retired || revoked);
        }
        // Only the server can clear HttpOnly credentials. Never fall back to
        // ordinary logout on a conflict with another login of the same owner.
        if (!revoked) return false;
        await writeBinding(null).catch(closeLoginRecovery);
        return true;
    });
}

// A first offline logout cannot rely on loading a dialog chunk. Web has a
// permanent root toast host. Native confirmation uses the platform alert.
export async function offerLogoutRetry(current: () => boolean, retry: () => void) {
    const message = i18nT('errorsStatic:api.auth.cleanupIncomplete');
    const label = i18nT('offline:retry');
    if (Platform.OS !== 'web') {
        const { confirmAction } = await import('@/utils/confirmAction');
        const accepted = await confirmAction({
            title: i18nT('profile:app.tabs.settings.vyhod_iz_akkaunta_001b3d7a'),
            message, confirmText: label, confirmStyle: 'default',
        });
        if (accepted && current()) retry();
        return;
    }
    const controller = new AbortController();
    const dismiss = () => controller.abort();
    const auth = subscribeAuthTransition(dismiss);
    const tabs = subscribeLoginBinding(dismiss);
    controller.signal.addEventListener('abort', () => { auth(); tabs(); }, { once: true });
    await showToast({
        type: 'error', text1: message, position: 'bottom', until: controller.signal, onDismiss: dismiss,
        action: { label, onPress: () => {
            if (controller.signal.aborted) return;
            dismiss();
            if (current()) retry();
        } },
    });
}
