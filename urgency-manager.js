// ============================================================================
// MOTOR DE TESTE A/B/C + CONTADOR SINCRONIZADO (CDMX) + PROGRESSO REAL
// Depende de window.CORAZONES_CAMPAIGN_CONFIG (campaign-config.js)
// ============================================================================

(function (global) {
    'use strict';

    const DEFAULT_PERSISTENCE_DAYS = 30;
    const CDMX_OFFSET = '-06:00'; // México aboliu horário de verão em out/2022 (UTC-6 fixo)

    let _countdownTimer = null;
    let _activeVariant = null;
    let _isPreview = false;
    let _previewOverrides = null;
    let _liveData = null;
    let _initialized = false;

    function getConfig() {
        return global.CORAZONES_CAMPAIGN_CONFIG || null;
    }

    function getValidVariantKeys(config) {
        if (!config || !config.variants) return [];
        return Object.keys(config.variants).filter(function (k) {
            return config.variants[k] && Number(config.variants[k].weight) > 0;
        });
    }

    function secureRandom() {
        try {
            if (global.crypto && typeof global.crypto.getRandomValues === 'function') {
                const buf = new Uint32Array(1);
                global.crypto.getRandomValues(buf);
                return buf[0] / 4294967296;
            }
        } catch (_) {}
        return Math.random();
    }

    function pickWeightedVariant(config) {
        const keys = getValidVariantKeys(config);
        if (!keys.length) return 'A';

        let totalWeight = 0;
        for (let i = 0; i < keys.length; i++) {
            totalWeight += Number(config.variants[keys[i]].weight) || 0;
        }
        if (totalWeight <= 0) return keys[0];

        const roll = secureRandom() * totalWeight;
        let cumulative = 0;
        for (let i = 0; i < keys.length; i++) {
            cumulative += Number(config.variants[keys[i]].weight) || 0;
            if (roll < cumulative) return keys[i];
        }
        return keys[keys.length - 1];
    }

    function readCookie(name) {
        try {
            const prefix = name + '=';
            const parts = (document.cookie || '').split(';');
            for (let i = 0; i < parts.length; i++) {
                const c = parts[i].trim();
                if (c.indexOf(prefix) === 0) {
                    return decodeURIComponent(c.slice(prefix.length));
                }
            }
        } catch (_) {}
        return null;
    }

    function writeCookie(name, value, days) {
        try {
            const maxAge = Math.floor(days * 24 * 60 * 60);
            document.cookie = name + '=' + encodeURIComponent(value) + '; max-age=' + maxAge + '; path=/; SameSite=Lax';
        } catch (_) {}
    }

    function clearCookie(name) {
        try {
            document.cookie = name + '=; max-age=0; path=/; SameSite=Lax';
        } catch (_) {}
    }

    function readPersistedVariant(config, validKeys) {
        const now = Date.now();

        // 1. localStorage (com validade de 30 dias)
        try {
            const raw = global.localStorage.getItem(config.storageKey || 'cp_urgency_variant_v1');
            if (raw) {
                const parsed = JSON.parse(raw);
                if (parsed && parsed.variant && validKeys.indexOf(parsed.variant) !== -1 && parsed.expiresAt && parsed.expiresAt > now) {
                    return parsed.variant;
                }
            }
        } catch (_) {}

        // 2. Fallback por cookie (30 dias)
        const cookieVal = readCookie(config.cookieName || 'cp_urgency_variant');
        if (cookieVal && validKeys.indexOf(cookieVal) !== -1) {
            persistVariant(config, cookieVal);
            return cookieVal;
        }

        return null;
    }

    function persistVariant(config, variant) {
        const days = Number(config.persistenceDays) || DEFAULT_PERSISTENCE_DAYS;
        const expiresAt = Date.now() + days * 24 * 60 * 60 * 1000;

        try {
            global.localStorage.setItem(
                config.storageKey || 'cp_urgency_variant_v1',
                JSON.stringify({
                    variant: variant,
                    experimentId: config.experimentId || 'urgency_copy_abc_v1',
                    assignedAt: Date.now(),
                    expiresAt: expiresAt,
                })
            );
        } catch (_) {}

        writeCookie(config.cookieName || 'cp_urgency_variant', variant, days);
    }

    function readPreviewParams(config, validKeys) {
        try {
            const params = new URLSearchParams(global.location.search || '');
            const paramName = (config && config.previewParam) || 'preview_variant';
            const rawVar = params.get(paramName);
            const rawState = params.get('preview_state');
            const rawGoal = params.get('preview_goal');
            const rawRaised = params.get('preview_raised');
            const rawEnd = params.get('preview_end');

            const hasPreview = Boolean(rawVar || rawState || rawGoal || rawRaised || rawEnd);
            if (!hasPreview) return null;

            let variant = null;
            if (rawVar) {
                const upper = rawVar.trim().toUpperCase();
                if (validKeys.indexOf(upper) !== -1) {
                    variant = upper;
                }
            }

            const overrides = {};
            if (rawGoal !== null && rawGoal !== '' && isFinite(Number(rawGoal))) {
                overrides.goalAmountMXN = Number(rawGoal);
            }
            if (rawRaised !== null && rawRaised !== '' && isFinite(Number(rawRaised))) {
                overrides.raisedAmountMXN = Number(rawRaised);
            }
            if (rawEnd) {
                overrides.endDateCDMX = rawEnd.trim();
            }
            if (rawState) {
                const st = rawState.trim().toLowerCase();
                if (st === 'goal_reached') overrides.forceState = 'goal_reached';
                if (st === 'ended') overrides.forceState = 'ended';
            }

            return { variant: variant, overrides: overrides };
        } catch (_) {
            return null;
        }
    }

    function resolveVariant() {
        if (_activeVariant) return _activeVariant;

        const config = getConfig();
        const validKeys = getValidVariantKeys(config);
        const preview = readPreviewParams(config, validKeys);

        if (preview) {
            _isPreview = true;
            _previewOverrides = preview.overrides;
            // Não grava nem altera localStorage/cookie no modo preview
            _activeVariant = preview.variant || readPersistedVariant(config, validKeys) || validKeys[0] || 'A';
            return _activeVariant;
        }

        _isPreview = false;
        _previewOverrides = null;

        let assigned = readPersistedVariant(config, validKeys);
        if (!assigned) {
            assigned = pickWeightedVariant(config);
            persistVariant(config, assigned);
        }

        _activeVariant = assigned;
        return _activeVariant;
    }

    // Interpreta datas no horário da Cidade do México (UTC-6)
    function parseCDMXDate(dateStr) {
        if (!dateStr || typeof dateStr !== 'string') return null;
        let normalized = dateStr.trim().replace(' ', 'T');
        // Se não tiver offset/Z explícito, aplica horário fixo da Cidade do México (-06:00)
        if (!/(Z|[+-]\d{2}:\d{2})$/i.test(normalized)) {
            normalized += CDMX_OFFSET;
        }
        const ms = Date.parse(normalized);
        return isNaN(ms) ? null : ms;
    }

    function formatMXN(amount) {
        const num = Number(amount);
        if (!isFinite(num)) return '';
        const isInt = Math.abs(num - Math.round(num)) < 0.005;
        return '$' + num.toLocaleString('es-MX', {
            minimumFractionDigits: isInt ? 0 : 2,
            maximumFractionDigits: isInt ? 0 : 2,
        }) + ' MXN';
    }

    function formatCountdown(diffMs) {
        const totalSec = Math.max(0, Math.floor(diffMs / 1000));
        const days = Math.floor(totalSec / 86400);
        const hours = Math.floor((totalSec % 86400) / 3600);
        const mins = Math.floor((totalSec % 3600) / 60);
        const secs = totalSec % 60;

        const pad = function (n) {
            return n < 10 ? '0' + n : String(n);
        };

        if (days > 0) {
            return days + 'd ' + pad(hours) + 'h ' + pad(mins) + 'm ' + pad(secs) + 's restantes';
        }
        return hours + 'h ' + pad(mins) + 'm ' + pad(secs) + 's restantes';
    }

    function getEffectiveCampaignData() {
        const config = getConfig() || {};
        const base = config.campaign || {};
        const live = _liveData || {};
        const prev = _previewOverrides || {};

        const goal = prev.goalAmountMXN !== undefined ? prev.goalAmountMXN
            : (live.goalAmountMXN !== undefined ? live.goalAmountMXN : base.goalAmountMXN);
        const raised = prev.raisedAmountMXN !== undefined ? prev.raisedAmountMXN
            : (live.raisedAmountMXN !== undefined ? live.raisedAmountMXN : base.raisedAmountMXN);
        const endDateCDMX = prev.endDateCDMX !== undefined ? prev.endDateCDMX
            : (live.endDateCDMX !== undefined ? live.endDateCDMX : base.endDateCDMX);

        const hasValidGoal = typeof goal === 'number' && isFinite(goal) && goal > 0;
        const hasValidRaised = typeof raised === 'number' && isFinite(raised) && raised >= 0;
        const hasFinancialData = hasValidGoal && hasValidRaised;

        const remainingAmount = hasFinancialData ? Math.max(0, goal - raised) : null;
        const rawPercent = hasFinancialData ? (raised / goal) * 100 : null;
        const percent = hasFinancialData ? Math.min(100, Math.max(0, rawPercent)) : null;

        const endTimestampMs = parseCDMXDate(endDateCDMX);
        const hasEndDate = endTimestampMs !== null;
        const now = Date.now();

        let status = 'awaiting_data';
        if (prev.forceState === 'goal_reached') {
            status = 'goal_reached';
        } else if (prev.forceState === 'ended') {
            status = 'ended';
        } else if (hasFinancialData && remainingAmount <= 0) {
            status = 'goal_reached';
        } else if (hasEndDate && now >= endTimestampMs) {
            status = 'ended';
        } else if (hasFinancialData || hasEndDate) {
            status = 'active';
        }

        return {
            status: status,
            goalAmountMXN: hasValidGoal ? goal : null,
            raisedAmountMXN: hasValidRaised ? raised : null,
            remainingAmountMXN: remainingAmount,
            percent: percent,
            hasFinancialData: hasFinancialData,
            endDateCDMX: endDateCDMX,
            endTimestampMs: endTimestampMs,
            hasEndDate: hasEndDate,
        };
    }

    function escapeHtml(str) {
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function renderHeadline(headlineEl, variantObj, data, statusMessages) {
        if (!headlineEl) return;

        if (data.status === 'goal_reached') {
            headlineEl.textContent = statusMessages.goalReached;
            return;
        }

        if (data.status === 'ended') {
            headlineEl.textContent = statusMessages.campaignEnded;
            return;
        }

        if (data.hasFinancialData && data.remainingAmountMXN !== null) {
            const formatted = formatMXN(data.remainingAmountMXN);
            const safeTemplate = escapeHtml(variantObj.template || '');
            headlineEl.innerHTML = safeTemplate.replace(
                '{MONTO}',
                '<strong id="urgency-amount">' + escapeHtml(formatted) + '</strong>'
            );
            return;
        }

        headlineEl.textContent = variantObj.fallbackNoAmount || '';
    }

    function stopCountdown() {
        if (_countdownTimer) {
            clearInterval(_countdownTimer);
            _countdownTimer = null;
        }
    }

    function render() {
        const config = getConfig();
        if (!config) return;

        const variantKey = resolveVariant();
        const variantObj = (config.variants && config.variants[variantKey]) || {};
        const statusMessages = config.statusMessages || {};
        const data = getEffectiveCampaignData();

        const barEl = document.getElementById('urgency-bar');
        const headlineEl = document.getElementById('urgency-headline');
        const subEl = document.getElementById('urgency-sub');
        const percentEl = document.getElementById('urgency-percent');
        const sepEl = document.getElementById('urgency-sep');
        const countdownEl = document.getElementById('urgency-countdown');
        const progressContainer = document.getElementById('urgency-progress-container');
        const fillEl = document.getElementById('urgency-fill');

        if (!barEl || !headlineEl) return;

        barEl.setAttribute('data-ab-variant', variantKey);
        barEl.setAttribute('data-campaign-status', data.status);
        if (_isPreview) {
            barEl.setAttribute('data-ab-preview', 'true');
        } else {
            barEl.removeAttribute('data-ab-preview');
        }

        renderHeadline(headlineEl, variantObj, data, statusMessages);
        stopCountdown();

        // Barra de progresso + percentual real
        const showPercent = data.status === 'goal_reached' || data.hasFinancialData;
        const effectivePercent = data.status === 'goal_reached' ? 100 : (data.hasFinancialData ? data.percent : 0);

        if (progressContainer && fillEl) {
            if (showPercent) {
                progressContainer.style.display = '';
                fillEl.style.width = effectivePercent.toFixed(1) + '%';
            } else {
                progressContainer.style.display = 'none';
                fillEl.style.width = '0%';
            }
        }

        if (percentEl) {
            if (showPercent) {
                percentEl.textContent = Math.round(effectivePercent) + '%';
                percentEl.style.display = '';
            } else {
                percentEl.textContent = '';
                percentEl.style.display = 'none';
            }
        }

        // Contador regressivo sincronizado (horário CDMX) ou status final
        let showCountdown = false;
        if (countdownEl) {
            if (data.status === 'goal_reached') {
                countdownEl.textContent = statusMessages.goalReachedSub || 'Meta alcanzada';
                countdownEl.style.display = '';
                showCountdown = true;
            } else if (data.status === 'ended') {
                countdownEl.textContent = statusMessages.campaignEndedSub || 'Campaña finalizada';
                countdownEl.style.display = '';
                showCountdown = true;
            } else if (data.hasEndDate) {
                const tick = function () {
                    const diff = data.endTimestampMs - Date.now();
                    if (diff <= 0) {
                        stopCountdown();
                        render();
                        return;
                    }
                    countdownEl.textContent = formatCountdown(diff);
                };
                countdownEl.style.display = '';
                showCountdown = true;
                tick();
                _countdownTimer = setInterval(tick, 1000);
            } else {
                countdownEl.textContent = '';
                countdownEl.style.display = 'none';
            }
        }

        if (sepEl) {
            sepEl.style.display = (showPercent && showCountdown) ? '' : 'none';
        }
        if (subEl) {
            subEl.style.display = (showPercent || showCountdown) ? '' : 'none';
        }
    }

    function fetchLiveDataIfConfigured() {
        const config = getConfig();
        const endpoint = config && config.campaign && config.campaign.liveDataEndpoint;
        if (!endpoint || _previewOverrides) return;

        fetch(endpoint, { cache: 'no-store' })
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(function (payload) {
                if (!payload || typeof payload !== 'object') return;
                _liveData = payload;
                render();
            })
            .catch(function (err) {
                console.warn('[CorazonesCampaign] No se pudo consultar liveDataEndpoint:', err);
            });
    }

    function init() {
        resolveVariant();
        render();

        if (!_initialized) {
            _initialized = true;
            fetchLiveDataIfConfigured();

            // Re-sincroniza ao voltar para a aba em dispositivos móveis
            document.addEventListener('visibilitychange', function () {
                if (!document.hidden) {
                    render();
                }
            });
        }
    }

    function preview(variantKey, overrides) {
        const config = getConfig();
        const validKeys = getValidVariantKeys(config);
        const upper = String(variantKey || '').trim().toUpperCase();
        if (validKeys.indexOf(upper) === -1) {
            console.warn('[CorazonesCampaign] Variante inválida. Usa:', validKeys.join(', '));
            return null;
        }
        _isPreview = true;
        _activeVariant = upper;
        _previewOverrides = overrides || _previewOverrides;
        render();
        return getState();
    }

    function resetAssignment() {
        const config = getConfig() || {};
        try {
            global.localStorage.removeItem(config.storageKey || 'cp_urgency_variant_v1');
        } catch (_) {}
        clearCookie(config.cookieName || 'cp_urgency_variant');
        _activeVariant = null;
        _isPreview = false;
        _previewOverrides = null;
        render();
        return getState();
    }

    function getState() {
        const config = getConfig() || {};
        return {
            experimentId: config.experimentId || 'urgency_copy_abc_v1',
            variant: resolveVariant(),
            isPreview: _isPreview,
            campaign: getEffectiveCampaignData(),
        };
    }

    // Resolve variante imediatamente no <head> para evitar qualquer piscada
    // e para que o Meta Pixel já saiba se está em modo preview.
    resolveVariant();

    global.CorazonesCampaign = {
        init: init,
        getVariant: function () { return resolveVariant(); },
        getExperimentId: function () {
            const c = getConfig();
            return (c && c.experimentId) || 'urgency_copy_abc_v1';
        },
        isPreview: function () { return _isPreview; },
        getState: getState,
        preview: preview,
        resetAssignment: resetAssignment,
        // Helpers exportados para testes automatizados
        _internals: {
            pickWeightedVariant: pickWeightedVariant,
            parseCDMXDate: parseCDMXDate,
            formatMXN: formatMXN,
            formatCountdown: formatCountdown,
        },
    };
})(window);
