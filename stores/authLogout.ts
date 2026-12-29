import { translate as i18nT } from '@/i18n';
import { confirmAction } from '@/utils/confirmAction';
import { showToast } from '@/utils/toast';
import { subscribeAuthTransition } from '@/utils/authTransition';
import { clearLegacyCookie, lookupCookieLogout, revokeLogin } from '@/api/loginProof';
import { getSessionWriteMark, retireNativeLogin } from '@/utils/authTokenStore';
import { shouldUseStoredAuthToken } from '@/utils/authPlatform';
import {
    closeLoginRecovery, type LogoutTarget, subscribeLoginBinding, withLoginLock, writeBinding,
} from '@/utils/loginBinding';

export async function retireLogin(
    owner: string | null, deleted: boolean, target: LogoutTarget, legacyLogout: () => Promise<void>,
): Promise<boolean> {
    const native = shouldUseStoredAuthToken();
    const mark = getSessionWriteMark();
    return withLoginLock(async () => {
        if (!target.current()) return deleted;
        // An unreadable binding cannot authorize unscoped logout. On native a
        // confirmed local deletion still permits offline sign-out.
        const binding = deleted ? undefined : await target.read(() => lookupCookieLogout(owner ?? '')).catch(() => undefined);
        if (!target.current()) return false;
        let revoked = deleted;
        if (!deleted && binding && binding.owner === owner) {
            revoked = await revokeLogin(binding).catch(() => false);
        } else if (!deleted && binding === null) {
            if (native) await legacyLogout().catch(() => undefined);
            else revoked = !!owner && await clearLegacyCookie(owner).catch(() => false);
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
    if (shouldUseStoredAuthToken()) {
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
