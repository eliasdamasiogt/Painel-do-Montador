// Avisos no celular (notificação push) — resumo diário às 8h.
import { supabase } from './supabase.js';

const VAPID = 'BD-7OyMnZsZG0gBq9zAfmQCKA8xf6itqEuI_uFozOl0k2F8Tj_DYfr-jEjLXHJ81Lel2KLIQ4k3EuzkR0YWzI1I';
const b64 = (s) => { const p = '='.repeat((4 - s.length % 4) % 4), r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(r, (c) => c.charCodeAt(0)); };
const suporta = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const ios = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
const instalado = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

async function reg() { return navigator.serviceWorker.register('/sw.js'); }
async function sub() { if (!suporta()) return null; try { const r = await navigator.serviceWorker.getRegistration('/sw.js'); return r ? await r.pushManager.getSubscription() : null; } catch (e) { return null; } }

export function caixa() { return '<div class="card stack" id="avisos-box"><span class="muted small">Verificando...</span></div>'; }

export async function pintar(ctx) {
  const box = document.getElementById('avisos-box'); if (!box) return;
  let h;
  if (!suporta()) h = '<span class="muted small">Este navegador não permite avisos. ' + (ios() ? 'No iPhone, abra o app pelo ícone da tela de início (Compartilhar › Adicionar à Tela de Início).' : '') + '</span>';
  else if (ios() && !instalado()) h = '<span class="muted small">No iPhone, os avisos só funcionam com o app instalado: toque em Compartilhar › Adicionar à Tela de Início, abra pelo ícone e volte aqui.</span>';
  else if (Notification.permission === 'denied') h = '<span class="muted small">Os avisos estão bloqueados neste aparelho. Libere nas configurações do navegador ou do app e volte aqui.</span>';
  else {
    const s = await sub();
    h = s ? '<div class="row" style="justify-content:space-between;flex-wrap:nowrap"><b>Avisos ativados</b><span class="pill done">ligado</span></div><div class="row"><button class="btn sm" data-a="av-test">Enviar teste</button><button class="btn ghost sm" data-a="av-off">Desligar</button></div>'
      : '<button class="btn sm" data-a="av-on">Ativar avisos neste aparelho</button>';
  }
  box.innerHTML = h + '<p class="small muted" style="margin:0">Todo dia às 8h você recebe um resumo: serviço de hoje e de amanhã, contatos de clientes do funil e contas a pagar ou receber que venceram.</p>';
}

export async function click(a, t, ctx) {
  if (a !== 'av-on' && a !== 'av-off' && a !== 'av-test') return false;
  t.disabled = true;
  try {
    if (a === 'av-on') {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') { ctx.toast('Sem permissão para avisos'); }
      else {
        const r = await reg(); await navigator.serviceWorker.ready;
        let s = await r.pushManager.getSubscription();
        if (!s) s = await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(VAPID) });
        const j = s.toJSON();
        const { error } = await supabase.from('push_subscriptions').upsert({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth }, { onConflict: 'endpoint' });
        if (error) throw error;
        ctx.toast('Avisos ativados. Toque em "Enviar teste".');
      }
    } else if (a === 'av-off') {
      const s = await sub();
      if (s) { await supabase.from('push_subscriptions').delete().eq('endpoint', s.endpoint); await s.unsubscribe(); }
      ctx.toast('Avisos desligados');
    } else {
      const { data, error } = await supabase.functions.invoke('enviar-avisos', { body: {} });
      if (error) throw error;
      ctx.toast(data && data.enviados ? 'Teste enviado. Já deve chegar.' : 'Nenhum aparelho recebeu. Desligue e ative de novo.');
    }
  } catch (e) { ctx.toast('Não consegui completar. Tente de novo.'); }
  await pintar(ctx); return true;
}
