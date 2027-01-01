/**
 * O Bar de Áster: abre quando o Companion chega à porta (marcador "bar"). Cardápio (as comidas da loja de poções, pelo
 * mesmo preço e pelo mesmo caminho no servidor), os rumores do dia (`barTalk.ts`) e quem está na cidade agora.
 */
import { useEffect, useMemo, useState } from 'react';
import { create } from 'zustand';
import { entryInfo, goodById, shopListing, type CityState, type CreatureDef, type ShopEntry } from '@rules';
import { useGame } from '../store';
import { usePacto } from '../pacto/pactoStore';
import { useShopConfig } from '../pacto/shopConfig';
import { usePresence } from '../net/presence';
import { socialCall, useSocial } from '../net/social';
import { Buy, useTrade } from './ShopPanel';
import { InviteIcon, canInviteTo } from './SocialPanel';
import { PlaceIcon } from './mapIcons';
import { rumorsOf } from './barTalk';

export const useBar = create<{ open: string | null }>(() => ({ open: null }));
export const openBar = (name: string) => useBar.setState({ open: name });
const close = () => useBar.setState({ open: null });

type Tab = 'cardapio' | 'rumores' | 'gente';
/** comida = o que faz efeito aos poucos (poção é na hora e fica na loja dela) */
const isFood = (e: ShopEntry) => e.ref.kind === 'loja' && !!goodById(e.ref.good)?.effect?.over;
const YUM = ['Que cheirinho bom!', 'Hum, quentinho!', 'Esse vai para a viagem!', 'Obrigado pelo lanche!'];

export function BarPanel({ creatures, regions, state }: { creatures: CreatureDef[]; regions: { slug: string; name: string }[]; state: CityState }) {
  const open = useBar((s) => s.open);
  const lumes = usePacto((s) => s.view?.lumes), simulated = usePacto((s) => s.view?.simulated), busy = usePacto((s) => s.busy);
  const [tab, setTab] = useState<Tab>('cardapio');
  const { msg, setMsg, trade } = useTrade();
  useEffect(() => { if (!open) return; setTab('cardapio'); setMsg(null); void usePacto.getState().refresh(); void useShopConfig.getState().refresh(); }, [open, setMsg]);
  useEffect(() => { if (!open) return; const k = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [open]);
  useEffect(() => close, []);
  if (!open) return null;
  const buy = async (e: ShopEntry, name: string, qty: number) => {
    if (await trade('pacto.shop.buy', { entry: e.id, qty }, `${qty > 1 ? qty + '× ' : ''}${name}`)) useGame.getState().sayBark(YUM[Math.floor(Math.random() * YUM.length)], 2600);
  };
  return (
    <div className="shop-back" role="dialog" aria-modal="true" aria-label={open} onClick={close}>
      <div className="shop framed bar-menu" onClick={(e) => e.stopPropagation()}>
        <header className="shop-head">
          <div className="shop-face bar-face" aria-hidden><PlaceIcon icon="caneca" /></div>
          <div className="shop-who">
            <h2>{open}</h2>
            <small>Dona Brasa · comida quente e conversa boa</small>
            <p className="shop-say">{state === 'destruida' ? '“O telhado aguentou e o fogão também. Entra, come alguma coisa.”' : '“Puxa um banco! Aqui a comida é quente e a notícia é fresca.”'}</p>
          </div>
          <div className="pacto-lumes" title="Lumes: a moeda de Áster e do Pacto">✧ <b>{lumes ?? '…'}</b> Lumes</div>
          <button className="close" onClick={close} aria-label="Fechar">✕</button>
        </header>
        {simulated && <p className="shop-note">Offline: compras simuladas neste aparelho, sem valor online.</p>}
        <nav className="st-tabs" aria-label="Bar">
          {([['cardapio', 'Cardápio'], ['rumores', 'Rumores'], ['gente', 'Quem está aqui']] as [Tab, string][]).map(([k, l]) => (
            <button key={k} className={tab === k ? 'on' : ''} aria-pressed={tab === k} onClick={() => { setTab(k); setMsg(null); }}>{l}</button>
          ))}
        </nav>
        {msg && <p className={'msg' + (msg.ok ? ' ok' : ' err')} role="status">{msg.text}</p>}
        <div className="shop-list">
          {tab === 'cardapio' && <Buy kind="pocoes" only={isFood} lumes={lumes ?? 0} busy={!!busy} onBuy={(e, n, q) => void buy(e, n, q)} />}
          {tab === 'rumores' && <Rumors creatures={creatures} regions={regions} state={state} />}
          {tab === 'gente' && <People />}
        </div>
      </div>
    </div>
  );
}

function Rumors({ creatures, regions, state }: { creatures: CreatureDef[]; regions: { slug: string; name: string }[]; state: CityState }) {
  const { cfg, day } = useShopConfig(), items = useGame((s) => s.items);
  const list = useMemo(() => rumorsOf({
    day, state, creatures, regions: Object.fromEntries(regions.map((r) => [r.slug, r.name])),
    market: shopListing(cfg, 'rotacao', day).map((e) => entryInfo(e, items)?.name).filter((n): n is string => !!n),
  }), [day, state, creatures, regions, cfg, items]);
  return (
    <>
      {list.map((r) => <blockquote className="bar-rumor" key={r.id}><p>{r.text}</p><footer>{r.who}</footer></blockquote>)}
      <p className="hint">Os rumores mudam à meia-noite.</p>
    </>
  );
}

function People() {
  const all = usePresence((s) => s.all), online = usePresence((s) => s.online);
  const { data, busy } = useSocial();
  if (!online) return <p className="hint">Sem conexão com os outros Companions agora.</p>;
  const here = all.filter((p) => p.map === 'cidade'), out = all.filter((p) => p.map === 'arredores').length, world = all.filter((p) => p.map === 'world').length;
  const away = [out && `${out} nos arredores`, world && `${world} no Companion World`].filter(Boolean).join(' e ');
  return (
    <>
      {!here.length && <p className="hint">Só você na cidade por enquanto.</p>}
      {here.map(({ info }) => {
        const friend = !!data?.friends.some((f) => f.id === info.id), known = friend || !!data?.known.some((f) => f.id === info.id);
        const mate = !!data?.party?.members.some((m) => m.id === info.id), asked = !!data?.partyInvitesSent.some((i) => i.to.id === info.id);
        return (
          <div key={info.id} className="shop-row bar-who">
            <span className="soc-dot" style={{ background: info.color }} aria-hidden />
            <div className="shop-info"><b>{info.name}</b><small>{mate ? 'No seu grupo' : asked ? 'Convite enviado' : friend ? 'Amizade' : known ? 'Seu Companion já conhece' : 'Ainda não se conhecem: fiquem perto para conversar'}</small></div>
            {known && data && canInviteTo(data, info.id) && <button className="soc-icon" disabled={busy} title="Chamar para o grupo" aria-label={`Chamar ${info.name} para o grupo`} onClick={() => void socialCall('social.party.invite', { to: info.id })}><InviteIcon /></button>}
          </div>
        );
      })}
      {away && <p className="hint">Fora da cidade: {away}.</p>}
    </>
  );
}

// testes no navegador (só no dev)
if (import.meta.env.DEV && typeof window !== 'undefined') (window as unknown as { __bar: unknown }).__bar = openBar;
