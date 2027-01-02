'use client';

import {useEffect, useRef, useState, type FormEvent} from 'react';
import {getSupabase} from '../lib/supabase';
import styles from './profit.module.css';

type Withdrawal = {
  id: string;
  amount_uzs: number;
  withdrawal_date: string;
  note: string;
  actor: string | null;
};
type Snapshot = {
  net_receipts: number;
  expenses: number;
  withdrawn: number;
  count: number;
  history: Withdrawal[];
};
type PendingEntry = {id: string; amount: number; date: string; note: string};

const formatMoney = (amount: number) => new Intl.NumberFormat('ru-RU').format(amount) + ' сум';
const today = () => new Intl.DateTimeFormat('sv-SE', {timeZone: 'Asia/Tashkent'}).format(new Date());
const pageSize = 25;

function readPending(key: string): PendingEntry | null {
  try {
    const entry = JSON.parse(sessionStorage.getItem(key) || 'null');
    if (entry && typeof entry.id === 'string' && Number.isSafeInteger(entry.amount) &&
        typeof entry.date === 'string' && typeof entry.note === 'string') return entry;
  } catch { /* Storage can be unavailable in private browsing. */ }
  return null;
}

export default function ProfitPanel({userId}: {userId: string}) {
  const storageKey = 'dbs:profit:pending:' + userId;
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  const [loadError, setLoadError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [formError, setFormError] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const pending = useRef<PendingEntry | null>(null);

  useEffect(() => {
    const previous = readPending(storageKey);
    pending.current = previous;
    if (previous) {
      setAmount(String(previous.amount)); setDate(previous.date); setNote(previous.note);
      setFeedback('Проверьте историю. Повторная отправка этой записи учтёт снятие один раз.');
    }
  }, [storageKey]);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoadError('');
      setSnapshot(null);
      try {
        const db = getSupabase();
        if (!db) throw new Error('Нет подключения к базе.');
        const {data, error} = await db.rpc('owner_profit_snapshot', {p_offset: offset});
        if (error || !data) throw new Error(error?.message || 'Нет доступа к разделу.');
        if (active) setSnapshot(data as Snapshot);
      } catch (error) {
        if (active) setLoadError(error instanceof Error ? error.message : 'Не удалось загрузить прибыль.');
      }
    }
    void load();
    return () => { active = false; };
  }, [offset, revision]);

  const profit = snapshot ? snapshot.net_receipts - snapshot.expenses : 0;
  const available = snapshot ? Math.max(0, profit - snapshot.withdrawn) : 0;

  async function record(event: FormEvent) {
    event.preventDefault();
    if (submitting.current || !snapshot) return;
    const value = Number(amount);
    const memo = note.trim();
    setFormError(''); setFeedback('');
    if (!Number.isSafeInteger(value) || value <= 0 || !date || date > today()) {
      setFormError('Укажите положительную сумму в целых сумах и дату до сегодняшней включительно.');
      return;
    }
    const last = pending.current;
    const retry = last && last.amount === value && last.date === date && last.note === memo;
    if (!retry && value > available) {
      setFormError('Сумма снятия больше доступной прибыли.');
      return;
    }
    submitting.current = true; setSaving(true);
    try {
      const db = getSupabase();
      if (!db) throw new Error('Нет подключения к базе.');
      const entry = retry ? last : {id: crypto.randomUUID(), amount: value, date, note: memo};
      pending.current = entry;
      try { sessionStorage.setItem(storageKey, JSON.stringify(entry)); } catch { /* The in-memory key still covers retries. */ }
      const {error} = await db.from('profit_withdrawals').insert({
        id: entry.id, amount_uzs: entry.amount, withdrawal_date: entry.date, note: entry.note
      });
      if (error) throw new Error(error.message);
      pending.current = null;
      try { sessionStorage.removeItem(storageKey); } catch { /* The database also recognizes recorded IDs. */ }
      setAmount(''); setNote(''); setDate(today()); setOffset(0);
      setFeedback('Снятие записано.'); setSnapshot(null); setRevision(value => value + 1);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Не удалось подтвердить запись. Повторите попытку.');
      setRevision(value => value + 1);
    } finally {
      submitting.current = false; setSaving(false);
    }
  }

  return <section className={'panel ' + styles.panel} aria-label="Прибыль владельца">
    <div className="sectionheading">
      <div><h3>Прибыль за всё время</h3>
        <p className="muted">Полученные оплаты, включая предоплаты, за вычетом возвратов и всех учтённых расходов.</p></div>
      <button type="button" className="ghost" onClick={() => setRevision(value => value + 1)} disabled={saving}>Обновить</button>
    </div>
    {loadError && <p role="alert" className={styles.error}>{loadError}</p>}
    {feedback && <p role="status" className={styles.notice}>{feedback}</p>}
    {!snapshot && !loadError && <p role="status">Загружаем остаток и историю…</p>}
    {snapshot && <>
      <div className={styles.totals}>
        <div className={styles.available}><span>Доступно к снятию</span><strong>{formatMoney(available)}</strong></div>
        <div><span>Прибыль до снятий</span><strong>{formatMoney(profit)}</strong></div>
        <div><span>Уже забрано</span><strong>{formatMoney(snapshot.withdrawn)}</strong></div>
      </div>
      <form onSubmit={record} className={styles.form}>
        <label className="field">Сумма снятия, сум<input type="number" min="1" step="1" required value={amount} onChange={e => setAmount(e.target.value)} /></label>
        <label className="field">Дата снятия<input type="date" required max={today()} value={date} onChange={e => setDate(e.target.value)} /></label>
        <label className="field">Примечание<input maxLength={500} placeholder="Необязательно" value={note} onChange={e => setNote(e.target.value)} /></label>
        <button className="primary" disabled={saving} type="submit">{saving ? 'Сохраняем…' : 'Записать снятие'}</button>
      </form>
      {formError && <p role="alert" className={styles.error}>{formError}</p>}
      <h3>История снятий</h3>
      {snapshot.count === 0 ? <p className="muted">Снятий пока нет.</p> :
        <div className="tablewrap"><table className={styles.history}>
          <thead><tr><th>Дата</th><th>Сумма</th><th>Кто записал</th><th>Примечание</th></tr></thead>
          <tbody>{snapshot.history.map(row => <tr key={row.id}>
            <td>{row.withdrawal_date.split('-').reverse().join('.')}</td><td>{formatMoney(row.amount_uzs)}</td>
            <td>{row.actor || 'Владелец'}</td><td>{row.note || '—'}</td>
          </tr>)}</tbody>
        </table></div>}
      {snapshot.count > pageSize && <div className={styles.pages}>
        <button className="ghost" disabled={saving || offset === 0} onClick={() => setOffset(offset - pageSize)}>Назад</button>
        <span>{offset + 1}–{Math.min(offset + pageSize, snapshot.count)} из {snapshot.count}</span>
        <button className="ghost" disabled={saving || offset + pageSize >= snapshot.count} onClick={() => setOffset(offset + pageSize)}>Далее</button>
      </div>}
    </>}
  </section>;
}
