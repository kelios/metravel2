import AccountMenu from './AccountMenu'
import CustomHeaderDesktopAccountSection from './CustomHeaderDesktopAccountSection'
import CustomHeaderMobileAccountSection from './CustomHeaderMobileAccountSection'

export const CustomHeaderDesktopAccountSectionComp = CustomHeaderDesktopAccountSection
export const CustomHeaderMobileAccountSectionComp = CustomHeaderMobileAccountSection

// Native-бандл не делится на чанки: меню подключено сразу, предзагружать нечего.
export const AccountMenuComp = AccountMenu
export const preloadAccountMenu = (): void => {}
