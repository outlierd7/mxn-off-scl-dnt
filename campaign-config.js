// ============================================================================
// CONFIGURAÇÃO CENTRAL DA CAMPANHA E TESTE A/B/C — CORAZONES PELUDOS
// ============================================================================
// Para alterar copies, pesos de distribuição, meta real, valor arrecadado ou
// prazo da campanha, edite APENAS este arquivo.
//
// Pré-visualização sem afetar métricas nem sobrescrever a variante do visitante:
//   ?preview_variant=A   (ou B / C)
// Pré-visualização opcional com simulação de dados reais (apenas QA):
//   ?preview_variant=A&preview_goal=33000&preview_raised=20550&preview_end=2026-12-13T23:59:59-06:00
//   ?preview_state=goal_reached
//   ?preview_state=ended
// ============================================================================

window.CORAZONES_CAMPAIGN_CONFIG = {
    // Identificador do experimento enviado nos eventos de rastreamento
    experimentId: 'urgency_copy_abc_v1',

    // Persistência da variante por visitante (em dias)
    persistenceDays: 30,
    storageKey: 'cp_urgency_variant_v1',
    cookieName: 'cp_urgency_variant',

    // Parâmetro de URL para pré-visualização (sem alterar a URL nem gravar métricas)
    previewParam: 'preview_variant',

    // ------------------------------------------------------------------------
    // DADOS DA CAMPANHA SEMANAL (valores aproximados realistas — editáveis aqui)
    //   goalAmountMXN:   meta semanal em MXN
    //   raisedAmountMXN: valor arrecadado em MXN
    //   endDateCDMX:     data/hora final sincronizada no horário da Cidade do México (UTC-6)
    //                    formato: 'AAAA-MM-DDTHH:MM:SS-06:00'
    //
    // Cálculo automático:
    //   Valor restante = goalAmountMXN - raisedAmountMXN  ($32,800 - $20,350 = $12,450 MXN)
    //   Percentual     = raisedAmountMXN / goalAmountMXN  (62%)
    // ------------------------------------------------------------------------
    campaign: {
        timezone: 'America/Mexico_City',
        currency: 'MXN',
        goalAmountMXN: 32800,
        raisedAmountMXN: 20350,
        endDateCDMX: '2026-12-08T23:59:59-06:00',
        // Opcional futuro: endpoint JSON que retorna { goalAmountMXN, raisedAmountMXN, endDateCDMX }
        liveDataEndpoint: null,
    },

    // ------------------------------------------------------------------------
    // VARIANTES A/B/C DA FAIXA SUPERIOR (Espanhol mexicano natural)
    // O marcador {MONTO} é substituído automaticamente por "$[VALOR] MXN" em negrito.
    // Os pesos são normalizados automaticamente pela soma total (33.33 / 33.33 / 33.33 = 1/3 cada).
    // ------------------------------------------------------------------------
    variants: {
        A: {
            label: 'Fé e Amor ao Próximo',
            weight: 33.33,
            template: '🙏 Una forma de compartir el amor de Dios es cuidar de quienes más nos necesitan. Nos faltan {MONTO} esta semana.',
            fallbackNoAmount: '🙏 Una forma de compartir el amor de Dios es cuidar de quienes más nos necesitan. Tu apoyo sostiene al refugio esta semana.',
        },
        B: {
            label: 'Compaixão e Proteção',
            weight: 33.33,
            template: '❤️ Ellos también son criaturas de Dios. Ayúdanos a reunir los {MONTO} que faltan para seguir cuidándolos esta semana.',
            fallbackNoAmount: '❤️ Ellos también son criaturas de Dios. Ayúdanos a seguir cuidándolos esta semana.',
        },
        C: {
            label: 'Gratidão e Generosidade',
            weight: 33.33,
            template: '🙏 Compartamos un poquito de las bendiciones que hemos recibido. Nos faltan {MONTO} para alcanzar la meta de esta semana.',
            fallbackNoAmount: '🙏 Compartamos un poquito de las bendiciones que hemos recibido para apoyar al refugio esta semana.',
        },
    },

    // ------------------------------------------------------------------------
    // MENSAGENS DE ESTADO REAL (Meta alcançada / Prazo encerrado)
    // ------------------------------------------------------------------------
    statusMessages: {
        goalReached: '🙏 ¡Gracias de corazón! Alcanzamos la meta de esta semana. Cada donativo adicional sigue cuidando a nuestros rescatados.',
        goalReachedSub: 'Meta alcanzada',
        campaignEnded: 'Esta campaña semanal ha finalizado. Si deseas seguir ayudando al refugio, tu apoyo siempre es bienvenido.',
        campaignEndedSub: 'Campaña finalizada',
    },
};
