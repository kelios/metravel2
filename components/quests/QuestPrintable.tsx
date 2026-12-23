import type { QuestStep } from './types';
import { questContentLocale } from './QuestContentText';
import { quotedCyrillicSegments } from '@/utils/cyrillicLanguage';
import { DEFAULT_QUEST_PRINT_FORMAT, getQuestPrintRegenerationUrl, QUEST_PRINT_AUDIENCES, QUEST_PRINT_AUDIENCE_PARAM, QUEST_PRINT_NAVIGATION_PARAM, QUEST_PRINT_NAVIGATORS, QUEST_PRINT_TEXT_PARAM, QUEST_PRINT_TEXT_SIZES, type QuestPrintFormat } from '@/utils/questPrintOptions';
import { beginPrint, type BeginPrintOptions, type PrintResult } from '@/utils/printHtml';
import {
    QR_NAV,
    QR_SITE,
} from './printable/constants';
import { buildPrintableStyles } from './printable/styles';
import {
    buildPrintableMapPoints,
    escHtml,
    escInline,
    extractCoverLead,
    googleMapsUrl,
    organicMapsUrl,
    qrUrl,
    resolveStepImageUri,
    yandexMapsUrl,
} from './printable/utils';
import {
    buildPrintableCanvasMapDataUrl,
    buildPrintableLeafletMapDataUrl,
    buildPrintableMapSvg,
} from './printable/map';
import {
    formatDate,
    getLocaleDefinition,
    resolveSupportedLocale,
    translate as i18nT,
    translatePlural,
} from '@/i18n'

/**
 * #2198: `<html lang>` — язык текста квеста, а не интерфейса. Непереведённый
 * квест в польском интерфейсе печатается русским текстом, и разметка обязана
 * это сказать (переносы, озвучка). Язык шагов — `contentLocale` бандла;
 * без него — язык источника.
 */
function resolvePrintableLocale(intro: QuestStep | undefined, steps: QuestStep[]) {
    return getLocaleDefinition(resolveSupportedLocale([questContentLocale(intro, steps)]));
}


type PrintableProps = {
    title: string;
    steps: QuestStep[];
    intro?: QuestStep;
    coverUrl?: string;
    questUrl?: string; // полный URL квеста на сайте
    finaleText?: string; // текст финала — печатается на странице с дипломом
    closeLoop?: boolean; // кольцевой квест: линия маршрута на карте замыкается к старту
    format?: QuestPrintFormat;
    countryCode?: string; // страна квеста: язык кириллических цитат-вывесок перевода (#2473)
};

/**
 * Генерирует подарочную HTML-версию квеста для печати.
 * Включает: обложку, карту, шаги с QR-кодами навигации, QR на сайт.
 */
export async function generatePrintableQuest(
    props: PrintableProps,
    options?: BeginPrintOptions,
): Promise<PrintResult> {
    // Окно печати на web резервируется до первого await (попап-блокер).
    const printSession = beginPrint(options);
    // Окно заблокировано / модуля нет — выходим до canvas-карты и тайлов.
    if (!printSession.available) return 'unavailable';
    let html: string;
    try {
        html = await buildPrintableQuestHtml(props);
    } catch (error) {
        // #2125: документ не собрался — заглушка «Готовим печатную версию…» не остаётся висеть.
        printSession.cancel();
        throw error;
    }
    return printSession.print(html, { title: props.title });
}

async function buildPrintableQuestHtml({ title, steps, intro, coverUrl, questUrl, finaleText, closeLoop, countryCode, format = DEFAULT_QUEST_PRINT_FORMAT }: PrintableProps): Promise<string> {
    const includePlayer = format.audience !== 'host';
    const includeLeader = format.audience !== 'player';
    const navigation = format.navigation ?? 'all';
    const textSize = format.textSize ?? 'standard';
    const navProviders = [
        { id: 'google', label: 'Google Maps', url: googleMapsUrl },
        { id: 'yandex', label: i18nT('quests:components.quests.QuestFullMap.navigation.yandex'), url: yandexMapsUrl },
        { id: 'organic', label: 'Organic Maps', url: organicMapsUrl },
    ].filter(provider => navigation === 'all' || navigation === provider.id);
    const validSteps = includePlayer ? steps.filter(s => Number.isFinite(s.lat) && Number.isFinite(s.lng) && (s.lat !== 0 || s.lng !== 0)) : [];
    const mapPoints = buildPrintableMapPoints(validSteps);
    const coverImageUri = includePlayer ? resolveStepImageUri(coverUrl) : undefined;
    const coverLead = extractCoverLead(intro?.story);
    const siteQr = includePlayer && questUrl ? qrUrl(questUrl, QR_SITE) : '';
    const mapCanvasDataUrl = includePlayer ? await buildPrintableCanvasMapDataUrl(mapPoints, closeLoop) : '';
    const mapStaticUrl = includePlayer ? (mapCanvasDataUrl || await buildPrintableLeafletMapDataUrl(mapPoints, closeLoop)) : '';
    const mapSvg = includePlayer ? buildPrintableMapSvg(mapPoints, closeLoop) : '';
    const locale = resolvePrintableLocale(intro, steps);
    // #2473: текст квеста — с языком цитат-вывесок, как на экране (`QuestContentText`) и в SSG.
    const escContent = (text: string | undefined) => {
        const segments = quotedCyrillicSegments(text, { contentLocale: locale.htmlLang, countryCode });
        if (!segments) return escHtml(text ?? '');
        return segments.map((part) => (part.lang ? `<span lang="${part.lang}">${escHtml(part.text)}</span>` : escHtml(part.text))).join('');
    };

    const mapHtml = mapStaticUrl ? `
        <div class="map-card">
            <img
                class="map-image"
                src="${escInline(mapStaticUrl)}"
                alt="${escInline(i18nT('quests:components.quests.QuestPrintable.mapAlt'))}"
                loading="eager"
                referrerpolicy="no-referrer"
                onerror="this.style.display='none';this.nextElementSibling.style.display='block';"
            />
            <div class="map-fallback">${mapSvg}</div>
        </div>
    ` : `
        <div class="map-card">
            ${mapSvg}
        </div>
    `;

    const leaderNote = steps.some(step => step.answerInput)
        ? i18nT('quests:components.quests.QuestPrintable.leaderOnlineNote')
        : i18nT('quests:components.quests.QuestPrintable.leaderNote');
    const leaderAnswer = (step: QuestStep) => {
        if (!step.answerInput && step.answerDisplay) return escContent(step.answerDisplay);
        const label = step.answerInput?.mode === 'checked'
            ? i18nT('quests:components.quests.QuestPrintable.leaderOnline')
            : i18nT('quests:components.quests.QuestPrintable.leaderAnswerFree');
        return `<span class="leader-free">${escHtml(label)}</span>`;
    };

    const stepsHtml = includePlayer ? steps.map((step, i) => {
        const hasCoords = Number.isFinite(step.lat) && Number.isFinite(step.lng) && (step.lat !== 0 || step.lng !== 0);
        const stepImageUri = resolveStepImageUri(step.image);
        return `
        <div class="step">
            <div class="step-eyebrow">
                <span class="step-num-badge">${i + 1}</span>
                <span class="step-eyebrow-divider"></span>
                <span class="step-location-label">${escContent(step.location)}</span>
                ${hasCoords ? `<span class="step-coords-label">${step.lat.toFixed(4)}, ${step.lng.toFixed(4)}</span>` : ''}
                <span class="step-progress">${i + 1} / ${steps.length}</span>
            </div>
            <div class="step-body${stepImageUri ? '' : ' no-photo'}">
                ${stepImageUri ? `
                <div class="step-photo-wrap">
                    <img class="step-photo" src="${escInline(stepImageUri)}" alt="${escInline(step.title)}" loading="eager" referrerpolicy="no-referrer" />
                </div>
                ` : ''}
                <div class="step-content">
                    <h3 class="step-title">${escContent(step.title)}</h3>
                    <p class="story">${escContent(step.story)}</p>
                    <div class="task-box">
                        <div class="task-label-row">
                            <span class="task-label-icon">?</span>
                            <span class="task-label-text">${escHtml(i18nT('quests:components.quests.QuestPrintable.task'))}</span>
                        </div>
                        <p class="task">${escContent(step.task)}</p>
                        ${step.hint ? `
                        <div class="hint-row">
                            <span class="hint-icon">i</span>
                            <p class="hint">${escContent(step.hint)}</p>
                        </div>` : ''}
                    </div>
                    ${hasCoords && navProviders.length ? `
                    <div class="qr-nav">
                        <span class="qr-nav-label">${escHtml(i18nT('quests:components.quests.QuestPrintable.navigation'))}</span>
                        <div class="qr-items-row">
                            ${navProviders.map(provider => `<div class="qr-item" data-quest-nav-qr="${provider.id}">
                                <img src="${qrUrl(provider.url(step.lat, step.lng))}" width="${QR_NAV}" height="${QR_NAV}" alt="${escInline(provider.label)}">
                                <span>${escHtml(provider.label)}</span>
                            </div>`).join('')}
                        </div>
                    </div>
                    ` : ''}
                    <div class="answer-box">
                        <div class="answer-header">
                            <span class="answer-label">${escHtml(i18nT('quests:components.quests.QuestPrintable.myAnswer'))}</span>
                            <span class="answer-label-line"></span>
                        </div>
                        <div class="answer-lines">
                            <div class="answer-line"></div>
                            <div class="answer-line"></div>
                            <div class="answer-line"></div>
                        </div>
                    </div>
                </div>
            </div>
        </div>`;
    }).join('') : '';

    const regenerationUrl = getQuestPrintRegenerationUrl(questUrl);
    const audienceLabels = { combined: i18nT('common:questPrint.combined'), player: i18nT('common:questPrint.player'), host: i18nT('common:questPrint.host') };
    const navigationLabels = { all: i18nT('common:questPrint.nav.all'), google: i18nT('common:questPrint.nav.google'), yandex: i18nT('common:questPrint.nav.yandex'), organic: i18nT('common:questPrint.nav.organic'), none: i18nT('common:questPrint.nav.none') };
    const textSizeLabels = { standard: i18nT('common:questPrint.text.standard'), large: i18nT('common:questPrint.text.large') };
    const formatForm = regenerationUrl ? `<form class="print-format-form" action="${escInline(regenerationUrl)}" method="get">
        <input type="hidden" name="print" value="1">
        <label>${escHtml(i18nT('common:questPrint.audience'))}<select name="${QUEST_PRINT_AUDIENCE_PARAM}">
            ${QUEST_PRINT_AUDIENCES.map(audience => `<option value="${audience}"${format.audience === audience ? ' selected' : ''}>${escHtml(audienceLabels[audience])}</option>`).join('')}
        </select></label>
        <label>${escHtml(i18nT('common:questPrint.navigation'))}<select name="${QUEST_PRINT_NAVIGATION_PARAM}">
            ${QUEST_PRINT_NAVIGATORS.map(value => `<option value="${value}"${navigation === value ? ' selected' : ''}>${escHtml(navigationLabels[value])}</option>`).join('')}
        </select></label>
        <label>${escHtml(i18nT('common:questPrint.textSize'))}<select name="${QUEST_PRINT_TEXT_PARAM}">
            ${QUEST_PRINT_TEXT_SIZES.map(value => `<option value="${value}"${textSize === value ? ' selected' : ''}>${escHtml(textSizeLabels[value])}</option>`).join('')}
        </select></label>
        <button type="submit">${escHtml(i18nT('common:questPrint.prepare'))}</button>
    </form>` : '';
    const today = formatDate(new Date(), { day: 'numeric', month: 'long', year: 'numeric' });

    const html = `<!DOCTYPE html>
<html lang="${locale.htmlLang}" dir="${locale.direction}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escHtml(title)} — ${escHtml(i18nT('quests:components.quests.QuestPrintable.bookTitle'))}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,600;0,700;0,900;1,600&family=Inter:wght@300;400;500;600;700&display=swap" rel="stylesheet">
<style>${buildPrintableStyles(textSize === 'large')}</style>
</head>
<body${textSize === 'large' ? ' class="large-print"' : ''}>
    <div class="toolbar no-print">
        <span class="toolbar-title">${escContent(title)}</span>
        ${formatForm}
        <button class="toolbar-btn" data-print-action>
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
            ${escHtml(i18nT('quests:components.quests.QuestPrintable.savePdf'))}
        </button>
    </div>

    <main class="sheet${format.audience === 'host' ? ' host-only' : ''}">

    ${includePlayer ? `
    <!-- ══════════ COVER ══════════ -->
    <div class="cover${coverImageUri ? ' has-cover-image' : ''}">
        ${coverImageUri ? `<div class="cover-image-backdrop" style="background-image:url('${escInline(coverImageUri)}')"></div>` : ''}
        <div class="cover-inner">
            <div class="cover-copy">
                <div class="cover-copy-panel">
                    <div class="cover-top-row">
                        <span class="cover-badge">&#10022; ${escHtml(i18nT('quests:components.quests.QuestPrintable.giftQuest'))}</span>
                        <span class="cover-brand-top">metravel.by</span>
                    </div>
                    <h1>${escContent(title)}</h1>
                    ${coverLead ? `<p class="cover-lead">${escContent(coverLead)}</p>` : ''}
                    <div class="cover-meta">
                        <span class="cover-meta-chip">&#9673; ${escHtml(translatePlural('quests:components.quests.QuestPrintable.stepsCount', steps.length))}</span>
                        <span class="cover-meta-chip">&#9654; ${escHtml(i18nT('quests:components.quests.QuestPrintable.cityAdventure'))}</span>
                        <span class="cover-meta-chip">${today}</span>
                    </div>
                    <div class="cover-accent-line"></div>
                    <div class="cover-bottom">
                        <div class="cover-for-block">
                            <div class="cover-for-label">${escHtml(i18nT('quests:components.quests.QuestPrintable.recipient'))}</div>
                            <span class="cover-for-line"></span>
                            <span class="cover-for-line"></span>
                        </div>
                    </div>
                </div>
            </div>
            <div class="cover-side">
                <div class="cover-stamp">${escHtml(i18nT('quests:components.quests.QuestPrintable.collectorEditionLine1'))}<br>${escHtml(i18nT('quests:components.quests.QuestPrintable.collectorEditionLine2'))}</div>
                ${siteQr ? `
                <div class="cover-qr-block">
                    <img src="${siteQr}" width="${QR_SITE}" height="${QR_SITE}" alt="${escInline(i18nT('quests:components.quests.QuestPrintable.questQrAlt'))}">
                    <span class="cover-qr-label">${escHtml(i18nT('quests:components.quests.QuestPrintable.openOnline'))}</span>
                </div>
                ` : ''}
            </div>
        </div>
    </div>

    <!-- ══════════ INTRO ══════════ -->
    ${intro ? `
    <div class="intro-section">
        <div class="intro-bar"></div>
        <div class="intro-content">
            <h2>${escHtml(i18nT('quests:components.quests.QuestPrintable.howToComplete'))}</h2>
            <p>${escContent(intro.story)}</p>
            <p class="intro-note">${escHtml(i18nT('quests:components.quests.QuestPrintable.introNote'))}</p>
        </div>
    </div>
    ` : ''}

    <!-- ══════════ MAP ══════════ -->
    ${validSteps.length > 0 ? `
    <div class="map-section">
        <div class="section-label">
            <span class="section-label-text">${escHtml(i18nT('quests:components.quests.QuestPrintable.routeMap'))}</span>
            <span class="section-label-line"></span>
        </div>
        ${mapHtml}
        <div class="map-table-wrap">
        <table class="map-route-table">
            <thead>
                <tr>
                    <th class="num-cell">#</th>
                    <th>${escHtml(i18nT('quests:components.quests.QuestPrintable.location'))}</th>
                    <th>${escHtml(i18nT('quests:components.quests.QuestPrintable.coordinates'))}</th>
                </tr>
            </thead>
            <tbody>
                ${validSteps.map((s, i) => `
                <tr>
                    <td class="num-cell">${i + 1}</td>
                    <td>${escContent(s.location)}</td>
                    <td class="mono">${s.lat.toFixed(5)}, ${s.lng.toFixed(5)}</td>
                </tr>`).join('')}
            </tbody>
        </table>
        </div>
    </div>
    ` : ''}

    <!-- ══════════ STEPS ══════════ -->
    <div class="section-label" style="margin-bottom: 20px;">
        <span class="section-label-text">${escHtml(i18nT('quests:components.quests.QuestPrintable.stepsSection'))}</span>
        <span class="section-label-line"></span>
    </div>
    ${stepsHtml}

    <!-- ══════════ FINALE + DIPLOMA ══════════ -->
    <div class="diploma-page">
        ${finaleText && format.audience === 'combined' ? `
        <div class="finale-block">
            <div class="section-label">
                <span class="section-label-text">${escHtml(i18nT('quests:components.quests.QuestPrintable.finaleTitle'))}</span>
                <span class="section-label-line"></span>
            </div>
            <p class="finale-text">${escContent(finaleText)}</p>
            <p class="finale-spoiler-note">${escHtml(i18nT('quests:components.quests.QuestPrintable.finaleSpoilerNote'))}</p>
        </div>
        ` : ''}
        <div class="diploma">
            <div class="diploma-frame">
                <span class="diploma-badge">&#10022;</span>
                <div class="diploma-brand">metravel.by</div>
                <h2 class="diploma-title">${escHtml(i18nT('quests:components.quests.QuestPrintable.diplomaTitle'))}</h2>
                <p class="diploma-subtitle">${escHtml(i18nT('quests:components.quests.QuestPrintable.diplomaSubtitle'))}</p>
                <p class="diploma-quest-name">&#171;${escContent(title)}&#187;</p>
                <div class="diploma-field">
                    <span class="diploma-field-label">${escHtml(i18nT('quests:components.quests.QuestPrintable.diplomaName'))}</span>
                    <span class="diploma-field-line"></span>
                </div>
                <div class="diploma-field-row">
                    <div class="diploma-field">
                        <span class="diploma-field-label">${escHtml(i18nT('quests:components.quests.QuestPrintable.diplomaDate'))}</span>
                        <span class="diploma-field-line"></span>
                    </div>
                    <div class="diploma-field">
                        <span class="diploma-field-label">${escHtml(i18nT('quests:components.quests.QuestPrintable.diplomaLeader'))}</span>
                        <span class="diploma-field-line"></span>
                    </div>
                </div>
                <p class="diploma-footer">${escHtml(i18nT('quests:components.quests.QuestPrintable.diplomaFooter'))}</p>
            </div>
        </div>
    </div>

    ` : ''}
    ${includeLeader ? `
    <!-- ══════════ LEADER ANSWERS ══════════ -->
    <div class="leader-page">
        ${format.audience === 'host' ? `<h1>${escContent(title)}</h1>` : ''}
        <div class="leader-frame">
            <div class="leader-header">
                <span class="leader-scissors">&#9986;</span>
                <h2 class="leader-title">${escHtml(i18nT('quests:components.quests.QuestPrintable.leaderTitle'))}</h2>
            </div>
            <p class="leader-note">${escHtml(leaderNote)}</p>
            <table class="leader-table">
                <thead>
                    <tr>
                        <th class="num-cell">#</th>
                        <th>${escHtml(i18nT('quests:components.quests.QuestPrintable.leaderStepCol'))}</th>
                        <th>${escHtml(i18nT('quests:components.quests.QuestPrintable.leaderAnswerCol'))}</th>
                    </tr>
                </thead>
                <tbody>
                    ${steps.map((s, i) => `
                    <tr>
                        <td class="num-cell">${i + 1}</td>
                        <td>${escContent(s.title)}</td>
                        <td class="leader-answer">${leaderAnswer(s)}</td>
                    </tr>`).join('')}
                </tbody>
            </table>
        </div>
    </div>

    ` : ''}
    <!-- ══════════ FOOTER ══════════ -->
    <div class="doc-footer">
        <div class="doc-footer-row">
            <span class="doc-footer-brand">metravel.by</span>
            <span class="doc-footer-dot"></span>
            <span>${escContent(title)}</span>
            <span class="doc-footer-dot"></span>
            <span>${today}</span>
        </div>
        <span class="doc-footer-tagline">${escHtml(i18nT('quests:components.quests.QuestPrintable.footerTagline'))}</span>
    </div>

    </main>
</body>
</html>`;

    return html;
}
