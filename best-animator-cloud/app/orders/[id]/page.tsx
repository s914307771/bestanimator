'use client';
import {useCallback,useEffect,useMemo,useState} from 'react';
import {useParams} from 'next/navigation';
import {getSupabase} from '../../../lib/supabase';
import {ArrowLeft,ArrowRight,CalendarDays,CheckCircle2,ClipboardList,MapPin,Plus,RefreshCcw,Wallet,Users,ShieldCheck,AlertTriangle} from 'lucide-react';

type OrderStatus='lead'|'pending'|'confirmed'|'done'|'cancelled';
type Category='animators'|'props'|'transport'|'other';
type PaymentKind='payment'|'refund';
type Stage='new'|'contacted'|'confirmed'|'preparing'|'ready'|'on_site'|'performed'|'issue';
type OrderRow={id:string;client_id:string;program:string;event_date:string;start_time:string;duration_minutes:number;price_uzs:number;status:OrderStatus;location:string;team_id:string|null};
type ClientRow={id:string;name:string;phone:string;source:string};
type FinanceRow={id:string;amount_uzs:number;payment_date:string;kind:PaymentKind;note:string;created_by:string|null;created_at:string};
type ExpenseRow={id:string;amount_uzs:number;expense_date:string;category:Category;note:string;is_voided:boolean;void_reason:string;created_by:string|null;created_at:string};
type ExecutionRow={order_id:string;stage:Stage;note:string;updated_by:string|null;updated_at:string};
type AuditRow={id:number;old_stage:Stage|null;new_stage:Stage;old_note:string|null;new_note:string;actor_id:string|null;occurred_at:string};
type Snapshot={order:OrderRow;client:ClientRow|null;payments:FinanceRow[];expenses:ExpenseRow[];execution:ExecutionRow|null;executionAudit:AuditRow[];roles:Record<string,string>;teamName:string;characters:string[];userId:string;owner:boolean;permissions:Set<string>};
const categoryLabels:Record<Category,string>={animators:'Аниматоры',props:'Реквизит',transport:'Транспорт',other:'Другие расходы'};
const stageLabels:Record<Stage,string>={new:'Не начато',contacted:'Связались с клиентом',confirmed:'Согласовано',preparing:'Подготовка',ready:'Готово к выезду',on_site:'На площадке',performed:'Программа проведена',issue:'Проблема / требуется внимание'};
const statusLabels:Record<OrderStatus,string>={lead:'Новая заявка',pending:'Ожидает оплаты',confirmed:'Подтверждён',done:'Выполнен',cancelled:'Отменён'};
const cash=(v:number)=>new Intl.NumberFormat('ru-RU').format(v)+' сум';
const todayUZ=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tashkent',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const timestamp=(v:string)=>new Date(v).toLocaleString('ru-RU',{timeZone:'Asia/Tashkent',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});
const errorText=(e:unknown)=>e instanceof Error?e.message:String(e);
function endTime(start:string,minutes:number){
 const [hours,min]=start.slice(0,5).split(':').map(Number);
 const total=hours*60+min+minutes;
 return String(Math.floor(total/60)%24).padStart(2,'0')+':'+String(total%60).padStart(2,'0');
}
function Stat({label,value,positive}:{label:string;value:string;positive?:boolean}){
 return <div className="orderCardStat"><span>{label}</span><strong className={positive?'orderCardPositive':''}>{value}</strong></div>;
}
export default function OrderCardPage(){
 const params=useParams<{id:string}>();
 const id=params.id;
 const [data,setData]=useState<Snapshot|null>(null);
 const [loading,setLoading]=useState(true);
 const [loadError,setLoadError]=useState('');
 const [error,setError]=useState('');
 const [message,setMessage]=useState('');
 const [busy,setBusy]=useState(false);
 const [paymentKind,setPaymentKind]=useState<PaymentKind>('payment');
 const [paymentAmount,setPaymentAmount]=useState('');
 const [paymentDate,setPaymentDate]=useState(todayUZ);
 const [paymentNote,setPaymentNote]=useState('Предоплата');
 const [category,setCategory]=useState<Category>('animators');
 const [expenseAmount,setExpenseAmount]=useState('');
 const [expenseDate,setExpenseDate]=useState(todayUZ);
 const [expenseNote,setExpenseNote]=useState('');
 const [editingExpense,setEditingExpense]=useState<string|null>(null);
 const [stage,setStage]=useState<Stage>('new');
 const [stageNote,setStageNote]=useState('');
 const [activePanel,setActivePanel]=useState<'payments'|'expenses'|'execution'>('payments');
 const load=useCallback(async()=>{
  const db=getSupabase();
  if(!db){setLoadError('Отсутствует подключение к Supabase');setLoading(false);return;}
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)){
   setLoadError('Некорректный номер заказа');setLoading(false);return;
  }
  setLoading(true);setLoadError('');
  try{
   const {data:auth,error:authError}=await db.auth.getUser();
   if(authError||!auth.user)throw new Error('Сессия завершена. Авторизуйтесь через главную страницу CRM.');
   const [profileResult,permissionsResult,orderResult]=await Promise.all([
    db.from('staff_profiles').select('user_id,role,display_name').eq('user_id',auth.user.id).maybeSingle(),
    db.from('staff_permissions').select('permission').eq('user_id',auth.user.id),
    db.from('orders').select('id,client_id,program,event_date,start_time,duration_minutes,price_uzs,status,location,team_id').eq('id',id).maybeSingle()
   ]);
   if(profileResult.error||permissionsResult.error||orderResult.error)throw new Error(profileResult.error?.message||permissionsResult.error?.message||orderResult.error?.message||'Ошибка загрузки заказа');
   const profile=profileResult.data;
   if(!profile||!['owner','manager'].includes(profile.role))throw new Error('У вас нет доступа к CRM.');
   if(!orderResult.data)throw new Error('Заказ не найден или доступ к нему запрещён.');
   const owner=profile.role==='owner';
   const permissions=new Set<string>((permissionsResult.data||[]).map(p=>p.permission));
   const can=(key:string)=>owner||permissions.has(key);
   const order=orderResult.data as OrderRow;
   const [clientResult,payResult,expenseResult,exResult,historyResult,assignResult,staffResult,teamResult]=await Promise.all([
    db.from('clients').select('id,name,phone,source').eq('id',order.client_id).maybeSingle(),
    can('finance.view_payments')?db.from('payments').select('id,amount_uzs,payment_date,kind,note,created_by,created_at').eq('order_id',id).order('created_at',{ascending:false}):Promise.resolve({data:[],error:null}),
    can('finance.view_expenses')?db.from('expenses').select('id,amount_uzs,expense_date,category,note,is_voided,void_reason,created_by,created_at').eq('order_id',id).order('created_at',{ascending:false}):Promise.resolve({data:[],error:null}),
    db.from('order_execution').select('order_id,stage,note,updated_by,updated_at').eq('order_id',id).maybeSingle(),
    db.from('order_execution_audit').select('id,old_stage,new_stage,old_note,new_note,actor_id,occurred_at').eq('order_id',id).order('occurred_at',{ascending:false}).limit(30),
    db.from('order_characters').select('character_id').eq('order_id',id),
    db.from('staff_profiles').select('user_id,display_name'),
    order.team_id?db.from('teams').select('name').eq('id',order.team_id).maybeSingle():Promise.resolve({data:null,error:null})
   ]);
   const fail=clientResult.error||payResult.error||expenseResult.error||exResult.error||historyResult.error||assignResult.error||staffResult.error||teamResult.error;
   if(fail)throw new Error(fail.message);
   const characterIds=(assignResult.data||[]).map(x=>x.character_id);
   let names:string[]=[];
   if(characterIds.length){
    const chars=await db.from('characters').select('id,name').in('id',characterIds);
    if(chars.error)throw chars.error;
    names=(chars.data||[]).map(ch=>ch.name);
   }
   const snapshot:Snapshot={
    order,client:clientResult.data as ClientRow|null,
    payments:(payResult.data||[]) as FinanceRow[],expenses:(expenseResult.data||[]) as ExpenseRow[],
    execution:exResult.data as ExecutionRow|null,executionAudit:(historyResult.data||[]) as AuditRow[],
    roles:Object.fromEntries((staffResult.data||[]).map(x=>[x.user_id,x.display_name])),
    teamName:teamResult.data?.name||'Не назначена',characters:names,
    userId:auth.user.id,owner,permissions
   };
   setData(snapshot);setStage(snapshot.execution?.stage||'new');setStageNote(snapshot.execution?.note||'');
  }catch(e){setLoadError(errorText(e))}
  finally{setLoading(false)}
 },[id]);
 useEffect(()=>{void load()},[load]);
 const can=(key:string)=>Boolean(data&&(data.owner||data.permissions.has(key)));
 const received=useMemo(()=>data?.payments.reduce((sum,p)=>sum+(p.kind==='refund'?-Number(p.amount_uzs):Number(p.amount_uzs)),0)||0,[data]);
 const spent=useMemo(()=>data?.expenses.filter(e=>!e.is_voided).reduce((sum,e)=>sum+Number(e.amount_uzs),0)||0,[data]);
 const price=Number(data?.order.price_uzs||0);
 const balance=price-received;
 const canSeePayments=can('finance.view_payments');
 const executionPerformed=data?.execution?.stage==='performed';
 const fullyPaid=canSeePayments&&price>0&&balance<=0;
 const needsClose=Boolean(data&&['pending','confirmed'].includes(data.order.status)&&executionPerformed&&fullyPaid);
 const orderStatusText=(status:OrderStatus)=>{
  if(status!==data?.order.status)return statusLabels[status];
  if(status==='done'||status==='cancelled'||status==='lead')return statusLabels[status];
  if(needsClose)return 'Ожидает закрытия';
  if(status==='confirmed')return statusLabels[status];
  if(!canSeePayments)return 'Заказ в работе';
  if(balance>0)return received>0?'Ожидает доплаты':'Ожидает оплаты';
  return 'Оплачен · в работе';
 };
 const person=(userId:string|null)=>userId?(data?.roles[userId]||'Сотрудник '+userId.slice(0,8)):'Неизвестно';
 async function runAction(action:()=>Promise<void>,success:string){
  if(busy)return;
  setBusy(true);setError('');setMessage('');
  try{await action();await load();setMessage(success)}
  catch(e){setError(errorText(e))}
  finally{setBusy(false)}
 }
 async function savePayment(e:React.FormEvent){
  e.preventDefault();if(!data||!can(paymentKind==='refund'?'finance.record_refund':'finance.record_payment'))return;
  const amount=Number(paymentAmount);
  if(data.order.status==='cancelled'){setError('Нельзя проводить операции по отменённому заказу');return;}
  if(!Number.isSafeInteger(amount)||amount<=0||!paymentDate){setError('Укажите положительную сумму и дату');return}
  if(paymentKind==='payment'&&received+amount>price){setError('Оплата превышает остаток по заказу');return}
  if(paymentKind==='refund'&&amount>received){setError('Возврат превышает полученную оплату');return}
  await runAction(async()=>{
   const db=getSupabase();if(!db)throw new Error('Нет подключения к базе');
   const {error}=await db.from('payments').insert({order_id:id,amount_uzs:amount,payment_date:paymentDate,kind:paymentKind,note:paymentNote.trim(),created_by:data.userId});
   if(error)throw error;
   setPaymentAmount('');setPaymentNote(paymentKind==='refund'?'Возврат':'Предоплата');setPaymentDate(todayUZ());
  },'Платёж записан. Остаток клиента пересчитан.');
 }
 async function saveExpense(e:React.FormEvent){
  e.preventDefault();if(!data||!can(editingExpense?'finance.edit_expense':'finance.create_expense'))return;
  const amount=Number(expenseAmount);
  if(!Number.isSafeInteger(amount)||amount<=0||!expenseDate||expenseNote.length>2000){setError('Укажите положительную сумму, дату и примечание до 2000 символов');return}
  if(data.order.status==='cancelled'&&!editingExpense){setError('Нельзя создавать расход на отменённый заказ');return;}
  await runAction(async()=>{
   const db=getSupabase();if(!db)throw new Error('Нет подключения к базе');
   const payload={order_id:id,category,amount_uzs:amount,expense_date:expenseDate,note:expenseNote.trim()};
   const res=editingExpense
    ?await db.from('expenses').update(payload).eq('id',editingExpense).eq('order_id',id).eq('is_voided',false).select('id').single()
    :await db.from('expenses').insert({...payload,created_by:data.userId}).select('id').single();
   if(res.error)throw res.error;
   setEditingExpense(null);setExpenseAmount('');setExpenseNote('');setExpenseDate(todayUZ());setCategory('animators');
  },editingExpense?'Расход изменён.':'Расход добавлен к заказу.');
 }
 function editExpense(row:ExpenseRow){
  if(row.is_voided||!can('finance.edit_expense'))return;
  setEditingExpense(row.id);setCategory(row.category);setExpenseAmount(String(row.amount_uzs));setExpenseDate(row.expense_date);setExpenseNote(row.note);setActivePanel('expenses');
 }
 function resetExpense(){
  setEditingExpense(null);setCategory('animators');setExpenseAmount('');setExpenseNote('');setExpenseDate(todayUZ());
 }
 async function voidExpense(row:ExpenseRow){
  if(!data||row.is_voided||!can('finance.void_expense'))return;
  const reason=window.prompt('Причина отмены расхода (обязательно):');
  if(reason===null)return;
  if(!reason.trim()){setError('Укажите причину отмены');return}
  await runAction(async()=>{
   const db=getSupabase();if(!db)throw new Error('Нет подключения к базе');
   const res=await db.from('expenses').update({is_voided:true,void_reason:reason.trim()}).eq('id',row.id).eq('order_id',id).eq('is_voided',false).select('id').single();
   if(res.error)throw res.error;
   if(editingExpense===row.id)resetExpense();
  },'Расход отменён и исключён из итогов.');
 }
 async function saveStage(e:React.FormEvent){
  e.preventDefault();if(!can('execution.update'))return;
  await runAction(async()=>{
   const db=getSupabase();if(!db)throw new Error('Нет подключения к базе');
   const {error}=await db.from('order_execution').upsert({order_id:id,stage,note:stageNote.trim()},{onConflict:'order_id'});
   if(error)throw error;
  },'Этап исполнения сохранён.');
 }
 async function saveStatus(next:OrderStatus){
  if(!data||!can('orders.update_status')||(next==='done'&&!can('orders.complete'))||(next==='cancelled'&&!can('orders.cancel')))return;
  await runAction(async()=>{
   const db=getSupabase();if(!db)throw new Error('Нет подключения к базе');
   const {data:rows,error}=await db.from('orders').update({status:next}).eq('id',id).select('id');
   if(error)throw error;
   if(!rows?.length)throw new Error('Статус не обновлён. Проверьте разрешения.');
  },'Статус заказа обновлён.');
 }
 if(loading&&!data)return <div className="orderCardLoading">Загружаем карточку заказа…</div>;
 if(loadError&&!data)return <div className="orderCardLoading"><h2>Не удалось открыть заказ</h2><p>{loadError}</p><a className="orderCardBack" href="/?tab=orders">Вернуться к заказам <ArrowRight size={15}/></a></div>;
 if(!data)return null;
 const order=data.order;
 return <main className="orderCardPage">
  <div className="orderCardWrap">
   <header className="orderCardHeader">
    <div className="orderCardBrand"><img src="/dbs-logo.png" alt="Double Bubble Show"/><span>CRM · карточка заказа v1.4.1</span></div>
    <a href="/?tab=orders" className="orderCardBack"><ArrowLeft size={17}/> Все заказы</a>
   </header>
   <div className="orderCardTitleRow">
    <div><span className="eyebrow">ЗАКАЗ · {id.slice(0,8).toUpperCase()}</span>
     <h1>{data.client?.name||'Клиент не найден'} · {order.program}</h1>
     <p><CalendarDays size={15}/> {order.event_date} · {String(order.start_time).slice(0,5)}–{endTime(order.start_time,order.duration_minutes)}
      <MapPin size={15}/> {order.location||'Место не указано'}</p>
    </div>
    <div className="orderCardStatus">
     <label htmlFor="order-card-status">Статус заказа</label>
     <select id="order-card-status" disabled={busy||!can('orders.update_status')} value={order.status} onChange={e=>void saveStatus(e.target.value as OrderStatus)}>
      {(Object.keys(statusLabels) as OrderStatus[]).filter(key=>key===order.status||
       (key!=='done'||can('orders.complete'))&&(key!=='cancelled'||can('orders.cancel'))).map(key=><option key={key} value={key}>{orderStatusText(key)}</option>)}
     </select>
    </div>
   </div>
   <section className="orderWorkflowBar" aria-label="Состояние заказа">
    <div className="orderWorkflowItem"><span>Оплата клиента</span>
     <strong>{!canSeePayments?'Нет доступа':fullyPaid?'Оплачено полностью':received>0?'Частично оплачено':'Нет оплаты'}</strong>
     {canSeePayments&&balance>0&&<small>Осталось {cash(balance)}</small>}
    </div>
    <div className="orderWorkflowItem"><span>Проведение программы</span>
     <strong>{executionPerformed?'Программа проведена':stageLabels[data.execution?.stage||'new']}</strong>
    </div>
    <div className="orderWorkflowItem"><span>Закрытие заказа</span>
     <strong>{order.status==='done'?'Закрыт и выполнен':order.status==='cancelled'?'Отменён':needsClose?'Нужно подтверждение':'В работе'}</strong>
     {needsClose&&<small>Оплата и проведение подтверждены — статус заказа ещё открыт</small>}
    </div>
    {needsClose&&can('orders.complete')&&can('orders.update_status')&&
     <button type="button" className="orderWorkflowApprove" disabled={busy}
      onClick={()=>{if(window.confirm('Подтвердить завершение заказа и изменить его основной статус на «Выполнен»?'))void saveStatus('done')}}>
      <CheckCircle2 size={16}/> Подтвердить и закрыть
     </button>}
   </section>
   {error&&<div role="alert" className="orderCardAlert"><AlertTriangle size={18}/>{error}<button onClick={()=>setError('')}>×</button></div>}
   {message&&<div role="status" className="orderCardSuccess"><CheckCircle2 size={18}/>{message}</div>}
   {loadError&&<div role="alert" className="orderCardAlert"><AlertTriangle size={18}/>{loadError}</div>}
   <div className="orderCardStats">
    <Stat label="Стоимость программы" value={cash(price)}/>
    {can('finance.view_payments')&&<><Stat label="Получено от клиента" value={cash(received)}/><Stat label="Остаток клиента" value={cash(balance)}/></>}
    {can('finance.view_expenses')&&<Stat label="Расходы заказа" value={cash(spent)}/>}
    {can('finance.view_expenses')&&<Stat label="Маржа до постоянных затрат" value={cash(price-spent)} positive={price-spent>=0}/>}
   </div>
   <section className="orderCardInfo">
    <div><span>Клиент</span><strong>{data.client?.name||'—'}</strong>{data.client?.phone&&<a href={'tel:'+data.client.phone.replace(/[^+0-9]/g,'')}>{data.client.phone}</a>}</div>
    <div><span>Команда</span><strong>{data.teamName}</strong></div>
    <div><span>Персонажи</span><strong>{data.characters.join(', ')||'Не назначены'}</strong></div>
    <button className="ghost" type="button" disabled={busy} onClick={()=>void load()}><RefreshCcw size={15}/> Обновить</button>
   </section>
   <nav className="orderCardTabs" aria-label="Разделы карточки заказа">
    {can('finance.view_payments')&&<button type="button" className={activePanel==='payments'?'active':''} onClick={()=>setActivePanel('payments')}><Wallet size={17}/> Оплаты</button>}
    {can('finance.view_expenses')&&<button type="button" className={activePanel==='expenses'?'active':''} onClick={()=>setActivePanel('expenses')}><ClipboardList size={17}/> Расходы</button>}
    <button type="button" className={activePanel==='execution'?'active':''} onClick={()=>setActivePanel('execution')}><ShieldCheck size={17}/> Исполнение</button>
   </nav>
   {activePanel==='payments'&&can('finance.view_payments')&&<section className="orderCardSection">
    <div className="orderCardSectionHeading"><h2>Оплаты клиента</h2><p>Данные сохраняются сразу в финансовой истории этого заказа.</p></div>
    <div className="orderCardLayout">
     <div>
      {can('finance.record_payment')&&<form className="orderCardForm" onSubmit={savePayment}>
       <h3>Записать оплату</h3>
       <label>Тип платежа<select value={paymentKind} onChange={e=>{const kind=e.target.value as PaymentKind;setPaymentKind(kind);setPaymentNote(kind==='refund'?'Возврат':'Предоплата')}}>
        <option value="payment">Оплата</option>{can('finance.record_refund')&&<option value="refund">Возврат клиенту</option>}
       </select></label>
       <label>Сумма, сум<input type="number" inputMode="numeric" min="1" step="1" value={paymentAmount} onChange={e=>setPaymentAmount(e.target.value)} required placeholder="Например, 350000"/></label>
       {paymentKind==='payment'&&balance>0&&<button className="orderCardFill" type="button" onClick={()=>setPaymentAmount(String(balance))}>Подставить остаток {cash(balance)}</button>}
       <label>Дата платежа<input type="date" required value={paymentDate} onChange={e=>setPaymentDate(e.target.value)}/></label>
       <label>Примечание<input maxLength={2000} value={paymentNote} onChange={e=>setPaymentNote(e.target.value)} placeholder="Предоплата, остаток"/></label>
       <button className="primary" disabled={busy||order.status==='cancelled'} type="submit"><Plus size={17}/>{busy?'Сохраняем…':'Записать платёж'}</button>
      </form>}
     </div>
     <div className="orderCardHistory">
      <h3>История оплат <span>{data.payments.length}</span></h3>
      {data.payments.length?data.payments.map(row=><div className="orderCardHistoryRow" key={row.id}>
       <div><strong>{row.kind==='refund'?'Возврат':'Оплата'} · {row.payment_date}</strong><small>{row.note||'Без примечания'}</small><small>{person(row.created_by)} · {timestamp(row.created_at)}</small></div>
       <b className={row.kind==='refund'?'orderCardNegative':'orderCardPositive'}>{row.kind==='refund'?'-':'+'}{cash(Number(row.amount_uzs))}</b>
      </div>):<p className="orderCardEmpty">Оплат по этому заказу пока нет.</p>}
     </div>
    </div>
   </section>}
   {activePanel==='expenses'&&can('finance.view_expenses')&&<section className="orderCardSection">
    <div className="orderCardSectionHeading"><h2>Расходы мероприятия</h2><p>Аниматоры, реквизит, транспорт и прочие затраты. Зарплата Димы ведётся отдельно в общих расходах компании.</p></div>
    <div className="orderCardLayout">
     <div>
      {can('finance.create_expense')&&<form className="orderCardForm" onSubmit={saveExpense}>
       <h3>{editingExpense?'Изменить расход':'Добавить расход'}</h3>
       <label>Категория<select value={category} onChange={e=>setCategory(e.target.value as Category)}>{(Object.keys(categoryLabels) as Category[]).map(key=><option key={key} value={key}>{categoryLabels[key]}</option>)}</select></label>
       <label>Сумма, сум<input type="number" min="1" step="1" inputMode="numeric" required value={expenseAmount} onChange={e=>setExpenseAmount(e.target.value)} placeholder="Например, 150000"/></label>
       <label>Дата расхода<input type="date" required value={expenseDate} onChange={e=>setExpenseDate(e.target.value)}/></label>
       <label>Кому выплатили / что купили<textarea rows={3} maxLength={2000} value={expenseNote} onChange={e=>setExpenseNote(e.target.value)} placeholder="Например: такси, аниматор, реквизит"/></label>
       <div className="orderCardFormButtons">
        <button className="primary" disabled={busy||order.status==='cancelled'} type="submit"><Plus size={17}/>{busy?'Сохраняем…':editingExpense?'Сохранить изменения':'Добавить расход'}</button>
        {editingExpense&&<button className="ghost" type="button" disabled={busy} onClick={resetExpense}>Отмена</button>}
       </div>
      </form>}
     </div>
     <div className="orderCardHistory">
      <h3>Все расходы <span>{data.expenses.length}</span></h3>
      {data.expenses.length?data.expenses.map(row=><div className={'orderCardHistoryRow '+(row.is_voided?'orderCardVoided':'')} key={row.id}>
       <div><strong>{categoryLabels[row.category]||row.category} · {row.expense_date}</strong><small>{row.note||'Без примечания'}</small>
        <small>{person(row.created_by)} · {timestamp(row.created_at)}</small>
        {row.is_voided&&<small className="orderCardNegative">Отменён · {row.void_reason}</small>}
        {!row.is_voided&&<div className="orderCardRowActions">
         {can('finance.edit_expense')&&<button type="button" disabled={busy} onClick={()=>editExpense(row)}>Изменить</button>}
         {can('finance.void_expense')&&<button type="button" disabled={busy} onClick={()=>void voidExpense(row)}>Отменить расход</button>}
        </div>}
       </div>
       <b>{cash(Number(row.amount_uzs))}</b>
      </div>):<p className="orderCardEmpty">Расходов на мероприятие пока нет.</p>}
      <div className="orderCardHistoryTotal"><span>Всего расходов (без отменённых)</span><strong>{cash(spent)}</strong></div>
     </div>
    </div>
   </section>}
   {activePanel==='execution'&&<section className="orderCardSection">
    <div className="orderCardSectionHeading"><h2>Контроль исполнения</h2><p>Здесь фиксируется фактическое проведение программы. Основной статус заказа закрывает отдельно уполномоченный сотрудник.</p></div>
    <div className="orderCardLayout">
     <div>
      <form className="orderCardForm" onSubmit={saveStage}>
       <h3>Этап выполнения</h3>
       <label>Текущий этап<select disabled={!can('execution.update')||busy} value={stage} onChange={e=>setStage(e.target.value as Stage)}>
        {(Object.keys(stageLabels) as Stage[]).map(key=><option value={key} key={key}>{stageLabels[key]}</option>)}
       </select></label>
       <label>Комментарий<textarea disabled={!can('execution.update')||busy} maxLength={2000} rows={4} value={stageNote} onChange={e=>setStageNote(e.target.value)} placeholder="Что готово, кто отвечает, какие проблемы"/></label>
       <button type="submit" className="primary" disabled={!can('execution.update')||busy}>Сохранить этап</button>
       {!can('orders.complete')&&<p className="orderCardNote">Подтвердить завершение заказа может только сотрудник с отдельным разрешением.</p>}
      </form>
     </div>
     <div className="orderCardHistory">
      <h3>История исполнения</h3>
      {data.executionAudit.length?data.executionAudit.map(row=><div className="orderCardHistoryRow" key={row.id}>
       <div><strong>{stageLabels[row.new_stage]||row.new_stage}</strong><small>{row.new_note||'Без примечания'}</small><small>{person(row.actor_id)} · {timestamp(row.occurred_at)}</small></div>
      </div>):<p className="orderCardEmpty">Изменений исполнения пока нет.</p>}
      <p className="orderCardNote">Отметка «Программа проведена» сама по себе не закрывает заказ. Когда клиент оплатил всю сумму и программа проведена, выше появится действие «Подтвердить и закрыть» для сотрудника с разрешением завершать заказы.</p>
     </div>
    </div>
   </section>}
   <footer className="orderCardFooter"><a href="/?tab=orders"><ArrowLeft size={16}/> Вернуться к списку заказов</a><span>Double Bubble Show · данные Supabase</span></footer>
  </div>
 </main>;
}
