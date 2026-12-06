import { translate as i18nT } from '@/i18n';
import { formatInteger } from '@/i18n/format';
import {
    BIKE_FILTER_ID, COMPLETED_BY_OTHERS_FILTER_ID, COMPLETED_FILTER_ID, KIDS_FILTER_ID, NEARBY_ID, REVIEWED_FILTER_ID,
    UNCOMPLETED_FILTER_ID,
} from '@/utils/questCatalogSelection';
import type { QuestCatalogHead, QuestCatalogHeadInput } from './useQuestCatalogHead';

/**
 * Заголовок и описание вкладки для суженного каталога: срез, город, страна, «Рядом»,
 * область карты. Статический HTML и первый кадр — всегда полный каталог
 * (`useQuestCatalogHead`), поэтому этот модуль грузится только после выбора условия.
 */
export function buildQuestCatalogHead(input: QuestCatalogHeadInput): QuestCatalogHead {
    return { title: buildTitle(input), description: buildDescription(input) };
}

function buildTitle({ selectedCityId, selectedCityName, searchPlaceName, themeLabel, nearbyCount, hasUserLoc, mapAreaActive, questsCount }: QuestCatalogHeadInput): string {
    const noun = () => i18nT('quests:screens.tabs.QuestsScreen.questNoun', { count: questsCount });
    if (searchPlaceName) {
        return i18nT('quests:screens.tabs.QuestsScreen.placeSearchTitle', {
            value1: searchPlaceName, value2: formatInteger(questsCount), value3: noun(),
        });
    }
    if (mapAreaActive) {
        return i18nT('quests:screens.tabs.QuestsScreen.kvesty_oblast_na_karte_value1_value2_metrave_0008ee0f', { value1: questsCount, value2: noun() });
    }
    if (selectedCityId === NEARBY_ID) {
        if (!hasUserLoc) return i18nT('quests:screens.tabs.QuestsScreen.geolokatsiya_otklyuchena_c6dfaf4a');
        return nearbyCount && nearbyCount > 0
            ? i18nT('quests:screens.tabs.QuestsScreen.value1_poblizosti_5f29a880', { value1: nearbyCount })
            : i18nT('quests:screens.tabs.QuestsScreen.ryadom_nichego_ne_naydeno_ac852a3a');
    }
    // #3605: число — итоговая выдача (пересечение условий), а не вся подборка каталога.
    if (selectedCityId === KIDS_FILTER_ID) {
        return i18nT('quests:screens.tabs.QuestsScreen.kvesty_dlya_detey_value1_value2_metravel_3ce19948', { value1: questsCount, value2: noun() });
    }
    if (selectedCityId === BIKE_FILTER_ID) {
        return i18nT('quests:screens.tabs.QuestsScreen.veloTitle', { value1: questsCount, value2: noun() });
    }
    if (themeLabel) {
        return i18nT('quests:screens.tabs.QuestsScreen.themeTitle', { value1: themeLabel, value2: questsCount, value3: noun() });
    }
    if (selectedCityId === REVIEWED_FILTER_ID) return i18nT('quests:screens.tabs.QuestsScreen.reviewedSeoTitle');
    if (selectedCityId === COMPLETED_FILTER_ID) return i18nT('quests:screens.tabs.QuestsScreen.completedSeoTitle');
    if (selectedCityId === COMPLETED_BY_OTHERS_FILTER_ID) return i18nT('quests:screens.tabs.QuestsScreen.completedByOthersSeoTitle');
    if (selectedCityId === UNCOMPLETED_FILTER_ID) return i18nT('quests:screens.tabs.QuestsScreen.uncompletedSeoTitle');
    return selectedCityName
        ? i18nT('quests:screens.tabs.QuestsScreen.kvesty_value1_metravel_f8aef4dd', { value1: selectedCityName })
        : i18nT('quests:screens.tabs.QuestsScreen.catalogTitleDefault');
}

function buildDescription({ selectedCityId, selectedCityName, themeLabel, countryName, hasUserLoc, mapAreaActive }: QuestCatalogHeadInput): string {
    if (mapAreaActive) return i18nT('quests:screens.tabs.QuestsScreen.oflayn_kvesty_v_vybrannoy_oblasti_karty_pere_8dffb3a7');
    if (selectedCityId === NEARBY_ID) {
        return hasUserLoc
            ? i18nT('quests:screens.tabs.QuestsScreen.oflayn_kvesty_ryadom_s_vami_i_vashe_tekusche_26c07bc1')
            : i18nT('quests:screens.tabs.QuestsScreen.katalog_oflayn_kvestov_vo_vseh_dostupnyh_gor_e333bc7d');
    }
    if (selectedCityId === KIDS_FILTER_ID) return i18nT('quests:screens.tabs.QuestsScreen.gorodskie_kvesty_dlya_detey_progulki_s_zadan_e9f23cbe');
    if (selectedCityId === BIKE_FILTER_ID) return i18nT('quests:screens.tabs.QuestsScreen.veloDescription');
    if (themeLabel) return i18nT('quests:screens.tabs.QuestsScreen.themeDescription', { value1: themeLabel });
    if (countryName) return i18nT('quests:screens.tabs.QuestsScreen.countryDescription', { value1: countryName });
    if (selectedCityName) return i18nT('quests:screens.tabs.QuestsScreen.oflayn_kvesty_v_gorode_value1_progulki_po_to_c1bef6e1', { value1: selectedCityName });
    return i18nT('quests:screens.tabs.QuestsScreen.issleduyte_goroda_i_parki_s_oflayn_kvestami__76e12a53');
}
