import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { db, files, useData, useKind, useMe, useMembers, type FileRef, type Item } from '../lib/data';
import { channelOf } from '../lib/notifyCore';
import { useNotifState } from '../lib/notifications';
import type { CommentData, EventData } from '../lib/types';
import { Avatar } from '../components/Avatar';
import { confirmDialog, Empty, FileButton, ModHeader, run, Thumb, toast, useFileUrl } from '../components/ui';

export interface MessageData { channel: string; body?: string; attachments?: FileRef[]; voice?: FileRef & { duration?: number }; reactions?: Record<string, string[]> }
const EMOJIS = ['👍', '❤️', '😂', '🎉', '😮'];
const dmKey = (a: string, b: string) => `dm:${[a, b].sort().join(':')}`;

interface Conv { id: string; title: string; sub: string; last?: string; private: boolean; members?: string[] }

export default function MessagesPage() {
  const me = useMe();
  const members = useMembers();
  const items = useData((s) => s.items);
  const events = useKind<EventData>('event');
  const [params, setParams] = useSearchParams();
  const current = params.get('c') ?? 'general';
  const { state, patch } = useNotifState();

  const all = useMemo(() => Object.values(items).filter((i) => i.kind === 'message' || (i.kind === 'comment' && i.parent_id)), [items]);
  const convs: Conv[] = useMemo(() => {
    const last = (ch: string) => all.filter((m) => channelOf(m) === ch).sort((a, b) => (a.created_at < b.created_at ? 1 : -1))[0]?.created_at;
    const list: Conv[] = [{ id: 'general', title: 'Conversation générale', sub: 'Tout le foyer', last: last('general'), private: false }];
    members.filter((m) => m.id !== me.id).forEach((m) => list.push({ id: dmKey(me.id, m.id), title: m.name, sub: 'Conversation privée', last: last(dmKey(me.id, m.id)), private: true, members: [me.id, m.id] }));
    const evIds = new Set(all.filter((m) => m.kind === 'comment').map((m) => m.parent_id!));
    events.filter((e) => evIds.has(e.id) || current === `event:${e.id}`)
      .forEach((e) => list.push({ id: `event:${e.id}`, title: e.data.title, sub: 'Discussion d’événement', last: last(`event:${e.id}`), private: false }));
    return list;
  }, [all, members, me.id, events, current]);
  const conv = convs.find((c) => c.id === current) ?? convs[0];
  const unread = (c: Conv) => all.filter((m) => channelOf(m) === c.id && m.owner_id !== me.id && m.created_at > (state.lastSeen[c.id] ?? '')).length;

  // marque la conversation ouverte comme lue
  const thread = all.filter((m) => channelOf(m) === conv.id).sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
  const lastAt = thread.at(-1)?.created_at;
  useEffect(() => {
    if (lastAt && lastAt > (state.lastSeen[conv.id] ?? '')) patch((s) => ({ lastSeen: { ...s.lastSeen, [conv.id]: new Date().toISOString() } }));
  }, [conv.id, lastAt]); // eslint-disable-line react-hooks/exhaustive-deps

  // ouvre la conversation sur les derniers messages, et y reste quand un nouveau arrive
  const msgsRef = useRef<HTMLDivElement>(null);
  const lastId = thread.at(-1)?.id;
  useEffect(() => {
    const el = msgsRef.current; if (!el) return;
    el.scrollTop = el.scrollHeight;
    const t = setTimeout(() => { el.scrollTop = el.scrollHeight; }, 350); // après le chargement des photos
    return () => clearTimeout(t);
  }, [conv.id, lastId, params.get('c')]);

  // la conversation tient pile dans l'écran (zone d'écriture toujours visible, au-dessus de la barre du bas)
  const chatRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = chatRef.current; if (!el) return;
    const fit = () => {
      const r = el.getBoundingClientRect();
      const vh = window.visualViewport?.height ?? innerHeight;
      let bottom = vh - 12;
      const tab = document.querySelector('.tabbar');
      if (tab) { const tr = tab.getBoundingClientRect(); const cs = getComputedStyle(tab);
        if (cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity > 0.1 && tr.height > 0 && tr.top < vh) bottom = Math.min(bottom, tr.top - 10); }
      // tout parent qui coupe (overflow) limite aussi la hauteur
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const cs = getComputedStyle(p);
        if (/(hidden|auto|scroll|clip)/.test(cs.overflowY)) {
          const pr = p.getBoundingClientRect();
          if (pr.height > 0) bottom = Math.min(bottom, pr.bottom - parseFloat(cs.paddingBottom || '0') - 4);
        }
      }
      el.style.height = `${Math.max(260, Math.floor(bottom - r.top))}px`;
    };
    fit();
    const t = [setTimeout(fit, 400), setTimeout(fit, 900), setTimeout(fit, 1600), setTimeout(fit, 2600)];
    addEventListener('resize', fit);
    window.visualViewport?.addEventListener('resize', fit);
    const ro = new ResizeObserver(fit); if (el.parentElement) ro.observe(el.parentElement);
    return () => { t.forEach(clearTimeout); removeEventListener('resize', fit); window.visualViewport?.removeEventListener('resize', fit); ro.disconnect(); };
  }, [params.get('c')]);

  const muted = state.muted.includes(conv.id);
  return (
    <div className={`mod ${params.get('c') ? 'mod--thread' : ''}`}>
      <ModHeader eyebrow="Hall" title="Messages" lead="Conversation du foyer, échanges privés et discussions liées aux événements." />
      <div ref={chatRef} className={`chat card ${params.get('c') ? 'is-thread' : ''}`}>
        <aside className="chat__list">
          {convs.map((c) => {
            const n = unread(c);
            return (
              <button key={c.id} className={`chat__conv ${c.id === conv.id ? 'is-on' : ''}`} onClick={() => setParams({ c: c.id })}>
                <span className="chat__ico">{c.id === 'general' ? '⌂' : c.id.startsWith('dm') ? '✉' : '◷'}</span>
                <span className="li__main"><strong>{c.title}</strong><small>{c.sub}{c.last ? ' · ' + new Date(c.last).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) : ''}</small></span>
                {n > 0 && <span className="fab-badge" style={{ position: 'static' }}>{n}</span>}
              </button>
            );
          })}
          {members.length < 2 && <p className="muted" style={{ padding: 12, fontSize: '0.8rem' }}>Invitez votre partenaire (Réglages → Maison partagée) pour discuter en privé.</p>}
        </aside>
        <section className="chat__thread">
          <header className="chat__head">
            <button className="icon-btn chat__back" onClick={() => setParams({})} aria-label="Retour">‹</button>
            <div className="li__main"><strong>{conv.title}</strong><small>{conv.private ? 'Visible uniquement par vous deux' : conv.sub}</small></div>
            <button className="btn btn-sm" onClick={() => patch((s) => ({ muted: muted ? s.muted.filter((x) => x !== conv.id) : [...s.muted, conv.id] }))}>{muted ? '🔕 Muet' : '🔔 Notifications'}</button>
          </header>
          <div className="chat__msgs scroll-y" ref={msgsRef}>
            {thread.map((m, i) => <Bubble key={m.id} m={m} prev={thread[i - 1]} />)}
            {!thread.length && <Empty title="Aucun message" text="Écrivez le premier message de cette conversation." />}
          </div>
          <Composer conv={conv} />
        </section>
      </div>
    </div>
  );
}

function Bubble({ m, prev }: { m: Item; prev?: Item }) {
  const me = useMe();
  const members = useMembers();
  const author = members.find((x) => x.id === m.owner_id);
  const mine = m.owner_id === me.id;
  const d = m.data as unknown as MessageData & CommentData;
  const sameAuthor = prev && prev.owner_id === m.owner_id && new Date(m.created_at).getTime() - new Date(prev.created_at).getTime() < 5 * 60000;
  const react = (e: string) => {
    const r = { ...(d.reactions ?? {}) }; const l = r[e] ?? [];
    r[e] = l.includes(me.id) ? l.filter((x) => x !== me.id) : [...l, me.id];
    run(db.update(m.id, { reactions: r }));
  };
  const [pick, setPick] = useState(false);
  return (
    <div className={`msg ${mine ? 'msg--mine' : ''} ${sameAuthor ? 'msg--cont' : ''}`}>
      {!mine && !sameAuthor && author && <Avatar user={author} size={28} />}
      <div className="msg__col">
        {!sameAuthor && <small className="msg__meta">{mine ? 'Vous' : author?.name} · {new Date(m.created_at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}</small>}
        <div className="msg__bubble" onDoubleClick={() => setPick((v) => !v)}>
          {d.body && <p>{d.body}</p>}
          {d.voice && <Voice file={d.voice} />}
          {d.attachments?.length ? <div className="thumbs">{d.attachments.map((f) => <Thumb key={f.path} file={f} size={110} />)}</div> : null}
        </div>
        <div className="msg__tools">
          {Object.entries(d.reactions ?? {}).filter(([, l]) => l.length).map(([e, l]) => <button key={e} className={`react ${l.includes(me.id) ? 'is-on' : ''}`} onClick={() => react(e)}>{e} {l.length}</button>)}
          <button className="react" onClick={() => setPick((v) => !v)} aria-label="Réagir">☺</button>
          {pick && EMOJIS.map((e) => <button key={e} className="react" onClick={() => { react(e); setPick(false); }}>{e}</button>)}
          {mine && <button className="react" onClick={async () => (await confirmDialog({ title: 'Supprimer ce message ?', confirm: 'Supprimer', danger: true })) && run(db.remove(m.id))} aria-label="Supprimer">✕</button>}
        </div>
      </div>
    </div>
  );
}

function Voice({ file }: { file: FileRef & { duration?: number } }) {
  const url = useFileUrl(file.path);
  return url ? <audio controls src={url} preload="metadata" className="voice" /> : <span className="muted">Chargement du message vocal…</span>;
}

function Composer({ conv }: { conv: Conv }) {
  const me = useMe();
  const [txt, setTxt] = useState('');
  const [att, setAtt] = useState<FileRef[]>([]);
  const [rec, setRec] = useState<{ r: MediaRecorder; start: number } | null>(null);
  const chunks = useRef<Blob[]>([]);
  const meta = conv.private ? { visibility: 'members' as const, shared_with: conv.members ?? [me.id] } : { visibility: 'household' as const };

  const send = async (extra: Partial<MessageData> = {}) => {
    if (!txt.trim() && !att.length && !extra.voice) return;
    if (conv.id.startsWith('event:')) {
      const ev = useData.getState().items[conv.id.slice(6)];
      await run(db.create<CommentData>('comment', { body: txt.trim() + (att.length ? ` (${att.length} pièce(s) jointe(s) : voir la messagerie)` : '') }, { parent_id: conv.id.slice(6), visibility: ev?.visibility, shared_with: ev?.shared_with }));
      if (att.length || extra.voice) await run(db.create<MessageData>('message', { channel: conv.id, attachments: att, ...extra }, meta));
    } else await run(db.create<MessageData>('message', { channel: conv.id, body: txt.trim() || undefined, attachments: att, ...extra }, meta));
    setTxt(''); setAtt([]);
  };

  const startRec = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const type = ['audio/webm', 'audio/mp4', 'audio/ogg'].find((t) => MediaRecorder.isTypeSupported(t)) ?? '';
      const r = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
      chunks.current = [];
      const started = Date.now();
      r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      r.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks.current, { type: r.mimeType || 'audio/webm' });
        const ext = blob.type.includes('mp4') ? 'm4a' : blob.type.includes('ogg') ? 'ogg' : 'webm';
        const f = await run(files.upload(new File([blob], `vocal-${Date.now()}.${ext}`, { type: blob.type }), 'voice'));
        if (f) await send({ voice: { ...f, duration: Math.round((Date.now() - started) / 1000) } });
      };
      r.start();
      setRec({ r, start: Date.now() });
    } catch { toast('Micro indisponible : autorisez l’accès au micro dans le navigateur.', 'err'); }
  };
  const stopRec = () => { rec?.r.stop(); setRec(null); };

  return (
    <div className="chat__composer">
      {att.length > 0 && <div className="thumbs">{att.map((f) => <Thumb key={f.path} file={f} size={56} onRemove={() => setAtt(att.filter((x) => x.path !== f.path))} />)}</div>}
      <div className="checklist__add">
        <FileButton className="icon-btn" label="＋" multiple folder="messages" onFiles={(fs) => setAtt([...att, ...fs])} />
        <input className="input" placeholder={rec ? 'Enregistrement en cours…' : 'Écrire un message…'} value={txt} disabled={!!rec} onChange={(e) => setTxt(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} />
        {txt.trim() || att.length ? <button className="btn btn-gold" onClick={() => send()}>Envoyer</button>
          : <button className={`btn ${rec ? 'btn-danger' : ''}`} onClick={rec ? stopRec : startRec} aria-label={rec ? 'Arrêter et envoyer' : 'Message vocal'}>{rec ? '■ Envoyer' : '🎙'}</button>}
      </div>
    </div>
  );
}
